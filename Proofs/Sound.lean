import Proofs.CPU
import WonderBit.Audio

namespace WonderBit.Spec

def phase (pitch phaseByte : UInt8) (sample : Nat) : Nat :=
  (16 * phaseByte.toNat + pitch.toNat * sample) % 4096

def wave (pitch vol phaseByte : UInt8) (i : Nat) : Int :=
  let amplitude : Int := (vol.toNat % 64)
  if phase pitch phaseByte i < 2048 then amplitude else -amplitude

def pcm (s : State) (i : Nat) : Int :=
  128 + wave (s.ram 242) (s.ram 243) (s.ram 248) i +
    wave (s.ram 244) (s.ram 245) (s.ram 249) i

def advance (pitch phaseByte : UInt8) : UInt8 :=
  UInt8.ofNat (phase pitch phaseByte 400 / 16)

def finish (s : State) : State :=
  let r := update s.ram 246 (successor (s.ram 246))
  let r := update r 248 (advance (s.ram 242) (s.ram 248))
  {s with ram := update r 249 (advance (s.ram 244) (s.ram 249))}

end WonderBit.Spec

namespace WonderBit

theorem pulse_correct (p v a : UInt8) (i : Nat) :
    (pulse p v a i : Int) = 64 + Spec.wave p v a i ∧
    1 ≤ pulse p v a i ∧ pulse p v a i ≤ 127 := by
  simp only [pulse, Spec.wave, Spec.phase, Nat.mul_comm 16, Nat.mul_comm p.toNat]
  split <;> omega

theorem sound_correct (r : Machine) (i : Nat) (hi : i < 400) :
    ((sound r.ram)[i].toNat : Int) = Spec.pcm (view r) i ∧
    2 ≤ Spec.pcm (view r) i ∧ Spec.pcm (view r) i ≤ 254 := by
  have a := pulse_correct r.ram[242] r.ram[243] r.ram[248] i
  have b := pulse_correct r.ram[244] r.ram[245] r.ram[249] i
  simp [sound, Spec.pcm, view, read]
  omega

theorem advance_correct (p a : UInt8) : Spec.advance p a = a + p * 25 := by
  apply UInt8.toNat_inj.mp
  simp [Spec.advance, Spec.phase, UInt8.toNat_add, UInt8.toNat_mul]
  omega

/-- With unchanged pitch the phase of the first sample in the next frame is
    exactly the next point on the same waveform. There is no phase truncation. -/
theorem continuous_phase (p a : UInt8) :
    Spec.phase p (Spec.advance p a) 0 = Spec.phase p a 400 := by
  simp [Spec.phase, Spec.advance]
  omega

theorem latch_correct (m : Machine) : view (latch m) = Spec.finish (view m) := by
  simp only [latch, view, Spec.finish, write_correct, advance_correct, increment_correct]
  rfl

end WonderBit
