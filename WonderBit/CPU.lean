import WonderBit.ISA

namespace WonderBit

def alu8 (x y : UInt8) : Op → UInt8
  | .add => x + y
  | .sub => x - y
  | .mul => x * y
  | .band => x &&& y
  | .bor => x ||| y
  | .xor => x ^^^ y
  | .shl => x <<< y
  | .shr => x >>> y

def compareBytes (x y : UInt8) : Test → Bool
  | .eq => x == y
  | .ne => x != y
  | .lt => x < y

def operand (ram : Bank) : Arg → UInt8
  | .reg a => read ram a
  | .imm n => n

@[inline] def commit (p : Chip) (i v : UInt8) : Chip :=
  ⟨{p.mem with ram := write p.mem.ram i v}, p.pc + 1⟩

def execute (p : Chip) (ins : Ins) : Option Chip :=
  let r := p.mem.ram
  match ins with
  | .stop => none
  | .put a b => some (commit p a (operand r b))
  | .alu op a b => some (commit p a (alu8 (read r a) (operand r b) op))
  | .load a b => some (commit p a (read r (read r b)))
  | .store a b => some (commit p (read r a) (read r b))
  | .peek a b => some (commit p a (read p.mem.map (read r b)))
  | .poke a b =>
    some ⟨{p.mem with map := write p.mem.map (read r a) (read r b)}, p.pc + 1⟩
  | .jump a => some {p with pc := a}
  | .branch t a b c =>
    some {p with pc := if compareBytes (read r a) (operand r b) t then c else p.pc + 1}

structure Result where
  mem : Machine
  used : Nat
  exhausted : Bool

/-- END counts as a cycle. The watchdog commits the last state even for infinite loops. -/
def run (rom : Rom) : Nat → Chip → Result
  | 0, p => ⟨p.mem, 0, true⟩
  | fuel + 1, p =>
    match execute p (fetch rom p.pc) with
    | none => ⟨p.mem, 1, false⟩
    | some q =>
      let out := run rom fuel q
      {out with used := out.used + 1}

def start (m : Machine) (buttons : UInt8) : Chip :=
  ⟨{m with ram := write m.ram 247 buttons}, 0⟩

end WonderBit
