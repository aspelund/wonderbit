import Proofs.CPU
import WonderBit.Video

namespace WonderBit.Spec

def pattern (rom : Rom) (id : UInt8) (u v : Nat) : Nat :=
  have h : id.toNat < 256 := id.toNat_lt
  rom[1024 + id.toNat * 64 + v % 8 * 8 + u % 8].toNat % 16

def backdrop (rom : Rom) (s : State) (x y : Nat) : Nat :=
  let u := (x + (s.ram 240).toNat) % 128
  let v := (y + (s.ram 241).toNat) % 128
  let tile := s.map (UInt8.ofNat (v / 8 * 16 + u / 8))
  pattern rom tile u v

def layer (rom : Rom) (s : State) (x y i : Nat) : Nat :=
  let base := 192 + i * 3
  let l := (s.ram (UInt8.ofNat base)).toNat
  let t := (s.ram (UInt8.ofNat (base+1))).toNat
  let id := s.ram (UInt8.ofNat (base+2))
  if id ≠ 0 ∧ l ≤ x ∧ x < l + 8 ∧ t ≤ y ∧ y < t + 8 then
    pattern rom id (x-l) (y-t)
  else 0

/-- Paint back-to-front, overwriting only with opaque ink. -/
def paint (rom : Rom) (s : State) (x y n : Nat) : Nat :=
  (List.range n).foldl (fun under i =>
    let ink := layer rom s x y i
    if ink = 0 then under else ink) (backdrop rom s x y)

end WonderBit.Spec

namespace WonderBit

theorem indexed (r : Bank) (n : Nat) (h : n < 256) :
    read r (UInt8.ofNat n) = r[n] := by
  simp [read, Nat.mod_eq_of_lt h]

theorem texel_correct (rom : Rom) (id : UInt8) (u v : Nat) :
    (texel rom id u v).toNat = Spec.pattern rom id u v := by
  simp [texel, Spec.pattern, UInt8.toNat_mod]

theorem backdrop_correct (rom : Rom) (m : Machine) (x y : Nat) :
    (background rom m x y).toNat = Spec.backdrop rom (view m) x y := by
  unfold background Spec.backdrop
  simp only [texel_correct, view, read]
  have h (u v : Nat) : (UInt8.ofNat (v % 128 / 8 * 16 + u % 128 / 8)).toNat =
      v % 128 / 8 * 16 + u % 128 / 8 := by
    simp [UInt8.toNat_ofNat, Nat.mod_eq_of_lt (by omega : v % 128 / 8 * 16 + u % 128 / 8 < 256)]
  simp only [h]
  rfl

theorem sprite_correct (rom : Rom) (m : Machine) (i : Fin 16) (x y : Nat) :
    (sprite rom m.ram i x y).toNat = Spec.layer rom (view m) x y i.val := by
  unfold sprite Spec.layer
  simp only [view, indexed m.ram (192+i.val*3) (by omega),
    indexed m.ram (192+i.val*3+1) (by omega), indexed m.ram (192+i.val*3+2) (by omega)]
  simp only [beq_iff_eq, Bool.or_eq_true, decide_eq_true_eq]
  grind [texel_correct, UInt8.toNat_zero]

theorem scan_correct (rom : Rom) (m : Machine) (x y n : Nat) (h : n ≤ 16) :
    (scan rom m x y n h).toNat = Spec.paint rom (view m) x y n := by
  induction n with
  | zero => exact backdrop_correct ..
  | succ n ih =>
    rw [scan]
    have prev := ih (Nat.le_of_succ_le h)
    unfold Spec.paint at *
    rw [List.range_succ, List.foldl_append]
    simp only [List.foldl_cons, List.foldl_nil, ← prev,
      ← sprite_correct rom m ⟨n,h⟩ x y, beq_iff_eq]
    have zero (v : UInt8) : v.toNat = 0 ↔ v = 0 := UInt8.toNat_inj (b := 0)
    simp only [zero]
    split <;> rfl

theorem render_correct (rom : Rom) (m : Machine) (i : Nat) (hi : i < 128 * 96) :
    (render rom m)[i].toNat = Spec.paint rom (view m) (i % 128) (i / 128) 16 := by
  simp [render, scan_correct]

theorem Spec.paint.palette (rom : Rom) (s : Spec.State) (x y n : Nat) :
    Spec.paint rom s x y n < 16 := by
  induction n with
  | zero => exact Nat.mod_lt _ (by decide : 0 < 16)
  | succ n ih =>
    unfold Spec.paint at *
    rw [List.range_succ, List.foldl_append]
    simp only [List.foldl_cons, List.foldl_nil]
    split
    · exact ih
    · simp only [Spec.layer]
      split
      · exact Nat.mod_lt _ (by decide : 0 < 16)
      · decide

end WonderBit
