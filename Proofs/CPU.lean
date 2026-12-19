import WonderBit.CPU
import Proofs.Model

namespace WonderBit

def view (m : Machine) : Spec.State := ⟨read m.ram, read m.map⟩
def abstractCpu (p : Chip) : Spec.Cpu := ⟨view p.mem, p.pc⟩

theorem write_correct (r : Bank) (a b : UInt8) :
    read (write r a b) = Spec.update (read r) a b := by
  funext i
  simp [read, write, Spec.update, Vector.getElem_set, UInt8.toNat_inj]

theorem view_injective {m n : Machine} (h : view m = view n) : m = n := by
  have ext : ∀ a b : Bank, read a = read b → a = b := by
    intro a b eq
    apply Vector.ext
    intro i hi
    have := congrFun eq (UInt8.ofNatLT i hi)
    simpa [read] using this
  cases m; cases n
  simp only [view, Spec.State.mk.injEq, Machine.mk.injEq] at *
  exact ⟨ext _ _ h.1, ext _ _ h.2⟩

theorem alu_correct (x y : UInt8) (op : Op) :
    (alu8 x y op).toNat = Spec.math x.toNat y.toNat op := by
  have hy : y.toNat < 256 := y.toNat_lt
  cases op <;> simp [alu8, Spec.math, UInt8.toNat_add, UInt8.toNat_sub,
    UInt8.toNat_mul, UInt8.toNat_and, UInt8.toNat_or, UInt8.toNat_xor,
    UInt8.toNat_shiftLeft, UInt8.toNat_shiftRight]
  omega

theorem test_correct (x y : UInt8) (t : Test) :
    compareBytes x y t = true ↔ Spec.holds x.toNat y.toNat t := by
  cases t <;> simp [Spec.holds, compareBytes, UInt8.lt_iff_toNat_lt, UInt8.toNat_inj]

theorem increment_correct (x : UInt8) : Spec.successor x = x + 1 := by
  unfold Spec.successor
  rw [← UInt8.ofNat_toNat (x := x + 1), UInt8.toNat_add]
  rfl

theorem argument_correct (m : Machine) (a : Arg) :
    Spec.value (view m) a = operand m.ram a := by cases a <;> rfl

theorem commit_correct (p : Chip) (a b : UInt8) :
    abstractCpu (commit p a b) = Spec.assign (abstractCpu p) a b := by
  simp [abstractCpu, commit, Spec.assign, increment_correct, view, write_correct]

theorem execute_correct (p : Chip) (i : Ins) :
    (execute p i).map abstractCpu = Spec.step (abstractCpu p) i := by
  have h (x y : UInt8) (op : Op) :
      UInt8.ofNat (Spec.math x.toNat y.toNat op) = alu8 x y op := by
    rw [← alu_correct, UInt8.ofNat_toNat]
  cases i <;> simp only [execute, Option.map, Spec.step, commit_correct] <;>
    simp [abstractCpu, argument_correct, increment_correct, test_correct, h]
  all_goals simp [view, write_correct]
  split <;> simp_all

theorem start_correct (m : Machine) (pad : UInt8) :
    abstractCpu (start m pad) = Spec.boot (view m) pad := by
  simp [start, abstractCpu, Spec.boot, view, write_correct]

theorem run_correct (rom : Rom) (n : Nat) (p : Chip) :
    Spec.Runs (fetch rom) n (abstractCpu p) (view (run rom n p).mem)
      (run rom n p).used (run rom n p).exhausted := by
  induction n generalizing p with
  | zero => exact .timeout _
  | succ n ih =>
    have h := (execute_correct p (fetch rom p.pc)).symm
    rw [run]
    cases he : execute p (fetch rom p.pc) with
    | none => rw [he] at h; exact .halt h
    | some q => rw [he] at h; exact .more h (ih q)

theorem Spec.Runs.unique {f n p s k b s' k' b'}
    (a : Runs f n p s k b) (d : Runs f n p s' k' b') :
    s = s' ∧ k = k' ∧ b = b' := by
  induction a generalizing s' k' b' with
  | timeout => cases d; simp
  | halt h => cases d with
    | halt => simp
    | more h' => simp [h] at h'
  | more h _ ih => cases d with
    | halt h' => simp [h] at h'
    | more h' rest =>
      rw [h] at h'
      cases Option.some.inj h'
      obtain ⟨rfl, rfl, rfl⟩ := ih rest
      simp

theorem Spec.Runs.budget {f n p s k b} (r : Runs f n p s k b) :
    k ≤ n ∧ (b = true → k = n) ∧ (n ≠ 0 → 0 < k) := by
  induction r with
  | timeout => simp
  | halt => simp
  | more _ _ ih => grind

theorem bounded (rom : Rom) (p : Chip) :
    let r := run rom 256 p
    1 ≤ r.used ∧ r.used ≤ 256 ∧ (r.exhausted = true → r.used = 256) := by
  have ⟨a,b,c⟩ := (run_correct rom 256 p).budget
  exact ⟨c (by decide), a, b⟩

end WonderBit
