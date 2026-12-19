import WonderBit.ISA

namespace WonderBit

abbrev Pixels := Bytes (128 * 96)

/-- The ROM has 256 patterns after its 1 KiB instruction bank. -/
@[inline] def texel (rom : Rom) (tile : UInt8) (x y : Nat) : UInt8 :=
  have h : tile.toNat < 256 := tile.toNat_lt
  rom[1024 + tile.toNat * 64 + y % 8 * 8 + x % 8] % 16

@[inline] def background (rom : Rom) (m : Machine) (x y : Nat) : UInt8 :=
  let u := (x + m.ram[240].toNat) % 128
  let v := (y + m.ram[241].toNat) % 128
  texel rom m.map[v / 8 * 16 + u / 8] u v

/-- Sprite 15 has highest priority. Slot pattern 0 disables the sprite.
    The background is opaque. Sprite ink 0 reveals lower layers. -/
@[inline] def sprite (rom : Rom) (r : Bank) (i : Fin 16) (x y : Nat) : UInt8 :=
  let a := 192 + i.val * 3
  let id := r[a+2]
  if id == 0 then 0 else
    let l := r[a].toNat
    let t := r[a+1].toNat
    if x < l || y < t || l + 8 ≤ x || t + 8 ≤ y then 0
    else texel rom id (x-l) (y-t)

def scan (rom : Rom) (m : Machine) (x y : Nat) : (n : Nat) → n ≤ 16 → UInt8
  | 0, _ => background rom m x y
  | n+1, h =>
    let ink := sprite rom m.ram ⟨n, h⟩ x y
    if ink == 0 then scan rom m x y n (Nat.le_of_succ_le h) else ink

def render (rom : Rom) (m : Machine) : Pixels :=
  Vector.ofFn fun i => scan rom m (i.val % 128) (i.val / 128) 16 (by decide)

end WonderBit
