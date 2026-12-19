import WonderBit.CPU

namespace WonderBit

/-! Conservative, linear-time control flow analysis. A positive entry is
    an upper bound including the terminating instruction. Zero means unknown. -/
abbrev Costs := Vector Nat 256

def cost (table : Costs) (pc : UInt8) : Nat := table[pc.toNat]'pc.toNat_lt

def extendCost (a b : Nat) : Nat :=
  if a = 0 ∨ b = 0 then 0 else max a b + 1

def price (table : Costs) (pc : UInt8) : Ins → Nat
  | .stop => 1
  | .jump a => extendCost (cost table a) (cost table a)
  | .branch _ _ _ a => extendCost (cost table (pc + 1)) (cost table a)
  | _ => extendCost (cost table (pc + 1)) (cost table (pc + 1))

def analyze (rom : Rom) (table : Costs) (pc : UInt8) : Costs :=
  table.set pc.toNat (price table pc (fetch rom pc)) pc.toNat_lt

def limit (rom : Rom) : Nat :=
  let slots := (List.range 256).reverse.map UInt8.ofNat
  let table := slots.foldl (analyze rom) (Vector.replicate 256 0)
  let n := cost table 0
  if n ≤ 256 then n else 0

end WonderBit
