"""One inductive simulation proof per reachable function of the emitted MIR."""
import sys
from functools import partial
import z3 as z
from mir import load, flow
from symbolic import State, bank, paths, solve, Ptr, byte, get
from contracts import NAMES, ARGS, LIVE, CONTRACTS, Step, invariant, call, alu, bounded, progress


def verify(n, fn, closed=False):
    entry, heads = flow(fn)
    assert len(heads) == len(LIVE[n])
    assert len(fn.params) == (3 if n==15 else len(ARGS[n]))
    count = 0
    for h, begin in enumerate([entry]+heads):
        mem = {'q':bank('rom_packet'), 'f':bank('frame')}
        if h:
            mem.update({i:z.BitVec(f's{i}',64) for i in LIVE[n][h-1]})
        facts = tuple(invariant(n,h,mem,assume=True,closed=closed))
        if n == 15:
            args = tuple(map(byte,z.BitVecs('opcode x y',64)))
            facts += tuple(z.ULE(arg,255) for arg in args)
        else:
            args = ARGS[n]
        regs = dict(enumerate(args))
        if h:
            assert set(mem)-{'q','f'} <= set(begin.scope)
            regs.update({idx:Ptr(idx) for idx in begin.scope})
        assert solve(facts) is not None, 'inconsistent invariant'
        start = State(fn,regs,mem.copy(),facts)
        reached = set()
        for end,result,s in paths(begin.next if h else begin,start,partial(call,n)):
            dest = 0 if end is None else next(i for i,head in enumerate(heads,1) if end is head)
            reached.add(dest)
            if n == 15:
                s.check(result==alu(*args), 'byte arithmetic')
                assert not s.events
            else:
                step = Step(mem,s,dest,result)
                CONTRACTS[n](step,h)
                s.check(z.Or(*step.options) if step.options else False, 'transition')
                if dest:
                    # Only the stream may restart after a successful whole reply.
                    if h and not (n == 12 and h == 3 and dest == 1):
                        s.check(z.UGT(progress(n,dest,s.mem),progress(n,h,mem)),
                                'strict progress inside a request')
                    final = s.mem
                    if n == 20:
                        # Prove the PCM write preserves all input registers first.
                        # Substituting these equalities lets the polynomial phase
                        # recurrence normalize before bit blasting.
                        for i in (242,243,244,245,248,249):
                            s.check(s.mem['f'][i] == mem['f'][i], 'audio frame condition')
                        final = {**s.mem, 'f':mem['f']}
                    for j,goal in enumerate(invariant(n,dest,final,closed=closed)):
                        s.check(goal, f'outgoing invariant {j}')
                    for idx in end.scope:
                        assert s.regs[idx] == Ptr(idx)
                elif n in (16,17):
                    s.check(bounded(result,int(n==16),256),'cycle bound')
            assert solve(s.path) is not None, 'vacuous path'
            if closed and not dest:
                for c in range(2):
                    f = mem['f']
                    s.check(get(s.mem['f'],248+c)==byte(get(f,248+c)+25*get(f,242+c*2)), 'exact phase latch')
            bad = solve((*s.path,z.Not(z.And(*[v for _,v in s.checks]))),dual=not closed)
            if bad is not None:
                failures = [k for k,v in s.checks if not z.is_true(bad.eval(z.BoolVal(v) if type(v)==bool else v,model_completion=True))]
                raise AssertionError(f'{n}: {h} -> {dest}, {failures}, {str(bad)[:500]}')
            count += 1
        assert reached
    if closed:
        print('Z3 also proved both closed-form phases and exact 400-sample latches')
        return count
    print(f'{NAMES[n]:12}  {len(heads)} loops  {count:3} path obligations proved', flush=True)
    return count


if __name__ == '__main__':
    if not __debug__:
        sys.exit('Python assertions must be enabled')
    functions = load(sys.argv[1])
    ids = list(map(int, sys.argv[2:])) or [15,16,17,18,19,20,21,12]
    total = sum(verify(i, functions[i]) for i in ids)
    import cvc5
    print(f'Z3 {z.get_version_string()} and cvc5 {cvc5.__version__} checked {total} paths in {len(ids)} functions')
    if 20 in ids:
        verify(20,functions[20],closed=True)
