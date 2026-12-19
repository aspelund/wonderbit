import WonderBit.ISA

/-! Reference CPU. Memory is a pair of total functions. Arithmetic uses natural
numbers; control flow is a bounded small-step relation, independent of the runner. -/
namespace WonderBit.Spec

abbrev Memory := UInt8 → UInt8

structure State where
  ram : Memory
  map : Memory

structure Cpu where
  state : State
  pc : UInt8

def update (r : Memory) (a v : UInt8) : Memory := fun i => if a = i then v else r i

def math (x y : Nat) : Op → Nat
  | .add => (x + y) % 256
  | .sub => (256 + x - y) % 256
  | .mul => (x * y) % 256
  | .band => x &&& y
  | .bor => x ||| y
  | .xor => x ^^^ y
  | .shl => (x <<< (y % 8)) % 256
  | .shr => x >>> (y % 8)

def holds (x y : Nat) : Test → Prop
  | .eq => x = y
  | .ne => x ≠ y
  | .lt => x < y

instance (x y : Nat) (t : Test) : Decidable (holds x y t) := by
  cases t <;> unfold holds <;> infer_instance

def value (s : State) : Arg → UInt8
  | .imm n => n
  | .reg i => s.ram i

def successor (pc : UInt8) : UInt8 := UInt8.ofNat ((pc.toNat + 1) % 256)

def assign (p : Cpu) (addr v : UInt8) : Cpu :=
  ⟨{p.state with ram := update p.state.ram addr v}, successor p.pc⟩

def step (p : Cpu) : Ins → Option Cpu
  | .stop => none
  | .put a b => some (assign p a (value p.state b))
  | .alu op a b => some (assign p a (UInt8.ofNat
      (math (p.state.ram a).toNat (value p.state b).toNat op)))
  | .load a b => some (assign p a (p.state.ram (p.state.ram b)))
  | .store a b => some (assign p (p.state.ram a) (p.state.ram b))
  | .peek a b => some (assign p a (p.state.map (p.state.ram b)))
  | .poke a b => some ⟨{p.state with
        map := update p.state.map (p.state.ram a) (p.state.ram b)}, successor p.pc⟩
  | .jump a => some ⟨p.state, a⟩
  | .branch t a b c =>
    some ⟨p.state, if holds (p.state.ram a).toNat (value p.state b).toNat t
                     then c else successor p.pc⟩

inductive Runs (program : UInt8 → Ins) : Nat → Cpu → State → Nat → Bool → Prop
  | timeout (p) : Runs program 0 p p.state 0 true
  | halt {p : Cpu} {n} (h : step p (program p.pc) = none) :
      Runs program (n+1) p p.state 1 false
  | more {p q : Cpu} {n s k b} (h : step p (program p.pc) = some q)
      (rest : Runs program n q s k b) : Runs program (n+1) p s (k+1) b

def boot (s : State) (pad : UInt8) : Cpu :=
  ⟨{s with ram := update s.ram 247 pad}, 0⟩

end WonderBit.Spec
