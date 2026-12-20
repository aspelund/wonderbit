# Verification in Lean and Rattle

## Lean reference

The unit of verification is a complete digital console transaction. Its input
is a cartridge, all mutable machine state, an eight-bit controller value and
a mode byte. Its output contains the next state, all video palette indices,
all PCM samples, a cycle field and the watchdog flag.

For every valid input, the specification admits exactly one output. The Lean
reference function computes that output. This includes
malformed instruction bytes, arbitrary initial memory, indirect addressing,
self-jumps and every combination of buttons. Wrong-length byte arrays are
rejected by dispatch. The outer stream reader is a separate I/O adapter.

## Where to start reading

* WonderBit/ISA.lean defines the machine's wire instruction encoding. There
  is one canonical fetch and decode function. The reference model and
  implementation share this definition, the byte type, dimensions and ROM.
* Proofs/Model.lean defines the reference CPU using total functions for
  memory, arithmetic on natural numbers and the inductive Runs relation.
  The implementation uses bounded vectors and native UInt8 operations.
* Proofs/CPU.lean proves instruction refinement, memory update semantics,
  uniqueness of the reference execution, and the 1–256 instruction bound.
  The timeout case commits the final state. A normal halt on instruction
  256 remains distinguishable from exhausting the budget.
* Proofs/Screen.lean specifies painting the background and all 16 layers
  back to front. The executable scans front to back and stops at the first
  opaque texel. The proof covers every pixel and the 0–15 output range.
* Proofs/Sound.lean relates each of the 400 samples to a signed mathematical
  mix, proves a range of 2–254 and checks that phase survives frame boundaries
  exactly for unchanged pitch. A cartridge can intentionally reset phase.
* Proofs/Console.lean joins these results in tick_correct and Correct.unique.
  Both snapshot round trips hold. replay_iff characterizes all valid finite
  histories, even those that switch cartridges between frames. resume proves
  exact replay after saving and restoring, given identical future events.
* Proofs/Wire.lean states byte-level input and output contracts, including
  paused inspection. dispatch_correct links the native core's pure entry
  point to this contract. Proofs/Determinism.lean proves wire_iff and
  art_isolation. A change to pattern bytes alone cannot change CPU results.
* Proofs/Analysis.lean proves a conservative static analyzer sound. The
  certified theorem in Proofs.lean applies it to the actual frame API.
  A positive inspection result guarantees normal completion within that
  many instructions for every state and button byte. Zero means unknown.
  All ROMs still have the unconditional 256-instruction watchdog theorem.

## Results for the shipped programs

| Cartridge       | Proven upper bound including END |
|-----------------|---------------------------------|
| Pearl Patrol    | 141                             |
| Star Courier    | 190                             |
| Bloom Box       | 125                             |
| Tangerine Skies | 71                              |
| Blank cartridge | 1                               |

The browser displays the result of the analyzer in the native executable.
The analyzer scans the slots in reverse order and takes the maximum of
both branch paths. Fixed-count repeats in source are expanded before this
check. A reachable backward edge may produce an unknown result. A successful
24-frame editor preview alone gives no universal guarantee.

## A property of an actual game

Tangerine Skies was generated from a blank slot by asking for an orange
hot-air balloon controlled by the arrow keys. To play it, open the Lean
verified panel and select Play Tangerine Skies.

We separately formalized the first 71 four-byte instructions as Word values
in Proofs/Balloon/Program.lean. Matches requires exactly those bytes. The
integration test in tests/core.test.mjs assembles carts/balloon.wb and
compares its first 284 bytes with the Lean values from tests/cartridge.lean.
It also checks the initial coordinates (56, 36). This binding to the text
file is tested. The Lean theorem applies to any ROM with that byte prefix.

Balloon.control proves the response to an arbitrary input and the resulting
six sprite triples. Each axis considers the negative direction first and
the positive direction second, applying a one-pixel step only when that
direction is held and the edge has not been reached. Balloon.always_inside
proves that, from any state where x + 16 ≤ 128 and y + 24 ≤ 96, every
emitted frame of any finite input sequence has the same six-tile layout
and its full rectangle stays on the screen. The assumption matters for
imported states. The proof permits different artwork or other sprites
covering the balloon. It makes no claim about how attractive the art is.

## Reproduce

From the wonderbit directory with the pinned Lean 4.37.1 toolchain installed,
run the following commands.

    lake build
    lake env lean Audit.lean
    ./check.sh
    node --test tests/*.test.mjs

The build has no third-party Lean dependencies. Audit.lean prints the
axioms of the important results. They use only propext, Classical.choice
and Quot.sound. There are no admitted project proofs or native_decide
shortcuts. The full check asks the Lean kernel, Lean paranoid kernel,
lean4lean, nanoda, con-leche and con-ron to replay the exported theory.
The log is in evidence/lean-check.txt. Nanoda may report skipping the
standard environment's unpermitted sorryAx declaration. The project
theorems do not depend on it, as checked by the axiom audit.

On macOS this script disables Lake's Linux-only build sandbox. This trusts
the local checkout, build configuration and exporter and produces a warning.
Run only on trusted sources. For isolated verification use Linux with
bubblewrap and permitted user namespaces, where the script leaves sandboxing
enabled. No generated game code is executed as Lean or host code.

## Rattle implementation and model

The [frame contract](rattle/checks/README.md#the-frame-theorem) applies to
the production Rattle function `engine::respond`. For any input packet of
17,922 bytes and any initial contents of the reply buffer, the postcondition
`Exact` equates every returned byte with [Wire.respond](rattle/checks/specs/Wire.antt).
The top-level function has no input precondition beyond its types.

| Inclusive offset | What the proof checks |
| --- | --- |
| 0–255 | Registers after execution and the phase and clock updates, or unchanged on inspection |
| 256–511 | Tile memory, including indirect writes |
| 512–12,799 | Each pixel after wrapped map scrolling and the 16 sprite slots |
| 12,800–13,199 | Both oscillators at each sample or silence on inspection |
| 13,200–13,201 | Little-endian instruction count or analyzer result |
| 13,202 | Watchdog status, including a normal halt at the last instruction |

The compiler checks contracts at the intermediate representation and checks
the [backend refinement theorem](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/compiler/backend/refinement/README.md)
for the executable. The [build record](evidence/proved-build.txt) includes
the SHA-256 digests of the executable and verdict. The byte theorem covers
completed frame calls. It does not assert that a stream read completes, that
a write succeeds, or that a browser presents the result.

## Trust boundary

The Lean source defines the verified executable semantics. The default
player runs native Rust. Select WONDERBIT_ENGINE=lean to run the Lean
implementation directly. The browser has no separate CPU or graphics core.
The proof starts at the decoded byte-array boundary and ends at the reply
bytes. It relies on the stated machine definitions and the proof kernels.
Running the binary additionally trusts the Lean compiler, runtime, native
toolchain, OS and hardware.

The Rust and Rattle builds share rattle/src/engine.rt. Neither has a
kernel-checked equivalence proof to Lean. The Rust executable is compiled
separately by rustc. Its code generation is outside the Rattle checks.

The [proved build](rattle/proved/README.md) uses the full Rattle compiler,
including verified standard-library I/O. It checks safety down to an
x86-64 Linux executable under Rattle's machine model. Resource exhaustion
can abort the program. The Linux and CPU models, compiler
front end, compiler driver, AnTT and build tools are trusted. Emulation
and transport lie outside the verdict. See the [run log](evidence/proved-build.txt).

The earlier Rattle build uses stage0 --unproved. The build rechecks the conditional
AnTT backend theorem specialized to the ELF's words. Separate symbolic
checks use Z3 and cvc5 on the emitted intermediate code for all eight
functions. They cover loop progress, array bounds, arithmetic and observable
transitions, under a small separately implemented semantics. That semantics
and the handwritten contracts must be trusted. They do not prove every
premise of Rattle's machine model. See rattle/proof/README.md in the repo
for the exact assumptions, scope and reproduction steps.

WONDERBIT_CHECK=1 sends each request to the selected engine and Lean.
The Node adapter rejects any unequal reply before returning a frame.
This tests agreement on the requests actually received. It adds the adapter
and byte comparison to the trusted path. See rattle/README.md for the
separate deterministic comparison suite and measurements.

The tests cover the unverified adapters separately. These include the
assembler, native stream I/O, Node bridge, HTTP, WebSocket input queues, input sampling, browser
palette and scaling, Web Audio, AI tools, WebRTC and storage. The instruction
bound is a virtual cost bound. It gives no millisecond, native heap or
network latency guarantee. The machine owns exactly two 256-byte mutable
banks between frames. Frame buffers and history are separate host storage.
Game logic needs its own specification for any additional guarantee.

## Stage0 Rattle checks on 2026-12-19

This build covered eight reachable MIR functions, including the Linux
stream adapter. The checks use symbolic inputs at 14 loop heads and
function entries. Z3 and cvc5 accepted 98 path obligations. They cover
arithmetic and index bounds, progress within a request, control flow and
writes for the CPU, cycle analyzer, display, sound, frame and stream.
Z3 additionally checked the closed-form phase relation for sustained notes.
Nine intentional changes to the MIR each produced a counterexample.

AnTT rechecked a theorem specialized to the 12 pieces of the 73,728-byte
executable without cached proofs. The theorem depends on the compiler's
piece equations, which the build separately evaluated and compared. The
launcher checks a manifest before opening a new Rattle process. The
application still lacks a complete correctness proof in Rattle's own logic.

The build inputs and results are listed in evidence/rattle-check.txt.
The stage0 ELF for this run has SHA-256 digest
9daa113a6395b9ca56ab0139dc175ef359260d1f77286e664d7f9eca24022d95.
