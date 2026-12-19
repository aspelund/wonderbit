import WonderBit.Analysis
import WonderBit.CPU
import WonderBit.Video
import WonderBit.Audio

namespace WonderBit

structure Frame where
  state : Machine
  pixels : Pixels
  pcm : Samples
  cycles : Nat
  exhausted : Bool

def tick (rom : Rom) (m : Machine) (buttons : UInt8) : Frame :=
  let cpu := run rom 256 (start m buttons)
  let next := latch cpu.mem
  ⟨next, render rom next, sound cpu.mem.ram, cpu.used, cpu.exhausted⟩

/-- Paused inspection leaves memory intact and emits silence. The cycle field reports a static limit. -/
def inspectFrame (rom : Rom) (m : Machine) : Frame :=
  ⟨m, render rom m, Vector.replicate 400 128, limit rom, false⟩

abbrev Snapshot := Bytes 512
abbrev Request := Bytes 17922
abbrev Reply := Bytes 13203

def save (m : Machine) : Snapshot := m.ram ++ m.map
def restore (b : Snapshot) : Machine := ⟨b.extract 0 256, b.extract 256 512⟩

def pack (f : Frame) : Reply :=
  let stats : Bytes 3 :=
    #v[UInt8.ofNat f.cycles, UInt8.ofNat (f.cycles / 256), if f.exhausted then 1 else 0]
  save f.state ++ f.pixels ++ f.pcm ++ stats

def cartridge (q : Request) : Rom := q.extract 0 17408
def initial (q : Request) : Machine := restore (q.extract 17408 17920)

def respond (q : Request) : Reply :=
  let rom := cartridge q
  let m := initial q
  pack (if q[17921] = 0 then tick rom m q[17920] else inspectFrame rom m)

def dispatch (bytes : ByteArray) : Option ByteArray :=
  if h : bytes.data.size = 17922 then
    some ⟨(respond ⟨bytes.data, h⟩).toArray⟩
  else none

end WonderBit
