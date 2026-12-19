"""Exercise the actual Linux verdict's descriptor I/O, including EOF and errors."""
import subprocess
import sys
from pathlib import Path


binary = Path(__file__).resolve().parents[1] / "rattle/out/proved/wonderbit"
if len(sys.argv) > 1:
    binary = Path(sys.argv[1]).resolve()

tick = bytes(17920) + bytes([17, 0])
inspect = bytes(17921) + bytes([1])
reply = bytearray(13203)
reply[12800:13200] = bytes([128]) * 400
reply[13200] = 1
paused = bytes(reply)
reply[246:248] = bytes([1, 17])


def check(data, code, output):
    p = subprocess.run([binary], input=data, capture_output=True, timeout=15)
    assert p.returncode == code, (p.returncode, p.stderr)
    assert p.stdout == output, len(p.stdout)


check(b"", 0, b"")
check(tick[:-1], 2, b"")
check(tick + inspect + tick[:1], 2, reply + paused)
check(inspect + tick, 0, paused + reply)

with open("/dev/full", "wb") as full:
    result = subprocess.run([binary], input=tick, stdout=full, timeout=15)
    assert result.returncode == 3, result.returncode
print("Stream checks passed for clean EOF, short requests, consecutive frames and write failure.")
