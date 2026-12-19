import Proofs.Wire

namespace WonderBit

theorem Loaded.unique {q r m r' m'} (a : Loaded q r m) (b : Loaded q r' m') :
    r = r' ∧ m = m' := by
  have hr := Vector.ext (xs := r) (ys := r') fun i hi => (a.code i hi).trans (b.code i hi).symm
  have hm := Vector.ext (xs := m.ram) (ys := m'.ram) fun i hi => (a.data i hi).trans (b.data i hi).symm
  have ht := Vector.ext (xs := m.map) (ys := m'.map) fun i hi => (a.tiles i hi).trans (b.tiles i hi).symm
  cases m; cases m'
  exact ⟨hr, by simp_all⟩

theorem Encoded.unique {f a b} (ha : Encoded a f) (hb : Encoded b f) : a = b := by
  apply Vector.ext
  intro i hi
  by_cases r : i < 256
  · exact (ha.ram i r).trans (hb.ram i r).symm
  by_cases t : i < 512
  · obtain ⟨j,hj,rfl⟩ : ∃ j, j < 256 ∧ i = 256+j := ⟨i-256, by omega, by omega⟩
    exact (ha.map j hj).trans (hb.map j hj).symm
  by_cases p : i < 12800
  · obtain ⟨j,hj,rfl⟩ : ∃ j, j < 12288 ∧ i = 512+j := ⟨i-512, by omega, by omega⟩
    exact (ha.pixels j hj).trans (hb.pixels j hj).symm
  by_cases w : i < 13200
  · obtain ⟨j,hj,rfl⟩ : ∃ j, j < 400 ∧ i = 12800+j := ⟨i-12800, by omega, by omega⟩
    exact (ha.audio j hj).trans (hb.audio j hj).symm
  have eq := ha.cycles.trans hb.cycles.symm
  have ax : a[13200].toNat < 256 := UInt8.toNat_lt _
  have bx : b[13200].toNat < 256 := UInt8.toNat_lt _
  obtain rfl | rfl | rfl : i = 13200 ∨ i = 13201 ∨ i = 13202 := by omega
  · apply UInt8.toNat_inj.mp; omega
  · apply UInt8.toNat_inj.mp; omega
  · exact ha.timeout.trans hb.timeout.symm

theorem Paused.unique {r m a b} (ha : Paused r m a) (hb : Paused r m b) : a = b := by
  have hm := ha.unchanged.trans hb.unchanged.symm
  have hc := ha.idle.1.trans hb.idle.1.symm
  have he := ha.idle.2.trans hb.idle.2.symm
  have hp := Vector.ext (xs := a.pixels) (ys := b.pixels) fun i hi =>
    UInt8.toNat_inj.mp ((ha.screen i hi).1.trans (hb.screen i hi).1.symm)
  have hw := Vector.ext (xs := a.pcm) (ys := b.pcm) fun i hi =>
    (ha.silent i hi).trans (hb.silent i hi).symm
  cases a; cases b
  simp_all only

theorem Contract.unique {q a b} (ha : Contract q a) (hb : Contract q b) : a = b := by
  obtain ⟨r,m,f,l,e,c⟩ := ha
  obtain ⟨r',m',g,l',e',c'⟩ := hb
  obtain ⟨rfl,rfl⟩ := l.unique l'
  have eq : f = g := by
    split at c <;> rename_i h <;> simp only [h] at c' <;> exact c.unique c'
  subst g
  exact e.unique e'

/-- The specification specifies exactly one possible reply for every packet. -/
theorem wire_iff (q : Request) (b : Reply) : Contract q b ↔ b = respond q :=
  ⟨fun h => h.unique (respond_correct q), by rintro rfl; exact respond_correct q⟩

/-- Only the 1 KiB instruction bank influences CPU results. Art swaps can
    affect pixel output but cannot change the CPU, RAM, audio or watchdog. -/
theorem art_isolation {a b : Rom} (h : ∀ i (_ : i < 1024), a[i] = b[i]) (p : Chip) (fuel : Nat) :
    run a fuel p = run b fuel p := by
  have same (pc : UInt8) : fetch a pc = fetch b pc := by
    have hc : pc.toNat < 256 := pc.toNat_lt
    unfold fetch
    simp only [h _ (by omega : pc.toNat*4 < 1024), h _ (by omega : pc.toNat*4+1 < 1024),
               h _ (by omega : pc.toNat*4+2 < 1024), h _ (by omega : pc.toNat*4+3 < 1024)]
  induction fuel generalizing p with
  | zero => rfl
  | succ n ih => simp only [run, same, ih]

end WonderBit
