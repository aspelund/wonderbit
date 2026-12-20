# WonderBit tests and proofs in Rattle

Run the [proved build](../proved/README.md) from the repository root with a dedicated checkout of the pinned compiler source.

```sh
./rattle/proved/build.sh "$upstream"
python3 tests/proved_stream.py
python3 tests/proved_mutations.py "$upstream"
```

The first command builds the player, checks its proofs and runs the native Rattle suite. It only installs the executable after all three succeed. Node assembles fixtures and stages source. Neither Rust nor Lean is needed for this step. The two optional Python checks exercise Linux file descriptors and deliberately break temporary copies of the engine.

## The frame theorem

The [production contract](annotate.mjs) attaches the following postcondition to
`pub fn respond(q: &Packet, f: &mut Frame)`. Rattle checks the body in
[engine.rt](../src/engine.rt). There is no `requires` clause on this function.

```text
ensures { specs.Response q.now f.new × specs.Exact q.now f.new }
```

[Refinement.antt](specs/Refinement.antt) defines the second conjunct.

```text
Exact q f = (i : ℕ) → i < 13203 → memory f i ≡ respond (memory q) i
```

Here `q` is the input array and `f` is the returned array. The unqualified
`respond` on the right is imported from [Wire.antt](specs/Wire.antt).
`memory` reads an array at the supplied offset. The fixed array types make
every offset in this statement valid. The old reply contents are unrestricted.

1. [Execution.antt](specs/Execution.antt) relates each mutable CPU loop head to a model state. The instructions already charged plus the model run with the remaining fuel must yield the original result. Every step preserves this equality. Halt and exhaustion discharge it separately.
2. [Raster.antt](specs/Raster.antt) tracks the filled scanline prefix, the completed sprite slots and the processed rows and columns of the current sprite. At completion every visible coordinate equals the model pixel. Both passes preserve the non-pixel bytes.
3. [Refinement.antt](specs/Refinement.antt) assembles the state, samples and status for either playback or inspection. It constructs the model’s `Encoded` relation for the real output array. `encoded_unique` then yields equality at an arbitrary offset. [The implementation proof](proofs/Lib.antt) supplies the actual branch results, stores and rendered buffer to `complete`.

## What runs

[tests.rt](src/tests.rt) runs under Rattle's own test harness. It calls the same `respond` function as the player. The twelve tests exercise all documented opcodes, the watchdog boundary, scrolling, transparency, clipping, sound across a save, opposing directions, inspection after timeout and gameplay on all five cartridges. Each cartridge receives all 256 controller values. A replay from a saved packet compares every reply byte for the final 65 inputs.

The [fixture generator](fixtures.mjs) assembles the actual cartridges. It embeds the ROM and initial state only in the test build. It also generates AnTT declarations for four instruction banks and checks their analyzer results by computation. The fifth bank, Tangerine Skies, is pinned independently in [Balloon.antt](specs/Balloon.antt). A mismatch in that bank stops the build. Artwork is outside the instruction bank.

## What is proved about the player

[annotate.mjs](annotate.mjs) adds proof clauses to the seven function headers in [engine.rt](../src/engine.rt). The bodies are shared with the Rust build. Each function is `#[total]` under Rattle's resource assumptions. [Loop invariants and measures](proofs/Invariants.antt) cover all eleven loops. [Proofs](proofs/Lib.antt) discharge the remaining obligations, including the following properties.

| Code | Guarantee |
| --- | --- |
| `arithmetic` | For all byte operands the result equals model arithmetic. |
| `execute` | Both final banks, the instruction count and exhaustion flag agree with the model, including halt on instruction 256. |
| `limit` | The backwards pass on a mutable array gives the [same bound](specs/Costs.antt) as the functional analyzer on the instruction bank. |
| `background`, `sprites` | All 12,288 final pixels equal the specified colors. Writes preserve every byte outside the pixel region. |
| `mix` | Given the registers on entry, all 400 PCM bytes agree with the two pulses, both saved phases advance exactly and the clock wraps at 256. No other bytes change. |
| `respond` | Both [Response](specs/Wire.antt) and [Exact](specs/Refinement.antt) hold on every returned frame. |

The I/O loop may block or fail. Its return contract and the trusted components are described in the [build guide](../proved/README.md). Resource exhaustion can still abort the process.

## What is proved about the model

The AnTT modules below are checked during the same build. They express the reference semantics using mathematical naturals, functions for memory and lists for input histories. Byte-valued input functions model byte arrays. No Lean executable is called by these proofs.

| Module | Property |
| --- | --- |
| [Cpu](specs/Cpu.antt) | Instruction decoding, register and map updates, execution satisfying the inductive rules, uniqueness and the fuel bound. |
| [Analysis](specs/Analysis.antt) | A positive bound guarantees normal completion in the modeled CPU for any state. Zero means unknown. |
| [Screen](specs/Screen.antt) | Painting in order agrees with selecting the highest opaque sprite. Palette and address bounds. |
| [Sound](specs/Sound.antt) | The next block begins at the exact 12-bit phase reached after 400 samples. Each mixed sample is in 2–254. |
| [Console](specs/Console.antt) | Frame and replay uniqueness, snapshot round trip, resume and independence of CPU execution from pattern bytes. |
| [Wire](specs/Wire.antt) | Unique encoded reply at every in-range offset. A positive inspection count from the player bounds execution in the model. |
| [Balloon](specs/Balloon.antt) | The original 71 instructions implement the specified movement and six-tile layout. Starting within bounds, every frame remains within the screen for any finite button sequence, including simultaneous directions. |

The Rattle and Lean models are independently specified. A formal proof equating the two models remains open. The assembler, browser, network and host adapters have separate tests. To exercise the player against Lean, install the host dependencies and run `npm run test:rattle` after building the verdict. The Rust-specific build regression still tests Rust.
