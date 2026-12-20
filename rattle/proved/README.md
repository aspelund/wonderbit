# WonderBit with Rattle's full compiler

[BUILD.bazel](BUILD.bazel) declares a `rattle_binary` with `proved = True`.
The crate is confined by default. Only `main` and the packet loop opt into I/O.
The loop uses Rattle's standard library for reads and writes. The CPU,
cycle analyzer, graphics, mixer and state update come directly from
[engine.rt](../src/engine.rt). No foreign functions or assumptions about a
separate Rust implementation are supplied to this target.

## Reproduce the build

Use a dedicated Linux checkout, Node.js 22+, Git, Bash, GCC, curl, tar, zstd and Bazel
9.3.1 or Bazelisk. Upstream targets x86-64 Linux with AVX2 and recommends
16 GiB for proving programs. The first run also checks the standard
library. This build uses a [community bootstrap](https://github.com/CS21B043/rattle-bench/releases/tag/rattle-3237c1496).
We pin its compiler by hash. Bootstrapping the compiler from source is a
separate step described in the [upstream instructions](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/README.md).
The compiler executable itself is trusted.

Run from the WonderBit directory.

```bash
set -e
upstream=$(mktemp -d)
git -C "$upstream" init
git -C "$upstream" fetch --depth 1 https://github.com/anthropics/rattle.git 3237c1496bb7566637d2bacf51c67d8c984d4e56
git -C "$upstream" checkout --detach FETCH_HEAD
mkdir -p "$upstream/rattle/build"
(
  cd "$upstream/rattle/build"
  curl -fL https://github.com/CS21B043/rattle-bench/releases/download/rattle-3237c1496/rattle-3237c1496-x86_64-linux.tar.zst -o compiler.tar.zst
  echo '05c736b843a8db2713e532f3c047bb35ba4d3f7d05e24341dc5c36dc4b74af8d  compiler.tar.zst' | sha256sum -c -
  tar --zstd -xf compiler.tar.zst --strip-components=1 rattle-3237c1496-x86_64-linux/rattle
)
./rattle/proved/build.sh "$upstream"
python3 tests/proved_stream.py
python3 tests/proved_mutations.py "$upstream"
```

The build stages a temporary package and runs Bazel on both the player and
the [native test harness](../checks/README.md). Both targets use
`proved = True`. The build runs all twelve Rattle tests even when cached
proofs are available. It requires the published binary to match `wonderbit.verdict` byte for byte. The upstream option
[`checked=off`](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/bazel/checked.bzl)
disables importing prechecked results from a release. Local Bazel caches
are reusable. Keep the checkout and rerun the build script after edits.

## Play

On macOS, copy the complete `rattle/out/proved/` directory back to the
same relative path and start Docker Desktop with x86-64 support. On
x86-64 Linux the launcher runs the executable directly. The manifest
detects accidental drift between the executable and source at launch.
It is local build metadata and anyone who controls the files can replace it.

```bash
lake build
node rattle/compare.mjs ./rattle/proved/run.sh
WONDERBIT_ENGINE=proved WONDERBIT_CHECK=1 WONDERBIT_PORT=8791 node server.mjs
```

The [player](http://127.0.0.1:8791/) checks every reply against Lean.
Omit `WONDERBIT_CHECK` to run the Rattle verdict alone. The Rust player
on port 8788 and the stage0 build on port 8789 use different executables.

## What the proof says

Rattle checks that the program has no undefined behavior under its
[trusted base and machine model](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/THREAT_MODEL.md).
The [frame theorem](../checks/README.md#the-frame-theorem) covers every
byte of the array returned by the production engine. It takes an arbitrary
17,922-byte packet and an arbitrary 13,203-byte output buffer. This includes
both playback and inspection. The reference is [Wire.respond](../checks/specs/Wire.antt).

Rattle checks the contracts on its intermediate representation. Its
[backend theorem](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/compiler/backend/refinement/README.md)
relates runs of the verified x86-64 Linux executable to runs of that representation.
The build compares the executable and verdict byte for byte.
The trusted components include the compiler front end, AnTT, the compiler
driver and build system, and the Linux and processor models. Rosetta,
Docker, the browser, Node, Web Audio and the actual hardware are outside
this proof.

AnTT also checks a postcondition on [stream::run](stream.rt). When this
function returns, the result must be 0, 2 or 3. Those are the adapter's
codes for clean EOF, read failure or truncation, and write failure.
The proof restricts the set of normal return values. It does not show
which event led to the return, or restrict every possible process exit.
Changing the write error branch to return 4 in a test copy caused the
theorem step to reject that path. See the [run log](../../evidence/proved-build.txt).

All seven functions in the frame engine are checked with
[`#[total]`](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/GUIDE.md).
They terminate without panics when resources and scheduling are available.
The verdict allows resource aborts. The I/O loop has a separate contract and may block.
The [proof inventory](../checks/README.md) distinguishes executable contracts
from theorems about the model. Full equivalence to the [Lean reference](../../VERIFICATION.md)
remains unproved. The stage0 proofs and measurements apply only to that separate build.
