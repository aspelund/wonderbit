import WonderBit.ISA

namespace WonderBit

abbrev Samples := Bytes 400

/-- Two pulse channels. 24 kHz, 12-bit phase, six-bit volume.
    Frame boundaries are always multiples of 16 phase units (400 = 25 * 16). -/
@[inline] def pulse (pitch vol phase : UInt8) (i : Nat) : Nat :=
  let a := vol.toNat % 64
  let p := (phase.toNat * 16 + i * pitch.toNat) % 4096
  if p < 2048 then 64 + a else 64 - a

def sound (r : Bank) : Samples :=
  Vector.ofFn fun i => UInt8.ofNat
    (pulse r[242] r[243] r[248] i.val + pulse r[244] r[245] r[249] i.val)

def latch (m : Machine) : Machine :=
  let r := m.ram
  let r' := write r 246 (r[246] + 1)
  let r' := write r' 248 (r[248] + r[242] * 25)
  {m with ram := write r' 249 (r[249] + r[244] * 25)}

end WonderBit
