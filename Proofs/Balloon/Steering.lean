import Proofs.Balloon.Program

namespace WonderBit.Balloon

/-- One of the four five-word controller handlers. -/
def steer (m : Machine) (axis bit edge delta : UInt8) : Machine :=
  let key := read m.ram 247 &&& bit
  let r := write m.ram 2 key
  let x := read m.ram axis
  if key = 0 then ⟨r,m.map⟩
  else if x = edge then ⟨r,m.map⟩
  else ⟨write r axis (x + delta),m.map⟩

private theorem handler {r : Rom} (m : Machine) (i axis bit edge delta : UInt8)
    (diff : 2 ≠ axis)
    (h0 : fetch r i = .put 2 (.reg 247))
    (h1 : fetch r (i+1) = .alu .band 2 (.imm bit))
    (h2 : fetch r (i+2) = .branch .eq 2 (.imm 0) (i+5))
    (h3 : fetch r (i+3) = .branch .eq axis (.imm edge) (i+5))
    (h4 : fetch r (i+4) = .alu .add axis (.imm delta)) :
    Path r 5 ⟨m,i⟩ ⟨steer m axis bit edge delta,i+5⟩ := by
  let b := read m.ram 247
  let key := b &&& bit
  let a := write m.ram 2 b
  let t := write m.ram 2 key
  have shadow (ram : Bank) (x y : UInt8) : write (write ram 2 x) 2 y = write ram 2 y := by
    simp [write]
  refine .next (q := ⟨⟨a,m.map⟩,i+1⟩) ?_ ?_
  · simp [h0, execute, commit, operand, a, b]
  refine .next (q := ⟨⟨t,m.map⟩,i+2⟩) ?_ ?_
  · simp [h1, execute, commit, operand, alu8, at_write, a, t, key, b, shadow, UInt8.add_assoc]
  have hkey : read t 2 = key := at_write ..
  have hx : read t axis = read m.ram axis := off_write _ _ _ _ diff
  change Path r 3 _ ⟨if key = 0 then ⟨t,m.map⟩ else _,_⟩
  by_cases hk : key = 0
  · simp only [hk, ↓reduceIte]
    refine .next ?_ .done
    simp [execute, h2, compareBytes, operand, hkey, hk]
  simp only [hk, ↓reduceIte]
  refine .next (q := ⟨⟨t,m.map⟩,i+3⟩) ?_ ?_
  · simp [h2, execute, compareBytes, operand, hkey, hk, UInt8.add_assoc]
  by_cases he : read m.ram axis = edge
  · simp only [he, ↓reduceIte]
    refine .next ?_ .done
    simp [h3, execute, compareBytes, operand, hx, he]; rfl
  simp only [he, ↓reduceIte]
  refine .next (q := ⟨⟨t,m.map⟩,i+4⟩) ?_ (.next ?_ .done)
  · simp [h3, execute, compareBytes, operand, hx, he, UInt8.add_assoc]
  · simp [h4, execute, commit, operand, alu8, hx, UInt8.add_assoc]; rfl

def move (m : Machine) : Machine :=
  steer (steer (steer (steer m 0 1 0 255) 0 2 112 1) 1 4 0 255) 1 8 72 1

theorem movement {r : Rom} (h : Matches r) (m : Machine) :
    Path r 20 ⟨m,0⟩ ⟨move m,20⟩ := by
  let a := steer m 0 1 0 255
  let b := steer a 0 2 112 1
  let c := steer b 1 4 0 255
  have left : Path r 5 ⟨m,0⟩ ⟨a,5⟩ := by
    apply handler m 0 0 1 0 255 (by decide)
    all_goals rw [decoded h _ (by decide)]; rfl
  have right : Path r 5 ⟨a,5⟩ ⟨b,10⟩ := by
    apply handler a 5 0 2 112 1 (by decide)
    all_goals rw [decoded h _ (by decide)]; rfl
  have up : Path r 5 ⟨b,10⟩ ⟨c,15⟩ := by
    apply handler b 10 1 4 0 255 (by decide)
    all_goals rw [decoded h _ (by decide)]; rfl
  have down : Path r 5 ⟨c,15⟩ ⟨move m,20⟩ := by
    apply handler c 15 1 8 72 1 (by decide)
    all_goals rw [decoded h _ (by decide)]; rfl
  exact ((left.trans right).trans up).trans down

def nudge (x pad bit edge delta : UInt8) : UInt8 :=
  if pad &&& bit = 0 then x else if x = edge then x else x + delta

theorem steer_self (m : Machine) (axis bit edge delta : UInt8) (diff : 2 ≠ axis) :
    read (steer m axis bit edge delta).ram axis =
      nudge (read m.ram axis) (read m.ram 247) bit edge delta := by
  simp only [steer, nudge]
  split
  · exact off_write _ _ _ _ diff
  · split
    · exact off_write _ _ _ _ diff
    · exact at_write ..

theorem steer_other (m : Machine) (a bit edge delta i : UInt8) (h : 2 ≠ i) (h' : a ≠ i) :
    read (steer m a bit edge delta).ram i = read m.ram i := by
  simp only [steer]
  split
  · exact off_write _ _ _ _ h
  · split
    · exact off_write _ _ _ _ h
    · rw [off_write _ _ _ _ h', off_write _ _ _ _ h]

def axisStep (x pad neg pos maxPos : UInt8) : UInt8 :=
  nudge (nudge x pad neg 0 255) pad pos maxPos 1

theorem position (m : Machine) :
    read (move m).ram 0 = axisStep (read m.ram 0) (read m.ram 247) 1 2 112 ∧
    read (move m).ram 1 = axisStep (read m.ram 1) (read m.ram 247) 4 8 72 := by
  simp only [move, axisStep, steer_self _ 0 _ _ _ (by decide), steer_self _ 1 _ _ _ (by decide),
    steer_other _ 0 _ _ _ 1 (by decide) (by decide), steer_other _ 1 _ _ _ 0 (by decide) (by decide),
    steer_other _ 0 _ _ _ 247 (by decide) (by decide), steer_other _ 1 _ _ _ 247 (by decide) (by decide),
    and_self]

theorem axis_bounded (x pad neg pos maxPos : UInt8) (hx : x.toNat ≤ maxPos.toNat) :
    (axisStep x pad neg pos maxPos).toNat ≤ maxPos.toNat := by
  have bound : maxPos.toNat < 256 := maxPos.toNat_lt
  let y := nudge x pad neg 0 255
  have h : y.toNat ≤ maxPos.toNat := by
    simp only [y, nudge]
    split
    · exact hx
    · split
      · exact hx
      · rename_i h
        have hn : x.toNat ≠ 0 := fun eq => h (UInt8.toNat_inj.mp eq)
        simp [UInt8.toNat_add]
        omega
  change (nudge y pad pos maxPos 1).toNat ≤ maxPos.toNat
  unfold nudge
  split
  · exact h
  · split
    · exact h
    · rename_i ne
      have neq := mt UInt8.toNat_inj.mp ne
      simp [UInt8.toNat_add]
      omega

end WonderBit.Balloon
