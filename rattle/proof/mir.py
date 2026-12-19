"""Read the normalized subset of Rattle stage0's AnTT MIR for WonderBit."""
from dataclasses import dataclass
from pathlib import Path
import re


@dataclass(frozen=True)
class Function:
    terms: tuple
    params: tuple
    result: object
    locals: tuple
    body: tuple

    def ty(self, term):
        if isinstance(term, tuple):
            match term:
                case ("named_term", 4294967296, "[]"): return "never"
                case ('generic', i):
                    return self.ty(self.terms[i])
                case ('array_term', t, n):
                    return ('array', self.ty(self.terms[t]), self.ty(self.terms[n]))
                case ('type_term' | 'int' | 'const_term', val):
                    return self.ty(val)
                case _:
                    raise ValueError(term)
        return term


def parse(src):
    # Only the constructors that occur in the pinned stage0 output are accepted.
    stack = [[]]
    for token in src.replace('(', ' ( ').replace(')', ' ) ').split():
        if token == '(':
            stack.append([])
        elif token == ')':
            term = tuple(stack.pop())
            stack[-1].append(term)
        elif token.startswith('M.'):
            stack[-1].append(token[2:])
        elif token.isdecimal():
            stack[-1].append(int(token))
        elif token in ('∷', '[]', '"read"', '"write"'):
            stack[-1].append(token)
        else:
            raise ValueError(token)
    (root,) = stack
    return tuple(root) if len(root) > 1 else root[0]


def listing(src):
    return () if src == '[]' else tuple(map(parse, src.removesuffix(' ∷ []').split(' ∷ ')))


def load(path):
    whole = (Path(path)/'Whole.antt').read_text()
    assert whole.strip().endswith("""from Build.Mir0 use value as Mir0
from Build.Mir10 use value as Mir10
from Build.Mir21 use value as Mir21
abbrev pub value : Source
value = program_of (record { max_type_depth = DEFAULT_TYPE_DEPTH }) BuiltIn Definers 12 (λ id. (elim (id < 10) [ true ↦ Mir0 | false ↦ (elim (id < 21) [ true ↦ Mir10 | false ↦ Mir21 ]) ]))""")
    code = {}
    pattern = (r'of_code (\d+) record \{generics = record \{parameter_count = 0; terms = (.*?)\}; '
               r'parameters = (.*?); result = (.*?); variables = (.*?); body = (.*?)\}')
    for file in sorted(Path(path).glob('Mir[0-9]*.antt')):
        text = file.read_text().split('value = record ')[1]
        assert text.startswith('{failures = []; skipped = []; definitions = ')
        if file.name == "Mir0.antt": continue  # generic traits, no calls in this program
        matches = re.findall(pattern, text)
        assert len(matches) == text.count('of_code '), file
        expected = [12,*range(15,21)] if file.name == 'Mir10.antt' else [21]
        assert [int(m[0]) for m in matches] == expected
        for key, terms, params, result, variables, body in matches:
            assert int(key) not in code
            code[int(key)] = Function(listing(terms), listing(params), parse(result),
                                      listing(variables), parse(body))
    assert set(code) == {12, *range(15, 22)}
    return code


@dataclass
class Node:
    action: object
    scope: dict
    next: object = None
    other: object = None


def flow(fn):
    """Lower structured control to a graph. A loop head is an induction point."""
    heads = []

    def build(t, cont, labels, scope):
        match t:
            case 'skip':
                return cont
            case ('seq', a, b):
                return build(a, build(b, cont, labels, scope), labels, scope)
            case ('with_storage', n, ty, body):
                assert n not in scope and fn.ty(fn.locals[n-len(fn.params)]) == 'non_null'
                live = {**scope, n:fn.ty(ty)}
                return Node(('alloc', n), scope, build(body, cont, labels, live))
            case ('block', body):
                return build(body, cont, [cont]+labels, scope)
            case ('loop', body):
                head = Node('loop', scope, other=id(body))
                heads.append(head)
                head.next = build(body, head, [head]+labels, scope)
                return head
            case ('exit', n):
                return labels[n]
            case ('cond', guard, yes, no):
                return Node(('cond', guard), scope, build(yes, cont, labels, scope),
                            build(no, cont, labels, scope))
            case _:
                return Node(t, scope, cont)

    entry = build(fn.body, Node('unreachable', {}), [], {})
    # Number in lexical order, independently of backwards graph construction.
    def order(body):
        if isinstance(body, tuple):
            if body[0] == 'loop':
                yield id(body[1])
            for term in body[1:]:
                yield from order(term)
    # Graph construction visits outer loops before their bodies, but the
    # right child of a sequence before its left. Preserve the textual order.
    ids = list(order(fn.body))
    return entry, sorted(heads, key=lambda h: ids.index(h.other))
