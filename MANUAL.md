WONDERBIT  /  WB–01                                  PROGRAMMER'S MANUAL
=========================================================================

Play
----

Choose a cartridge. Arrows or WASD move. Z is B, X is A, Enter is Start,
and Shift is Select. A standard gamepad, mouse and touch work too. Click
a transport button or press Space to pause. Use the speaker to enable sound.

The 3s button rewinds up to 180 frames and pauses. Repeat to go back up
to ten seconds. Replay inputs regenerates the discarded frames and checks
all state bytes on the way back. Play or Step starts a new branch instead.
Step runs one frame. Restart restores cartridge initial
data. Changing source clears the rewind buffer. Undo edit restores the last
version and its pre-edit state. The browser remembers applied work per
slot. Use Save state to keep a portable JSON snapshot with the complete
source and all 512 state bytes. Load file opens snapshots paused or boots
a plain .wb assembly file. Download .wb exports the editor text.

Click the engine badge and Play Tangerine Skies for the separate balloon
control proof. Use the original code and launch state for this demo.

Open Machine to inspect RAM, map and cycle count. Addresses and contents
are displayed in hexadecimal. The frame number is a host counter. The
clock at F6 is a wrapping byte the program can write.

Open Source to edit while the game runs. Test & apply runs 24 isolated
frames. On success, the new ROM replaces the active one at a frame boundary.
Game progress continues. Only bytes with changed initializers are reset.
Choose Restart for a new memory layout. Failed builds and test timeouts
leave the running cartridge intact. Original restores the built-in version.

Start voice connects to OpenAI using the server’s OPENAI_API_KEY. It sends mic
audio and the game canvas. When needed, the programmer can inspect active
source, RAM, map and preview frames, change code, undo and press gamepad
buttons. End voice disconnects. Live usage is billed. Play and edit without
voice to keep everything local.

Try a blank cartridge
----------------------

Replace the editor contents with this example. Choose Restart and apply.
It moves a diamond to the right while you hold Right. The counter wraps.

.name Firefly
.help Hold Right to move
.ram 192 50 42 1
mov 0 247
andi 0 2
jeq 0 0 done
addi 192 1
done:
end
.tile 1 ...8.... ..878... .87778.. 8777778. .87778.. ..878... ...8.... ........

A frame
-------

At 60 frames per second the core writes buttons to RAM[247], starts at
instruction 0, and executes through END or 256 instruction fetches. END
counts. Exhaustion commits the current memory and sets a diagnostic bit.
Every frame starts again at PC 0. No cartridge has access to files, a
host clock, network, OS calls, new memory or arbitrary host code.

After the CPU stops, the sound unit emits 400 unsigned samples. Hardware
advances the two oscillator phases, increments RAM[246] and renders from
the resulting state. Every pixel is an index in a fixed 16-color palette.
The two independent 256-byte banks persist between frames.

RAM (decimal)       Use
0–191               General-purpose cells, including registers and score
192–239             16 sprite triples in order x, y, tile
240–241             Background scroll x, y
242–243             Pulse 1 pitch and volume
244–245             Pulse 2 pitch and volume
246                 Clock, incremented after each CPU run
247                 Buttons sampled at the beginning of each CPU run
248–249             Pulse 1 and 2 phases
250–255             General-purpose cells

Buttons combine by OR. Left 1, Right 2, Up 4, Down 8, A 16, B 32,
Start 64, Select 128. Use ANDI to test a mask. Store the previous byte to
detect edges. Bloom Box contains an example.

The second bank is a 16 by 16 tile map. The address of a cell is 16*y+x.
Every cell is one tile ID. The 128 by 96 viewport wraps the 128 by 128
background at (screen + scroll) modulo 128. Sprites use absolute top-left
coordinates and clip at the edges. Higher slots cover lower slots. Pattern
0 disables a sprite. On sprites, color index 0 shows what is underneath.
Background patterns, including pattern 0, use all 16 colors opaquely.

Index  0      1      2      3      4      5      6      7
RGB    10152e 282155 384483 2065a0 129abb 46dcd6 adf9d6 fff3d4
Index  8      9      A      B      C      D      E      F
RGB    ffda69 ff944d f14d6b 9c3763 885597 793e37 c9763e 75d068

Sound is mono at 24,000 Hz. A pulse adds pitch to a 12-bit phase once
per sample. Frequency is 24000*pitch/4096 Hz. Volume uses the low six
bits. Each channel contributes +volume for the first half-period and
-volume for the second half. Silence is 128. Set volumes to 0 to mute.
Pitch 0 holds the waveform at its current phase. Frame-boundary phase
is exactly representable in a byte because 400 is divisible by 16.

Assembler
---------

One instruction, directive or label per line. Semicolon starts a comment.
Names ignore case. Separate operands with spaces or commas. Unsigned bytes
use decimal or 0x hex. Arithmetic wraps modulo 256. To subtract a constant
k, add 256-k as a literal. For example, addi 3 255 decrements cell 3.
No expressions. A label like jump_here: occupies its own line. Forward
references in instructions are allowed. A label holds an instruction
number. Empty program slots contain END. Source limit is 65,536 characters.

.name text             Display name, 32 characters maximum
.help text             Player hint, 240 characters maximum
.let name byte         Define a constant for later use
.ram start b0 b1 ...   Initial bytes, from address start
.map y 000102...       Row 0–15, exactly 16 two-digit hex tile IDs
.tile id row ...       Eight rows of eight hex digits. Dot means zero.
.repeat n              Expand a block of instructions 1–256 times
.done                  End block. Use @name for labels local to each copy.

No nested blocks or data directives inside .repeat. Expansion consumes
one slot per emitted instruction. Programs have 256 slots. Tile data and
initializers consume no instruction slots.

Instruction set
---------------

Each slot occupies four bytes (opcode, a, b, c). Unused operands are zero
in assembler output. d, r, s and p mean RAM addresses, n an immediate byte
and L a target slot. All reads see the pre-instruction state. The PC
advances by one with byte wrapping unless control flow says otherwise.

 0  end             Finish the frame. Opcodes 27–255 do this too.
 1  set d n         d = n
 2  mov d r         d = r
 3  add d r         d += r
 4  addi d n        d += n
 5  sub d r         d -= r
 6  andi d n        d AND n
 7  ori d n         d OR n
 8  xor d r         d XOR r
 9  shl d n         Shift d left by n modulo 8
10  shr d n         Shift d right logically by n modulo 8
11  ld d p          d = RAM[value of p]
12  st p r          RAM[value of p] = value of r
13  peek d p        d = map[value of p]
14  poke p r        map[value of p] = value of r
15  jmp L           Jump
16  beq r s L       Jump if r equals s
17  bne r s L       Jump if r differs from s
18  blt r s L       Jump if r is smaller than s
19  jeq r n L       Jump if r equals n
20  jne r n L       Jump if r differs from n
21  jlt r n L       Jump if r is smaller than n
22  mul d r         d *= r
23  and d r         d AND r
24  or d r          d OR r
25  xori d n        d XOR n
26  muli d n        d *= n

The static analyzer follows both sides of branches, working backwards
through instruction slots. Its positive bound guarantees normal completion
for every possible state and input. Backward edges can prevent a proof even
for a loop that terminates. Use .repeat for small fixed counts. The hardware
watchdog covers every program regardless of the analyzer result.
