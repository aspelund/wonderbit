"""Loop-head relations for WB-01. Numeric keys are stage0 stack slots.
Each case states the entire observable write/call trace of one transition.
"""
import z3 as z
from symbolic import Ptr, bank, byte, get, word

Q, F = Ptr('q'), Ptr('f')
NAMES = {12:'stream', 15:'ALU', 16:'CPU', 17:'analyzer', 18:'background',
         19:'sprites', 20:'audio', 21:'frame'}
# Slots retained across edges. All missing temporaries must be initialized
# before use. In particular we cannot assume that locals start at zero.
LIVE = {
    12:[[], [14], [14]], 15:[], 16:[[7,11]], 17:[[10]],
    18:[[27], [27,82], [27,82,139,166]],
    19:[[7], [7,72], [7,72,132]], 20:[[15,29,81]], 21:[[7],[7]],
}
ARGS = {12:(), 16:(Q,F), 17:(Q,), 18:(Q,F), 19:(Q,F), 20:(F,), 21:(Q,F)}
CALLS = {12:{21}, 16:{15}, 21:{16,17,18,19,20}}


def bounded(x, low, high):
    return z.And(z.UGE(x,low), z.ULE(x,high))


def alu(op, x, y):
    # Evaluate directly in byte width, independent of the widened MIR arithmetic.
    a,b = z.Extract(7,0,x),z.Extract(7,0,y)
    out = a*b
    for codes, result in [([3,4],a+b), ([5],a-b), ([6,23],a&b), ([7,24],a|b),
                          ([8,25],a^b), ([9],a<<(b&7)), ([10],z.LShR(a,b&7))]:
        out = z.If(z.Or(*[op==i for i in codes]), result, out)
    return byte(out)


def call(parent, state, target, args):
    assert target in CALLS[parent]
    if target == 15:
        state.check(z.And(*[z.ULE(x,255) for x in args]), 'ALU inputs')
        return alu(*args)
    expected = (Ptr(4),Ptr(9)) if target == 21 else ARGS[target]
    assert args == expected, (target,args)
    state.events += (('call',target),)
    if target in (16,18,19,20):
        state.mem['f'] = bank(f'after_{target}')
    if target in (16,17):
        cycles = z.BitVec('cycles',64)
        state.path += (bounded(cycles, int(target==16), 256),)
        return cycles
    return word(0)


def pulse(f, channel, i):
    phase = get(f,248+channel)*16 + (i-12800)*get(f,242+channel*2)
    return phase & 4095


def texture(f, x, y):
    u,v = (x + get(f,240)) & 127, (y + get(f,241)) & 127
    tile = get(f,256 + z.LShR(v,3)*16 + z.LShR(u,3))
    return 1024 + tile*64 + (v&7)*8 + (u&7)


def table_inv(t, pc, k):
    return z.Implies(z.ULT(k,256), z.If(z.ULT(k,pc), get(t,k)==0, z.ULE(get(t,k),256-k)))


def invariant(n, h, m, assume=False, closed=False):
    """The relation is checked on every incoming edge, including entry."""
    if h == 0:
        return []
    goals = []
    def bind(slot, x):
        if assume:
            m[slot] = x
        elif isinstance(x, Ptr):
            assert m[slot] == x
        else:
            goals.append(m[slot] == x)

    if n == 12:
        for slot,size in [(4,17922),(9,13203)]:
            if assume:
                m[slot] = bank(f'buf{slot}')
            else:
                assert m[slot].range().size() == 8
        if h > 1:
            goals.append(z.ULE(m[14],17922 if h==2 else 13203))
        return goals
    for i,ref in enumerate(ARGS[n]):
        bind(len(ARGS[n])+1+i, ref)
    f = m['f']
    if n == 16:
        goals.extend([z.ULE(m[7],255),z.ULE(m[11],256)])
    if n == 17:
        goals.append(z.ULE(m[10],256))
        if assume:
            m[6] = bank('table',64)
        goals.append(table_inv(m[6],m[10],z.BitVec('arbitrary_slot',64)))
    if n == 18:
        y = m[27]
        bind(13,get(f,240))
        bind(23,get(f,241))
        goals.append(z.ULE(y,96 if h==1 else 95))
        if h >= 2:
            x = m[82]
            v = (y + get(f,241)) & 127
            bind(62,256 + z.LShR(v,3)*16)
            bind(78,1024 + (v&7)*8)
            goals.append(z.ULE(x,128))
        if h == 3:
            end = m[166]
            goals += [bounded(end,x,128), z.ULE(end,x+8-((x+get(f,240))&7)),
                      z.Implies(x!=end, m[139]==texture(f,x,y))]
    if n == 19:
        a = m[7]
        goals.append(z.Or(*[a==k for k in range(192,243 if h==1 else 240,3)]))
        if h >= 2:
            x,y,t = get(f,a),get(f,a+1),get(f,a+2)
            j = m[72]
            bind(24,x)
            bind(38,y)
            bind(52,t)
            goals += [z.ULT(x,128),z.ULT(y,96),t!=0,z.ULE(j,8)]
        if h == 3:
            goals += [z.ULT(j,8), z.ULT(y+j,96), z.ULE(m[132],8)]
            bind(108,1024+t*64+j*8)
            bind(128,512+(y+j)*128+x)
    if n == 20:
        goals.append(bounded(m[81],12800,13200))
        for c in range(2):
            slot = 15+14*c
            if closed:
                bind(slot,pulse(f,c,m[81]))
            goals.append(z.ULE(m[slot],4095))
            bind(39+10*c,get(f,242+2*c))
            bind(63+14*c,get(f,243+2*c)&63)
    if n == 21:
        goals.append(bounded(m[7],0,512) if h==1 else bounded(m[7],12800,13200))
    return goals


def write(i, x):
    return ('write','f',i,x)


class Step:
    def __init__(self, m, state, dest, result):
        self.m, self.s, self.dest, self.result = m, state, dest, result
        self.options = []

    def case(self, guard, dest, slots=None, events=(), result=0):
        if self.dest != dest or len(events) != len(self.s.events):
            return
        facts = [guard]
        for actual, expected in zip(self.s.events, events, strict=True):
            for a,b in zip(actual,expected,strict=True):
                facts.append(a==b)
        if dest == 0:
            facts.append(self.result==result)
        else:
            facts += [self.s.mem[i]==v for i,v in slots.items()]
        self.options.append(z.And(*facts))


def cpu(st,h):
    m,case = st.m,st.case
    f,q = m['f'],m['q']
    if not h:
        case(True,1,{7:0,11:0},[write(247,get(q,17920))])
        return
    pc,used = m[7],m[11]
    op,a,b,c = [get(q,pc*4+i) for i in range(4)]
    x,y = get(f,a),get(f,b)
    go = z.ULT(used,256)
    case(z.Not(go),0,events=[write(13202,1)],result=256)
    case(z.And(go,z.Or(op==0,z.UGT(op,26))),0,result=used+1)
    for code in range(1,27):
        nxt = byte(pc+1)
        if code == 15:
            nxt = a
        if 16 <= code <= 21:
            rhs = y if code <= 18 else b
            take = [x==rhs,x!=rhs,z.ULT(x,rhs)][(code-16)%3]
            nxt = z.If(take,c,nxt)
        writes = []
        if not 15 <= code <= 21:
            rhs = y if code in (3,5,8,22,23,24) else b
            addr,val = {1:(a,b),2:(a,y),11:(a,get(f,y)),12:(x,y),
                        13:(a,get(f,256+y)),14:(256+x,y)}.get(code,(a,alu(word(code),x,rhs)))
            writes = [write(addr,val)]
        case(z.And(go,op==code),1,{7:nxt,11:used+1},writes)


def analyzer(st,h):
    m,case = st.m,st.case
    q = m['q']
    if not h:
        case(st.s.mem[6]==z.K(z.BitVecSort(64),word(0)),1,{10:256})
        return
    pc,t = m[10],m[6]
    k = pc-1
    op = get(q,4*k)
    nxt = z.If(op==15,get(q,4*k+1),byte(pc))
    alt = z.If(bounded(op,16,21),get(q,4*k+3),nxt)
    # Instantiate the incoming universal table invariant only at read indices.
    st.s.path += tuple(table_inv(t,pc,j) for j in (word(0),nxt,alt))
    a,b = get(t,nxt),get(t,alt)
    cost = z.If(bounded(op,1,26),
                z.If(z.Or(a==0,b==0),word(0),1+z.If(z.UGT(a,b),a,b)),word(1))
    case(pc==0,0,result=get(t,0))
    case(pc!=0,1,{10:k},[('write',6,k,cost)])


def background(st,h):
    m,case = st.m,st.case
    if not h:
        case(True,1,{27:0})
        return
    y = m[27]
    if h == 1:
        case(y==96,0)
        case(y!=96,2,{27:y,82:0})
        return
    x = m[82]
    if h == 2:
        case(x==128,1,{27:y+1})
        # Any nonempty run within the tile is sufficient.
        case(z.And(x!=128,z.UGT(st.s.mem.get(166,word(0)),x)),3,{27:y,82:x})
        return
    end = m[166]
    case(x==end,2,{27:y,82:x})
    ink = get(m['q'],texture(m['f'],x,y)) & 15
    case(x!=end,3,{27:y,82:x+1,166:end},[write(512+128*y+x,ink)])


def sprites(st,h):
    m,case = st.m,st.case
    if not h:
        case(True,1,{7:192})
        return
    a = m[7]
    x,y,t = [get(m['f'],a+k) for k in range(3)]
    if h == 1:
        enabled = z.And(t!=0,z.ULT(x,128),z.ULT(y,96))
        case(a==240,0)
        case(z.And(a!=240,enabled),2,{7:a,72:0})
        case(z.And(a!=240,z.Not(enabled)),1,{7:a+3})
        return
    j = m[72]
    if h == 2:
        inside = z.And(z.ULT(j,8),z.ULT(y+j,96))
        case(inside,3,{7:a,72:j,132:0})
        case(z.Not(inside),1,{7:a+3})
        return
    i = m[132]
    inside = z.And(z.ULT(i,8),z.ULT(x+i,128))
    ink = get(m['q'],1024+t*64+8*j+i) & 15
    case(z.Not(inside),2,{7:a,72:j+1})
    case(z.And(inside,ink==0),3,{7:a,72:j,132:i+1})
    case(z.And(inside,ink!=0),3,{7:a,72:j,132:i+1},[write(512+(y+j)*128+x+i,ink)])


def audio(st,h):
    m,case = st.m,st.case
    if not h:
        case(True,1,{81:12800,15:get(m["f"],248)*16,29:get(m["f"],249)*16})
        return
    i,f = m[81],m['f']
    sample = word(128)
    for c in range(2):
        v = get(f,243+2*c)&63
        sample += z.If(z.ULT(m[15+14*c],2048),v,-v)
    case(i!=13200,1,{81:i+1, 15:(m[15]+get(f,242))&4095,
                      29:(m[29]+get(f,244))&4095},[write(i,sample)])
    case(i==13200,0,events=[
        write(248,z.LShR(m[15],4)),
        write(249,z.LShR(m[29],4)),
        write(246,byte(get(f,246)+1))])


def frame(st,h):
    m,case = st.m,st.case
    if not h:
        case(True,1,{7:0})
        return
    q,i = m['q'],m[7]
    cycles = z.BitVec('cycles',64)
    finish = [write(13200,byte(cycles)),write(13201,z.LShR(cycles,8)),
              ('call',18),('call',19)]
    if h == 1:
        case(i!=512,1,{7:i+1},[write(i,get(q,17408+i))])
        case(z.And(i==512,get(q,17921)!=0),2,{7:12800},[write(13202,0)])
        case(z.And(i==512,get(q,17921)==0),0,
             events=[write(13202,0),('call',16),('call',20)]+finish)
    else:
        case(i!=13200,2,{7:i+1},[write(i,128)])
        case(i==13200,0,events=[('call',17)]+finish)


def stream(st,h):
    case = st.case
    if h == 0:
        case(True,1,{})
    elif h == 1:
        case(True,2,{14:0})
    else:
        i = st.m[14]
        n = z.BitVec('io_result',64)
        if h == 2:
            read = [('"read"',0,4,i,17922-i)]
            case(i==17922,3,{14:0},[('call',21)])
            case(z.And(i!=17922,n>0),2,{14:i+n},read)
            case(z.And(i==0,n==0),0,events=read)
            case(z.And(i!=17922,z.Or(n<0,z.And(n==0,i!=0))),0,events=read,result=2)
        else:
            put = [('"write"',1,9,i,13203-i)]
            case(i==13203,1,{})
            case(z.And(i!=13203,n>0),3,{14:i+n},put)
            case(z.And(i!=13203,n<=0),0,events=put,result=3)


CONTRACTS = {12:stream,16:cpu,17:analyzer,18:background,19:sprites,20:audio,21:frame}


def progress(n, h, m):
    """Finite unsigned order inside one transaction. See verify for reset."""
    if n == 12:
        return word(0) if h == 1 else m[14] + (1 if h == 2 else 17924)
    if n == 16:
        return m[11]
    if n == 17:
        return 256-m[10]
    if n == 18:
        row = m[27]*4096
        if h == 1:
            return row
        x = m[82]
        run = word(1) if h == 2 else z.If(x==m[166],word(0),word(2))
        return row+3*x+run
    if n == 19:
        slot = m[7]*1024
        if h == 1:
            return slot
        return slot+16*m[72]+(1 if h == 2 else 2+m[132])
    if n == 20:
        return m[81]
    if n == 21:
        return m[7]
    raise ValueError(n)
