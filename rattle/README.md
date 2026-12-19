# WonderBit in Rattle

For the full compiler and its executable safety verdict, use the
[proved build](proved/README.md). The instructions below reproduce the
earlier stage0 experiment and its separate checks.

## Stage0 engine

The [frame engine](src/engine.rt) implements the CPU, watchdog, static
cycle analyzer, graphics, audio and state update. Each request carries the
complete 512-byte machine state. The code allocates no heap memory.
[main.rt](src/main.rt) handles partial reads, writes and EOF on Linux.
The tiny [core](stage0/core/lib.rt) provides language traits and the two
Linux syscall declarations. Cartridges remain data for the WonderBit CPU.

## Play

Run these commands from the wonderbit directory. The checked player needs
both the Lean and Rattle binaries. Build the Rattle binary using the instructions below.

```sh
lake build
WONDERBIT_ENGINE=rattle WONDERBIT_CHECK=1 WONDERBIT_PORT=8789 node server.mjs
```

Open [the checked player](http://127.0.0.1:8789/). The **Rattle + Lean**
badge opens a description of the current engine. Every reply must match
Lean byte for byte before display, including audio and state. Omit
WONDERBIT_CHECK to run Rattle alone. The [formal proof](../VERIFICATION.md)
covers the Lean reference. The Rattle build has its own [conditional
AnTT theorem and symbolic checks](proof/README.md). Live comparisons
provide an additional check of each request.

[run.sh](run.sh) runs the executable directly on Linux x86-64. On macOS,
Docker Desktop must be running with Linux x86-64 support and access to the
project directory. [desktop.mjs](desktop.mjs) starts one read-only Ubuntu
container per server, mounts only the binary and publishes no ports.
A single-use token sent through Docker stdin authenticates the connection
back to a temporary loopback listener via host.docker.internal.
The listener closes after the handshake. The stream stays open for the
session. Docker's attached stdio alone took about 16 ms per exchange here.

## Build with stage0

Use an x86-64 Linux environment with Git, Bash, GNU build tools, rustup,
Python 3.12 and uv.
The build uses [Rattle stage0](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/reference/stage0/README.md).
AnTT runs the reference compiler and bootstrap backend in --unproved mode.
This makes a Linux ELF executable without building the self-hosted optimizing
compiler. The script refuses skipped items and uncompiled functions. It
creates a fresh stage0 work directory on each run while retaining AnTT's
cache. Use a dedicated checkout because the upstream scripts generate files
there.

```sh
git init /tmp/wonderbit-upstream
git -C /tmp/wonderbit-upstream fetch --depth 1 https://github.com/anthropics/rattle.git 3237c1496bb7566637d2bacf51c67d8c984d4e56
git -C /tmp/wonderbit-upstream checkout --detach FETCH_HEAD
rustup toolchain install nightly-2026-08-15 --profile minimal -c clippy,rustfmt
uv run --with-requirements rattle/proof/requirements.txt ./rattle/build-linux.sh /tmp/wonderbit-upstream
```

Copy rattle/out/wonderbit-rattle and rattle/out/proof back to the same
paths on the player host. Preserve the executable bit.

Restart the Rattle player to use the new binary.

## Performance and correctness

```sh
node rattle/compare.mjs
WONDERBIT_ENGINE=rattle WONDERBIT_CHECK=1 python3 tests/browser.py
```

The [comparison](compare.mjs) exercises all five cartridges with every
button byte and inspections, watchdog cases, every possible first opcode,
random data, clipped or overlapping sprites and scrolling. It checks all
13,203 bytes of every reply before timing anything. The browser test uses
Playwright and Chromium as described in the [main README](../README.md).

[Recorded results](../evidence/rattle-benchmark.txt) on an Apple M5, after
warmup, with the two engines timed separately over identical inputs.

| Build | Median round trip | p95 | Frames/s with 16 in flight |
| --- | ---: | ---: | ---: |
| Lean, native ARM64 | 0.4900 ms | 0.5825 ms | 1,870 |
| Rattle stage0, translated Linux x86-64 | 0.5355 ms | 0.7467 ms | 2,311 |

The median and p95 use one native transaction at a time. Interactive play now overlaps network requests while the engine processes each tab in order.
Throughput uses independent precomputed inputs. Measurements include
process I/O, Docker transport and translation where applicable. They exclude
HTTP, the browser, display and speaker. The console targets 60 Hz.

The graphics algorithm also changed. The port fills each background line
in runs ending at tile edges, then overlays 16 sprites back to front. That
visits at most 1,024 sprite pixels. Lean's front-to-back scan can test up
to 196,608 sprite slots per frame. The mixer preserves both 12-bit phases.

## Native default

The default launcher compiles this same engine.rt with rustc. [mac.rs](mac.rs) provides a native
stream adapter. A separate ARM64 rustc build measured 0.0126 ms median on
this Mac. Different compilers, algorithms and targets prevent attributing
that speedup to the Rattle compiler.

```sh
mkdir -p rattle/out
rustc -O -C overflow-checks=yes -D warnings rattle/mac.rs -o rattle/out/wonderbit-rust
node rattle/compare.mjs ./rattle/out/wonderbit-rust
WONDERBIT_ENGINE=rust WONDERBIT_PORT=8790 node server.mjs
```
