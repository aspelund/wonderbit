"""Check that bad engine code fails the intended proof before tests run."""
from pathlib import Path
from shutil import copytree
from subprocess import run, PIPE, STDOUT
from tempfile import TemporaryDirectory
import re
import sys


root = Path(__file__).resolve().parents[1]
engine = 'rattle/src/engine.rt'
# The expected diagnostic identifies the failed proof, not a syntax or setup error.
cases = [
    # These edits keep accesses in bounds and colors within the palette.
    ('wrong cycle byte', engine, '(cycles & 255)', '(cycles & 127)', 'engine-respond-returns'),
    ('wrong immediate', engine, 'f[a] = q[i + 2]', 'f[a] = q[i + 1]', 'engine-execute-loop-used-preserved'),
    ('wrong background color', engine, 'q[src] & 15', 'q[src] & 7', 'engine-background-loop-x-2-preserved'),
    ('wrong sprite color', engine, 'q[src + i] & 15', 'q[src + i] & 7', 'engine-sprites-loop-i-preserved'),
    ('waveform edge', engine, 'p < 2048', 'p < 2047', 'engine-mix-loop-i-preserved'),
    ('palette overflow', engine, 'q[src] & 15', 'q[src] & 31', 'engine-background-loop-x-2-preserved'),
    ('wrong bank', engine, 'q[17408 + i]', 'q[17407 + i]', 'engine-respond-loop-i-preserved'),
    ('wrong branch target', engine, '{ q[i + 3] as usize }', '{ q[i + 2] as usize }', 'engine-limit-loop-pc-preserved'),
    ('write status', 'rattle/proved/stream.rt', 'Err(_) => return 3', 'Err(_) => return 4', 'goal returns-in-Err'),
]


def failed_goal(log, sandbox, expected):
    if expected.startswith('goal '):
        return expected in log
    lines = (sandbox / 'rattle/checks/proofs/Lib.antt').read_text().splitlines()
    for location in re.finditer(r'--> wonderbit/checks/proofs/Lib\.antt:(\d+):', log):
        for line in reversed(lines[:int(location[1])]):
            if line.startswith('pub '):
                if line.startswith(f'pub {expected} '):
                    return 'found no proof' in log or 'finds no proof' in log
                break
    return False


def check(upstream):
    with TemporaryDirectory() as temp:
        sandbox = Path(temp)
        for folder in ('web', 'carts', 'rattle/checks', 'rattle/proved', 'rattle/src'):
            copytree(root / folder, sandbox / folder)
        for label, path, before, after, expected in cases:
            source = sandbox / path
            original = source.read_text()
            if original.count(before) != 1:
                raise RuntimeError(f'Update stale mutation for {label}')
            source.write_text(original.replace(before, after))
            build = run([sandbox / 'rattle/proved/build.sh', upstream],
                        stdout=PIPE, stderr=STDOUT, text=True)
            source.write_text(original)
            if build.returncode == 0 or not failed_goal(build.stdout, sandbox, expected):
                raise RuntimeError(f'Unexpected result for {label}\n{build.stdout}')
            print(f'Rejected {label} at {expected}', flush=True)


if __name__ == '__main__':
    check(Path(sys.argv[1]).resolve())
