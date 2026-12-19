import WonderBit.Console
import Proofs.Screen
import Proofs.Sound

namespace WonderBit

/-- External contract. The witness is the abstract state immediately after
    the CPU stops and before hardware advances the clock and oscillators. -/
structure Correct (rom : Rom) (s : Spec.State) (buttons : UInt8) (f : Frame) : Prop where
  bounded : 1 ≤ f.cycles ∧ f.cycles ≤ 256 ∧ (f.exhausted = true → f.cycles = 256)
  cpu : ∃ t, Spec.Runs (fetch rom) 256 (Spec.boot s buttons) t f.cycles f.exhausted ∧
    view f.state = Spec.finish t ∧
    ∀ i (hi : i < 400), ((f.pcm[i]).toNat : Int) = Spec.pcm t i ∧
      2 ≤ Spec.pcm t i ∧ Spec.pcm t i ≤ 254
  video : ∀ i (hi : i < 128 * 96),
    f.pixels[i].toNat = Spec.paint rom (view f.state) (i % 128) (i / 128) 16 ∧ f.pixels[i].toNat < 16

theorem screen (r : Rom) (m : Machine) (i : Nat) (hi : i < 128 * 96) :
    (render r m)[i].toNat = Spec.paint r (view m) (i % 128) (i / 128) 16 ∧
    (render r m)[i].toNat < 16 := by
  rw [render_correct]
  exact ⟨rfl, Spec.paint.palette ..⟩

theorem tick_correct (r : Rom) (m : Machine) (buttons : UInt8) :
    Correct r (view m) buttons (tick r m buttons) := by
  refine ⟨bounded r (start m buttons), ?_, screen r _⟩
  have h := run_correct r 256 (start m buttons)
  rw [start_correct] at h
  exact ⟨_, h, latch_correct _, sound_correct _⟩

/-- Observational determinism of the *specification*, including every PCM
    sample and pixel, independent of how the implementation executes. -/
theorem Correct.unique {r s pad a b} (ha : Correct r s pad a) (hb : Correct r s pad b) :
    a = b := by
  obtain ⟨sa, ca, la, wa⟩ := ha.cpu
  obtain ⟨sb, cb, lb, wb⟩ := hb.cpu
  obtain ⟨rfl, hc, he⟩ := ca.unique cb
  have hm := view_injective (la.trans lb.symm)
  have hp : a.pixels = b.pixels := by
    apply Vector.ext
    intro i hi
    apply UInt8.toNat_inj.mp
    rw [(ha.video i hi).1, (hb.video i hi).1, hm]
  have hw : a.pcm = b.pcm := by
    apply Vector.ext
    intro i hi
    apply UInt8.toNat_inj.mp
    exact Int.ofNat_inj.mp ((wa i hi).1.trans (wb i hi).1.symm)
  cases a; cases b
  simp_all only [and_self]

theorem snapshot_roundtrip (m : Machine) : restore (save m) = m := by
  cases m with
  | mk r t =>
    simp only [restore, save, Machine.mk.injEq]
    constructor
    · apply Vector.ext
      intro i hi
      have h : i < 256 := hi
      rw [Vector.getElem_extract, Vector.getElem_append (xs := r) (ys := t)]
      simp [h]
    · apply Vector.ext
      intro i hi
      rw [Vector.getElem_extract, Vector.getElem_append (xs := r) (ys := t)]
      simp [show ¬ 256 + i < 256 by omega]

theorem snapshot_exact (b : Snapshot) : save (restore b) = b := by
  apply Vector.ext
  intro i hi
  simp only [save, restore]
  rw [Vector.getElem_append (xs := b.extract 0 256) (ys := b.extract 256 512)]
  split
  · rw [Vector.getElem_extract]; simp
  · rw [Vector.getElem_extract]
    simp [Nat.add_sub_of_le (by omega : 256 ≤ i)]

/-- Input records may change cartridges between any two frames. -/
abbrev Event := Rom × UInt8

def replay : Machine → List Event → List Frame
  | _, [] => []
  | m, (r, pad) :: es =>
    let f := tick r m pad
    f :: replay f.state es

inductive Valid : Spec.State → List Event → List Frame → Prop
  | done (s) : Valid s [] []
  | cons {r s pad f es fs} (head : Correct r s pad f)
      (tail : Valid (view f.state) es fs) : Valid s ((r, pad) :: es) (f :: fs)

theorem replay_iff (m : Machine) (es : List Event) (fs : List Frame) :
    Valid (view m) es fs ↔ fs = replay m es := by
  constructor
  · intro h
    induction es generalizing fs m with
    | nil => cases h; rfl
    | cons e es ih =>
      cases h with
      | cons head tail =>
        rw [replay, head.unique (tick_correct _ _ _), ih _ _ tail]
        rw [head.unique (tick_correct _ _ _)]
  · rintro rfl
    induction es generalizing m with
    | nil => exact .done _
    | cons e es ih =>
      cases e
      exact .cons (tick_correct ..) (ih _)

theorem resume (m : Machine) (es : List Event) :
    replay (restore (save m)) es = replay m es := by rw [snapshot_roundtrip]

end WonderBit
