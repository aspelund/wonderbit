import WonderBit.CPU

/-! The 71 slots emitted for the voice-generated demo, written as words for
    review. Tests compare their bytes with the actual assembled file. Only
    this instruction prefix is assumed, leaving the rest of the ROM free. -/
namespace WonderBit.Balloon

structure Word where
  op : UInt8
  a : UInt8
  b : UInt8
  c : UInt8

def Word.instruction (w : Word) : Ins := decode w.op w.a w.b w.c

def arrows (axis mask edge delta dest : UInt8) : List Word := [
  ⟨2,2,247,0⟩, ⟨6,2,mask,0⟩, ⟨19,2,0,dest⟩, ⟨19,axis,edge,dest⟩, ⟨4,axis,delta,0⟩]

def place (x : UInt8) : List Word := [
  ⟨12,3,x,0⟩, ⟨4,3,1,0⟩, ⟨12,3,5,0⟩, ⟨4,3,1,0⟩,
  ⟨12,3,4,0⟩, ⟨4,3,1,0⟩, ⟨4,4,1,0⟩]

def row : List Word := place 0 ++ place 6 ++ [⟨4,5,8,0⟩]

def words : List Word :=
  arrows 0 1 0 255 5 ++ arrows 0 2 112 1 10 ++
  arrows 1 4 0 255 15 ++ arrows 1 8 72 1 20 ++
  [⟨1,3,192,0⟩,⟨1,4,1,0⟩,⟨2,5,1,0⟩,⟨2,6,0,0⟩,⟨4,6,8,0⟩] ++
  row ++ row ++ row ++ [⟨0,0,0,0⟩]

def word (i : UInt8) : Word := words[i.toNat]?.getD ⟨0,0,0,0⟩

def Matches (rom : Rom) : Prop := ∀ (i : UInt8) (_ : i.toNat < 71),
  let a := i.toNat * 4
  (Word.mk rom[a] rom[a+1] rom[a+2] rom[a+3]) = word i

theorem decoded {rom : Rom} (h : Matches rom) (i : UInt8) (hi : i.toNat < 71) :
    fetch rom i = (word i).instruction := congrArg Word.instruction (h i hi)

/-- At most n non-halting steps. -/
inductive Path (r : Rom) : Nat → Chip → Chip → Prop
  | done {p n} : Path r n p p
  | next {p q t : Chip} {n} (h : execute p (fetch r p.pc) = some q)
      (rest : Path r n q t) : Path r (n+1) p t

theorem Path.trans {r n m p q s} (a : Path r n p q) (b : Path r m q s) :
    Path r (m+n) p s := by
  induction a with
  | done =>
    suffices ∀ {k p q}, Path r k p q → ∀ j, Path r (k+j) p q by exact this b _
    intro k p q link
    induction link with
    | done => exact fun _ => .done
    | next h _ ih => intro j; rw [Nat.succ_add]; exact .next h (ih j)
  | next h _ ih => exact .next h (ih b)

theorem Path.finish {r n p q} (a : Path r n p q) (halt : fetch r q.pc = .stop)
    (fuel : Nat) (enough : n < fuel) :
    (run r fuel p).mem = q.mem ∧ (run r fuel p).exhausted = false := by
  induction a generalizing fuel with
  | done =>
    cases fuel with
    | zero => omega
    | succ k => simp [run, halt, execute]
  | next h _ ih =>
    cases fuel with
    | zero => omega
    | succ k =>
      rw [run, h]
      exact ih halt k (by omega)

theorem at_write (b : Bank) (i v : UInt8) : read (write b i v) i = v := by
  simp [read, write]

theorem off_write (b : Bank) (i v j : UInt8) (h : i ≠ j) : read (write b i v) j = read b j := by
  simp [read, write, UInt8.toNat_inj, h]

end WonderBit.Balloon
