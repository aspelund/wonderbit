# WonderBit

A programmable 8-bit fantasy console with a 128×96 display, two pulse channels and a built-in assembler. Play the cartridges, edit them while they run, or start with a blank ROM. Native Rust runs the default player. A Lean 4 reference implementation provides the formal specification and proofs.

![WonderBit running Pearl Patrol with the Lean reference engine](evidence/Handheld.png)

[Open WonderBit](http://127.0.0.1:8788/) · [Watch 14 seconds of gameplay](evidence/WonderBit.mp4) · [Programming manual](MANUAL.md) · [Verification guide](VERIFICATION.md) · [Proof check log](evidence/lean-check.txt)

## Formal verification and tests

**Every reply byte is checked by proof.** For any 17,922-byte request, the proved Rattle frame engine returns exactly the 13,203 bytes specified by the AnTT model, under [Rattle’s machine and resource assumptions](rattle/proved/README.md#what-the-proof-says). This includes arbitrary ROMs, both modes, watchdog timeouts and every possible initial state. [Read the byte equality theorem](rattle/checks/README.md#the-frame-theorem).

**Can a cartridge freeze the console with an infinite loop?** In the Lean reference, even a program that jumps to itself hits the [watchdog](Proofs/CPU.lean) after 256 instructions. For the original *Tangerine Skies*, Lean proves a tighter [71-instruction bound](VERIFICATION.md#results-for-the-shipped-programs) and shows that [the balloon stays on screen](Proofs/Balloon.lean) for every sequence of button presses from launch.

| Check | What it establishes |
| --- | --- |
| [Lean 4 proofs](Proofs/Console.lean) | For every cartridge, machine state and controller input, the reference computes the unique specified result, including every pixel and all 400 audio samples. Saving and restoring preserves replay with the same future inputs. [Six proof checkers accepted the proofs.](evidence/lean-check.txt) |
| [Rattle proved build](rattle/proved/README.md) | Rattle checks memory safety down to the x86-64 Linux binary. With resources and scheduling available, all seven frame functions terminate without panics. The [frame contract](rattle/checks/specs/Refinement.antt) covers state, pixels, audio, cycles and watchdog status. |
| [Rattle model proofs](rattle/checks/specs) | AnTT proves CPU and replay determinism, the analyzer bound, snapshot round trips, sprite priority, phase continuity and wire properties. It also checks all five cartridge bounds and [balloon steering and layout](rattle/checks/specs/Balloon.antt) for arbitrary button sequences. |
| [Native Rattle tests](rattle/checks/src/tests.rt) | Twelve tests exercise the engine and all five cartridges. Separate [negative controls](tests/proved_mutations.py) require specific proof failures for deliberate defects. |
| [Byte-for-byte comparison](rattle/compare.mjs) | The proved Rattle executable matched Lean on [1,842 requests and 24,319,926 reply bytes](evidence/proved-build.txt), including audio, graphics, state and watchdog status. |

The default Rust engine and the Rattle build have no formal proof of equivalence to Lean. Set `WONDERBIT_CHECK=1` to check every frame against Lean during play. [Reproduce the checks](#reproduce-the-checks) or read the [verification guide](VERIFICATION.md).

## Start

Install Node.js 22 or newer and Rust with `rustc` on your PATH. From the repository root, run

```sh
npm ci
npm start
```

The launcher builds the optimized native Rust binary on first use and after edits to the engine or stream adapter. It requires no Docker or Lean for normal play.

Open http://127.0.0.1:8788 in Chrome. Set WONDERBIT_PORT to choose another port. Local play, save, import and editing work without an OpenAI session. Keep the tab visible for real-time play.

For comparisons and proof work, install Lean through elan, then run `lake build` in this directory. The pinned toolchain is Lean 4.37.1. Use `WONDERBIT_ENGINE=lean node server.mjs` to run the reference alone or `WONDERBIT_CHECK=1 node server.mjs` to compare Rust with Lean on every frame.

### Choose an engine

| `WONDERBIT_ENGINE` | What runs | Build |
| --- | --- | --- |
| `rust` | Native Rust, the default | Automatic on startup |
| `lean` | The formally verified reference implementation | `lake build` |
| `proved` | Rattle's x86-64 Linux executable with a frame correctness proof | [Proved build](rattle/proved/README.md) |
| `rattle` | The earlier stage0 experiment with separate symbolic checks | [Stage0 build](rattle/README.md) |

Rattle and Lean each have a correctness proof against their own model. [Read the proof scope](VERIFICATION.md) or inspect the [Rattle verification run](evidence/proved-build.txt). Add `WONDERBIT_CHECK=1` to compare each reply against Lean, including pixels, audio, state and watchdog status. After building both engines, try

```sh
WONDERBIT_ENGINE=proved WONDERBIT_CHECK=1 WONDERBIT_PORT=8791 node server.mjs
```

Open [the paired player](http://127.0.0.1:8791/). Browser saves are local to each port. Use **Save state** and **Load file** to move games between players.

## Try it

* **Pearl Patrol** lets you swim for pearls. Use arrows, X to dash and Z to return home. The jellyfish costs a pearl.
* **Star Courier** is a delivery run through moving meteors. Collect stars and avoid losing your score.
* **Bloom Box** is a two-channel step sequencer. Enable the speaker, move with arrows, toggle notes with X and cycle tempo with Z.
* **Engine badge → Play Tangerine Skies** loads a fourth program made during the voice test. Fly its balloon to the edge of the screen. A [game-specific proof](Proofs/Balloon.lean) checks the controls and bounds for the original code.
* **Blank cart** opens the assembler. Paste the Firefly example from the manual or start voice and describe a game. **Test & apply** tries a separate copy for 24 frames, then patches the latest live state. **Undo edit** restores the pre-edit machine. Up to 32 such checkpoints stay in memory until a cartridge switch or reload.
* **Machine** displays both memory banks, current cycles and an instruction bound when the analyzer finds one. **3s** rewinds. **Replay inputs** runs the original controls through the native machine again and compares every regenerated state byte to the recorded one. **Play** or **Step** instead starts a new branch.

The browser stores the last applied cartridge and a checkpoint per slot locally when switching, editing or leaving the page. Unapplied source is a draft. Use **Download .wb** to keep the draft, **Save state** to download the running version with its RAM and **Load file** for either format. Imported games share one recent-file slot. Save your changes before importing another file.

## How it works

The virtual CPU has 256 four-byte instruction slots. It runs up to 256 instructions per frame. Every requested frame is a self-contained transaction. This lets the editor, voice previews and multiple browser tabs share one stateless process. The graphics unit supports 256 editable 8×8 patterns, 16 sprite slots and a scrolling map. Both pulse generators advance exactly 400 samples per frame.

1. The browser assembles source into immutable ROM and a 512-byte initial state.
2. For playback the browser opens a same-origin WebSocket to `/stream`. The first message carries 17,408 ROM bytes, 512 state bytes, buttons and mode. Each subsequent input costs one byte. The server keeps an independent packet per tab and copies the native result state into the next request. The browser can queue up to 12 inputs while waiting for replies. Inspection, single steps, previews and fallback playback use individual `POST /frame` transactions.
3. The server validates origin and size and feeds the packet to the selected engine, which defaults to native Rust. Its binary reply contains 512 bytes of state, 12,288 palette indices, 400 PCM bytes, a little-endian 16-bit cycle count and one watchdog byte. In inspection mode, the cycle field contains the static analyzer result.
4. The browser presents the ordered replies at 60 Hz with nearest-neighbor sampling and mono Web Audio. Only presented results advance the saved checkpoint. Pausing, switching, editing or rewinding invalidates queued replies. A new stream of inputs begins with the displayed state. Hover over the FPS counter to see the connection type and round-trip time. Playback still incurs input latency on a forwarded connection.

## Optional voice programming

Start the server with `OPENAI_API_KEY` set in its environment, then choose **Start voice** in Chrome. The server uses the key to negotiate a WebRTC session and returns only the session answer to the browser. The key stays on the server. Your account needs access to both configured models. Without a key you can still play, program, rewind and save locally.

GPT-Live 1.2 receives mic audio and the game canvas at up to 12 fps. GPT-6.3 Astra with low reasoning effort can inspect source and memory, preview edits, publish, undo and steer. The model never gets a host-code execution tool. Use **End voice** to disconnect. OpenAI usage is billed separately. Keep sensitive content out of cartridges used with voice.

## Reproduce the checks

From this directory, run the following. On macOS, check.sh assumes a trusted local project because Linux build sandboxing is unavailable. See the [verification guide](VERIFICATION.md) for precise guarantees and trusted components.

```sh
./check.sh
npm test
python3 tests/browser.py
```

The core tests default to Rust with per-frame Lean comparisons. To run the Rattle proofs and native tests, follow the [compiler setup](rattle/proved/README.md), then run the following from the repository root.

```sh
./rattle/proved/build.sh "$upstream"
python3 tests/proved_stream.py
python3 tests/proved_mutations.py "$upstream"
```

The first command checks the proofs and runs the twelve Rattle tests with no Lean or Rust dependency. The Python checks run on the Linux build host. With the verified executable and the usual host dependencies installed, exercise the same console through the Node and browser adapters.

```sh
npm run test:rattle
WONDERBIT_ENGINE=proved WONDERBIT_CHECK=1 python3 tests/browser.py
```

The separate [stage0 checks](rattle/proof/README.md) use the compiler output and two solvers.

With the Rust and Rattle players running, `python3 tests/latency.py 8788 8789` adds 30 ms of delay in each direction and checks the frame counter, pause and step. The browser tests require Playwright and Chromium. Set CHROME to an installed Chrome executable to use that instead. The offline browser suite starts its own server and never contacts OpenAI. The latency test uses the servers you start. To run the separate **billed** live check on macOS, start the usual WonderBit server and run `python3 tests/voice.py` with Playwright and Chrome installed. It uses synthetic speech in a fresh browser context. A successful test's source and screen captures are in [carts/balloon.wb](carts/balloon.wb), [before](evidence/balloon-before.png) and [after steering](evidence/balloon-after.png). Later AI outputs can differ. The gameplay proof covers the saved example's instruction prefix.

To rebuild the clip with FFmpeg on PATH, run `node tools/showreel.mjs`. Its deterministic controller inputs exercise the four real cartridges. The captured PCM and indexed pixels come directly from the native console. Encoding and RGB conversion are outside the formal proof.
