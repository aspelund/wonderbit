import Proofs.Analysis
import Proofs.Console

namespace WonderBit

attribute [local irreducible] limit

/-- Input and output contracts are byte offsets, independent of the
    implementation's slices and concatenations. -/
structure Loaded (q : Request) (rom : Rom) (m : Machine) : Prop where
  code : ∀ i (_ : i < 17408), rom[i] = q[i]
  data : ∀ i (_ : i < 256), m.ram[i] = q[17408+i]
  tiles : ∀ i (_ : i < 256), m.map[i] = q[17664+i]

theorem load_correct (q : Request) : Loaded q (cartridge q) (initial q) := by
  constructor <;> intro i hi <;> simp only [cartridge, initial, restore] <;>
    rw [Vector.getElem_extract] <;> try rw [Vector.getElem_extract]
  all_goals simp [← Nat.add_assoc]

structure Encoded (b : Reply) (f : Frame) : Prop where
  ram : ∀ i (_ : i < 256), b[i] = f.state.ram[i]
  map : ∀ i (_ : i < 256), b[256+i] = f.state.map[i]
  pixels : ∀ i (_ : i < 12288), b[512+i] = f.pixels[i]
  audio : ∀ i (_ : i < 400), b[12800+i] = f.pcm[i]
  cycles : b[13200].toNat + 256 * b[13201].toNat = f.cycles
  timeout : b[13202] = if f.exhausted then 1 else 0

private theorem left {n m : Nat} (a : Bytes n) (b : Bytes m) (i : Nat) (hi : i < n) :
    (a ++ b)[i] = a[i] := by simp [hi]

private theorem right {n m : Nat} (a : Bytes n) (b : Bytes m) (i : Nat) (hi : i < m) :
    (a ++ b)[n + i] = b[i] := by
  simp

theorem pack_correct (f : Frame) (h : f.cycles ≤ 256) : Encoded (pack f) f := by
  let s : Bytes 3 :=
    #v[UInt8.ofNat f.cycles, UInt8.ofNat (f.cycles / 256), if f.exhausted then 1 else 0]
  have first (i : Nat) (hi : i < 512) : (pack f)[i] = (save f.state)[i] := by
    exact (left _ s i (by omega : i < 13200)).trans
      ((left _ f.pcm i (by omega : i < 12800)).trans (left _ f.pixels i hi))
  have stat (i : Nat) (hi : i < 3) : (pack f)[13200 + i] = s[i] :=
    right (save f.state ++ f.pixels ++ f.pcm) _ _ hi
  constructor
  · intro i hi; exact (first i (by omega)).trans (left _ _ _ hi)
  · intro i hi; exact (first (256+i) (by omega)).trans (right _ _ _ hi)
  · intro i hi
    exact (left _ s (512+i) (by omega : 512+i < 13200)).trans
      ((left _ f.pcm (512+i) (by omega : 512+i < 12800)).trans (right (save f.state) _ _ hi))
  · intro i hi
    exact (left _ s (12800+i) (by omega : 12800+i < 13200)).trans
      (right (save f.state ++ f.pixels) _ _ hi)
  · have lo : (pack f)[13200] = UInt8.ofNat f.cycles := stat 0 (by decide)
    have up : (pack f)[13201] = UInt8.ofNat (f.cycles / 256) := stat 1 (by decide)
    rw [lo, up]
    simp
    omega
  · exact stat 2 (by decide)

structure Paused (r : Rom) (m : Machine) (f : Frame) : Prop where
  unchanged : f.state = m
  silent : ∀ i (_ : i < 400), f.pcm[i] = 128
  idle : f.cycles = limit r ∧ f.exhausted = false
  screen : ∀ i (_ : i < 12288),
    f.pixels[i].toNat = Spec.paint r (view m) (i % 128) (i / 128) 16 ∧ f.pixels[i].toNat < 16

def Contract (q : Request) (b : Reply) : Prop :=
  ∃ r m f, Loaded q r m ∧ Encoded b f ∧
    (if q[17921] = 0 then Correct r (view m) q[17920] f else Paused r m f)

theorem respond_correct (q : Request) : Contract q (respond q) := by
  unfold Contract respond
  by_cases h : q[17921] = 0
  · simp only [h]
    have t := tick_correct (cartridge q) (initial q) q[17920]
    exact ⟨_, _, _, load_correct q, pack_correct _ t.bounded.2.1, t⟩
  · simp only [h]
    exact ⟨_, _, _, load_correct q, pack_correct (inspectFrame (cartridge q) (initial q)) (limit_le (cartridge q)),
      ⟨rfl, by simp [inspectFrame], ⟨rfl,rfl⟩, screen _ _⟩⟩

theorem dispatch_correct (bytes : ByteArray) :
    if h : bytes.data.size = 17922 then
      ∃ b : Reply, dispatch bytes = some ⟨b.toArray⟩ ∧ Contract ⟨bytes.data,h⟩ b
    else dispatch bytes = none := by
  unfold dispatch
  split
  · exact ⟨_, rfl, respond_correct _⟩
  · rfl

end WonderBit
