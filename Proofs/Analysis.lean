import WonderBit.Analysis

namespace WonderBit

private def Sound (r : Rom) (t : Costs) : Prop :=
  ∀ (p : Chip) (fuel : Nat), 0 < cost t p.pc → cost t p.pc ≤ fuel →
    (run r fuel p).exhausted = false ∧ (run r fuel p).used ≤ cost t p.pc

private theorem next_cheaper (p q : Chip) (t : Costs) (ins : Ins)
    (step : execute p ins = some q) (pos : 0 < price t p.pc ins) :
    0 < cost t q.pc ∧ cost t q.pc < price t p.pc ins := by
  cases ins <;> simp [execute, price, commit, extendCost] at step pos ⊢
  all_goals subst q; simp only
  all_goals split <;> grind

private theorem preserves (r : Rom) (t : Costs) (pc : UInt8) (valid : Sound r t) :
    Sound r (analyze r t pc) := by
  intro p fuel hp hf
  simp only [cost, analyze, Vector.getElem_set, UInt8.toNat_inj] at hf hp ⊢
  by_cases same : pc = p.pc
  · subst pc
    simp only [↓reduceIte] at hf hp ⊢
    cases fuel with
    | zero => omega
    | succ n =>
      rw [run]
      cases he : execute p (fetch r p.pc) with
      | none => exact ⟨rfl, hp⟩
      | some q =>
        obtain ⟨pos, lt⟩ := next_cheaper p q t _ he hp
        obtain ⟨halt, bound⟩ := valid q n pos (by omega)
        exact ⟨halt, Nat.succ_le_of_lt (Nat.lt_of_le_of_lt bound lt)⟩
  · simp only [same, ↓reduceIte] at hf hp ⊢
    exact valid p fuel hp hf

private theorem sound_fold (r : Rom) (slots : List UInt8) (t : Costs) (v : Sound r t) :
    Sound r (slots.foldl (analyze r) t) := by
  induction slots generalizing t with
  | nil => exact v
  | cons a _ ih => exact ih _ (preserves r t a v)

theorem limit_le (r : Rom) : limit r ≤ 256 := by
  simp only [limit]
  split <;> omega

/-- For *all* initial states and button inputs, the cartridge halts normally
    within the reported bound if that bound is positive. -/
theorem limit_sound (r : Rom) (m : Machine) (buttons : UInt8) (h : 0 < limit r) :
    (run r 256 (start m buttons)).exhausted = false ∧
    (run r 256 (start m buttons)).used ≤ limit r := by
  have empty : Sound r (Vector.replicate 256 0) := by
    intro p fuel hp
    simp [cost] at hp
  simp only [limit] at h ⊢
  split at h <;> rename_i cond
  · simp only [cond, ↓reduceIte]
    exact sound_fold r _ _ empty (start m buttons) 256 h cond
  · omega

end WonderBit
