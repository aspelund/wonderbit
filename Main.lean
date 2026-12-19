import WonderBit.Console

/-! Framing shim. One process can handle any number of independent clients.
    stdin carries complete requests back-to-back. stdout is binary only. -/
def main : IO Unit := do
  let input ← IO.getStdin
  let output ← IO.getStdout
  repeat
    let mut packet := ByteArray.empty
    while packet.size < 17922 do
      let part ← input.read (17922 - packet.size).toUSize
      if part.isEmpty then
        if packet.isEmpty then return
        throw (IO.userError "Incomplete WonderBit request")
      packet := packet ++ part
    let some response := WonderBit.dispatch packet
      | throw (IO.userError "Invalid request length")
    output.write response
    output.flush
