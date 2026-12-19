import Proofs.Balloon.Program

open WonderBit.Balloon

/-- Print the byte prefix assumed by Matches in the proof. -/
def main : IO Unit := do
  for i in List.range 71 do
    let w := word (UInt8.ofNat i)
    IO.println s!"{w.op} {w.a} {w.b} {w.c}"
