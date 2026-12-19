import Std

/-! WonderBit v1. The wire encoding, including every reserved opcode. -/
namespace WonderBit

abbrev Bytes (n : Nat) := Vector UInt8 n
abbrev Bank := Bytes 256
abbrev Rom := Bytes 17408

structure Machine where
  ram : Bank
  map : Bank

structure Chip where
  mem : Machine
  pc : UInt8

inductive Op where
  | add | sub | mul | band | bor | xor | shl | shr

inductive Test where
  | eq | ne | lt

inductive Arg where
  | reg (addr : UInt8)
  | imm (byte : UInt8)

inductive Ins where
  | stop
  | put (dst : UInt8) (src : Arg)
  | alu (op : Op) (dst : UInt8) (rhs : Arg)
  | load (dst ptr : UInt8)
  | store (ptr src : UInt8)
  | peek (dst ptr : UInt8)
  | poke (ptr src : UInt8)
  | jump (target : UInt8)
  | branch (test : Test) (lhs : UInt8) (rhs : Arg) (target : UInt8)

def decode (code a b c : UInt8) : Ins :=
  match code.toNat with
  | 1 => .put a (.imm b)
  | 2 => .put a (.reg b)
  | 3 => .alu .add a (.reg b)
  | 4 => .alu .add a (.imm b)
  | 5 => .alu .sub a (.reg b)
  | 6 => .alu .band a (.imm b)
  | 7 => .alu .bor a (.imm b)
  | 8 => .alu .xor a (.reg b)
  | 9 => .alu .shl a (.imm b)
  | 10 => .alu .shr a (.imm b)
  | 11 => .load a b
  | 12 => .store a b
  | 13 => .peek a b
  | 14 => .poke a b
  | 15 => .jump a
  | 16 => .branch .eq a (.reg b) c
  | 17 => .branch .ne a (.reg b) c
  | 18 => .branch .lt a (.reg b) c
  | 19 => .branch .eq a (.imm b) c
  | 20 => .branch .ne a (.imm b) c
  | 21 => .branch .lt a (.imm b) c
  | 22 => .alu .mul a (.reg b)
  | 23 => .alu .band a (.reg b)
  | 24 => .alu .bor a (.reg b)
  | 25 => .alu .xor a (.imm b)
  | 26 => .alu .mul a (.imm b)
  | _ => .stop

@[inline] def fetch (rom : Rom) (pc : UInt8) : Ins :=
  let i := pc.toNat * 4
  have h : pc.toNat < 256 := pc.toNat_lt
  decode rom[i] rom[i+1] rom[i+2] rom[i+3]

@[inline] def read (b : Bank) (i : UInt8) : UInt8 := b[i.toNat]'i.toNat_lt

@[inline] def write (b : Bank) (i v : UInt8) : Bank := b.set i.toNat v i.toNat_lt

end WonderBit
