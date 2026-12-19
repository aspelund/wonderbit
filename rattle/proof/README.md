# What a checked WonderBit Rattle build establishes

WonderBit has a [Lean reference proof](../../VERIFICATION.md). Rattle has
separate, conditional checks on the compiler output. They currently do
**not** constitute a kernel-checked proof of equivalence between the
Rattle executable and Lean.

See the [build log, counterexamples and exact manifest](../../evidence/rattle-check.txt). A startup digest check detects accidental changes to those files. It assumes a trusted local manifest.

## From the ELF back to the program

The build uses [stage0](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/reference/stage0)
at a pinned revision. Stage0 requires `--unproved`. It cannot discharge
application contracts. [check.sh](check.sh) adds the following checks after
compilation in a fresh work directory.

1. Reject skipped items, stubs, uncompiled functions and an unexpected entry point.
2. [link.py](link.py) decodes the normalized pieces as little-endian 64-bit
   words and checks all 73,728 bytes against the generated file, including its
   length. It emits an AnTT module containing the actual word lists and a
   theorem specialized to them. The theorem reduces the backend's universal
   `AreComputed` premise to the piece count and one equation per piece.
3. AnTT checks this module and its dependencies with `--no-cache`. The
   resulting theorem says `IsCompiledFrom` **if** those equations hold.
   The script separately re-evaluates the count and all 12 pieces with
   `antt nf --whole` and compares the results. Those evaluations and the
   comparison scripts are trusted. They are outside the kernel proof.
4. [verify.py](verify.py) checks symbolic transitions of the emitted MIR.
   The build publishes the executable only after all steps pass. The
   generated `out/proof/SHA256SUMS` records the inputs and outputs used.

The [upstream backend theorem](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/bootstrap/BACKEND.md)
is conditional on the MIR meeting its prerequisites, including freedom from
faults. No inference from compilation alone establishes application safety.

## How the transition checks work

[mir.py](mir.py) reads stage0's normalized AnTT definitions. It checks the
entry point and dispatch layout, translates blocks and exits into edges, and
cuts the graph at loop heads. The model uses the slots and function numbers of
this build. A change to compiler output can require a review of the mapping.

[symbolic.py](symbolic.py) evaluates from each entry and arbitrary loop state
satisfying the invariant. The data are bit vectors, symbolic arrays and
distinct storage locations. For every path to another head or return we ask
whether any bounds, strict arithmetic, event trace, result, invariant or
progress requirement can fail. Every loop edge makes strict progress in a
finite unsigned order, except the successful stream reset to the next packet.
The script checks feasibility separately. Contradictory starting invariants,
unsupported operations and solver uncertainty fail the build.

Z3 checks the queries. [dual.py](dual.py) sends the original SMT assertions
for each refutation to cvc5 with proof checking enabled, including branches
discarded as unreachable. Z3 also checks a stronger closed-form relation
for phase and latch over all 400 samples. The main 98 path counts in this
build exclude this additional pass.

| Function | Loops | Paths | Observable conditions in [contracts.py](contracts.py) |
| --- | ---: | ---: | --- |
| Arithmetic | 0 | 12 | Widened arithmetic agrees with byte operations for arbitrary byte operands, including masked shifts and wraparound |
| CPU | 1 | 29 | Controller latch, all byte opcodes, branch and indirect addressing, memory writes, 256-step watchdog and halt accounting |
| Analyzer | 1 | 14 | Descending recurrence, unknown sentinel, bounded table entries and returned cost |
| Background | 3 | 8 | Map wrap, tile and texel addresses, screen coverage in forward order, palette mask |
| Sprites | 3 | 13 | Slot order, clipping, transparent ink and destination addresses |
| Sound | 1 | 6 | Pulse samples, two 12-bit phase recurrences, exact latch and frame counter |
| Frame | 2 | 6 | State import, advancing and paused modes, status bytes, silence and call order |
| Stream | 3 | 10 | Read and write offsets and sizes, partial transfers, EOF and error returns |

Nine [negative controls](../../tests/proof_mutations.py) mutate temporary copies
of the MIR. Each must produce a counterexample. A parse error is insufficient.

## What remains trusted

* The contract transcription from the hardware design, the Python MIR
  reader, cut-point translation, symbolic semantics and both solvers. These
  obligations describe individual transitions with call summaries. No
  separate kernel theorem composes them into Lean's complete transaction.
* Byte arrays, disjoint live allocations, valid pointer provenance and the
  supported typed MIR subset. The model checks indexes and arithmetic. It
  does not formalize Rattle's full memory model, borrowing, type formation,
  allocation failure, stack availability or OS faults.
* Linux returns from each syscall with a result no larger than the requested
  count and supplies the indicated bytes. The stream check reasons about the
  transfer protocol. It does not model Linux's internal buffers or guarantee
  that an external peer will respond.
* The Rattle reference front end, AnTT and its native extensions, build tools,
  and the correspondence between the upstream x86/Linux model and this Mac's
  translated Docker runtime. Browser, sound output and input devices remain
  outside the proofs. Rust uses a different compiler and I/O wrapper.

## Reproduce

Follow the [build instructions](../README.md) to regenerate everything.
For a local rerun from an existing build, start in the wonderbit directory.

```sh
(cd rattle && shasum -a 256 -c out/proof/SHA256SUMS)
uv run --with-requirements rattle/proof/requirements.txt python rattle/proof/verify.py rattle/out/proof
uv run --with-requirements rattle/proof/requirements.txt python tests/proof_mutations.py
node rattle/compare.mjs
```

The last command requires the built Lean reference. It exercises the real
executables and compares every reply byte. The Rattle player can also run
this comparison live with `WONDERBIT_CHECK=1`.
