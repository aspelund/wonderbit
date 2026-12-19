"""Small symbolic semantics for the strict, sequential MIR used by WonderBit."""
from dataclasses import dataclass, replace
import z3 as z
from dual import refute


def word(n):
    return z.BitVecVal(n, 64) if isinstance(n, int) else n


def byte(n):
    return z.ZeroExt(56, z.Extract(7, 0, word(n)))


def bank(name, bits=8):
    return z.Array(name, z.BitVecSort(64), z.BitVecSort(bits))


def get(array, index):
    value = z.Select(array, word(index))
    return byte(value) if value.size() == 8 else value


def solve(facts, dual=True):
    solver = z.SolverFor('QF_AUFBV')
    solver.add(z.simplify(z.And(*facts), som=True, blast_select_store=True))
    result = solver.check()
    if result == z.unknown:
        raise RuntimeError(solver.reason_unknown())
    if result == z.sat:
        return solver.model()
    if dual:
        refute(facts)
    return None


@dataclass(frozen=True)
class Ptr:
    base: object
    index: object = None


@dataclass
class State:
    fn: object
    regs: dict
    mem: dict
    path: tuple = ()
    checks: tuple = ()
    events: tuple = ()
    scope: object = None

    def branch(self, condition):
        facts = self.path + (condition,)
        if solve(facts) is None:
            return None
        return replace(self, regs=self.regs.copy(), mem=self.mem.copy(), path=facts)

    def check(self, condition, reason):
        self.checks += ((reason, condition),)

    def binary(self, op, ty, x, y):
        assert ty in ('u8','usize','isize')
        if isinstance(op, tuple):
            name, mode = op
            assert mode == 'strict' and ty == 'usize'
            if name == 'add':
                self.check(z.BVAddNoOverflow(x, y, False), 'addition overflow')
                return x+y
            if name == 'sub':
                self.check(z.UGE(x, y), 'subtraction underflow')
                return x-y
            if name == 'mul':
                self.check(z.Extract(127, 64, z.ZeroExt(64, x)*z.ZeroExt(64, y)) == 0, 'product overflow')
                return x*y
            if name in ('shl','shr'):
                self.check(z.ULT(y, 64), 'shift amount')
                return x << y if name == 'shl' else z.LShR(x, y)
            raise ValueError(op)
        signed = ty == 'isize'
        return {
            'bit_and':lambda: x & y, 'bit_or':lambda: x | y, 'bit_xor':lambda: x ^ y,
            'eq':lambda: x == y, 'ne':lambda: x != y,
            'lt':lambda: x < y if signed else z.ULT(x, y),
            'gt':lambda: x > y if signed else z.UGT(x, y),
            'le':lambda: x <= y if signed else z.ULE(x, y),
            'ge':lambda: x >= y if signed else z.UGE(x, y),
        }[op]()

    def place(self, term):
        match term:
            case ('deref', ref, ty):
                ptr = self.expr(ref)
                assert isinstance(ptr, Ptr)
                actual = {'q':('array','u8',17922), 'f':('array','u8',13203)}.get(ptr.base)
                if actual is None:
                    actual = self.scope[ptr.base]
                if ptr.index is not None:
                    assert actual[0] == 'array'
                    actual = actual[1]
                assert actual == self.fn.ty(ty), (actual, ty)
                return ptr
            case ('element_of', base, subscript):
                p = self.place(base)
                tag, _, size = self.fn.ty(base[2])
                assert tag == 'array' and p.index is None
                i = self.expr(subscript)
                self.check(z.ULT(i, size), f'index into {p.base}[{size}]')
                return Ptr(p.base, i)
        raise ValueError(term)

    def store(self, ptr, value):
        k, i = ptr.base, ptr.index
        assert k != 'q'
        if i is None:
            assert k != 'f'
            if z.is_array(value):
                assert k not in self.mem, 'whole-array assignment after initialization'
            self.mem[k] = value
        else:
            assert k in ('f', 6)
            self.events += (('write', k, i, value),)
            a = self.mem[k]
            self.mem[k] = z.Store(a, i, z.Extract(a.range().size()-1, 0, value))

    def expr(self, t):
        match t:
            case ('copy', n):
                return self.regs[n]
            case ('constant', ty, n):
                return z.BoolVal(bool(n)) if ty == 'bool' else word(n)
            case ('load', where):
                ptr = self.place(where)
                a = self.mem[ptr.base]
                return a if ptr.index is None else get(a, ptr.index)
            case ('operand', arg):
                return self.expr(arg)
            case ('binary', op, ty, a, b):
                return self.binary(op, self.fn.ty(ty), self.expr(a), self.expr(b))
            case ('address_of', place):
                return self.place(place)
            case ('cast', src, dst, arg):
                x = self.expr(arg)
                assert (self.fn.ty(src), self.fn.ty(dst)) in {
                    ('usize','u8'), ('u8','usize'), ('isize','usize')}
                return byte(x) if self.fn.ty(dst) == 'u8' else x
            case ('intrinsic', ('repeat', ty), ('copy', n, '∷','[]')):
                _, kind, _ = self.fn.ty(ty)
                a = self.regs[n]
                return z.K(z.BitVecSort(64), z.Extract(7, 0, a) if kind=='u8' else a)
            case ('intrinsic', ('system_call', op), args):
                fd, address, size = self.args(args)
                assert op in ('"read"', '"write"') and address.index is not None
                self.events += ((op, fd, address.base, address.index, size),)
                n = z.BitVec('io_result', 64)
                # The Linux contract bounds successful transfers by the request.
                self.path += (n <= size,)
                return n
        raise ValueError(t)

    def args(self, args):
        assert args[-1] == '[]' and all(args[i:i+3:2] == ('copy','∷')
                                        for i in range(0, len(args)-1, 3))
        return tuple(self.regs[j] for j in args[1::3])


def paths(node, s, call):
    """Enumerate all satisfiable paths to the next loop head or return."""
    while True:
        s.scope = node.scope
        match node.action:
            case ('alloc', n):
                s.regs[n] = Ptr(n)
                s.mem.pop(n, None)
            case ('assign', n, expr):
                assert n >= len(s.fn.params)
                s.regs[n] = s.expr(expr)
            case ('store', place, arg):
                s.store(s.place(place), s.expr(arg))
            case ('cond', guard):
                yes = s.expr(guard)
                for test, nxt in [(yes, node.next), (z.Not(yes), node.other)]:
                    child = s.branch(test)
                    if child is not None:
                        yield from paths(nxt, child, call)
                return
            case ('call', n, ('function', target, '[]'), args):
                assert n >= len(s.fn.params)
                s.regs[n] = call(s, target, s.args(args))
            case ('return', arg):
                yield None, s.expr(arg), s
                return
            case 'loop':
                yield node, None, s
                return
            case _:
                raise ValueError(node.action)
        node = node.next
