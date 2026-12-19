"""Generate an AnTT theorem for the bytes of this ELF and its normalized pieces."""
from pathlib import Path
import re
import struct
import sys


def generate(work, binary):
    count = int((work/'Count').read_text())
    payload = binary.read_bytes()
    parts = []
    pos = 0
    for i in range(count):
        term = (work/f'Piece{i}').read_text().strip()
        assert re.fullmatch(r'some (\[\]|\((?:[0-9]+ ∷ )+\[\]\))',term)
        words = [int(x) for x in re.findall('[0-9]+',term)]
        chunk = struct.pack(f'<{len(words)}Q',*words)
        if payload[pos:pos+len(chunk)] != chunk:
            raise ValueError(f'ELF differs at piece {i}')
        pos += len(chunk)
        parts.append(term.removeprefix('some '))
    if pos != len(payload):
        raise ValueError('ELF length mismatch')
    source = """from Build.Compiled use compiled
from Build.Layout use value as hints
from Build.Statics use value as statics
from Build.Whole use value as source
from Prim.Native.Nat use suc, zero, ℕ, ◌<◌
from Rattle.link.specs.Loading use file_of
from Rattle.linux.specs.Executable use IsCompiledFrom
from RattleMini.Linker use piece_count
from RattleMini.Program use piece, program_of, usual_config
from RattleMiniProof.Link.Claim use file_from
from native.List use get_or, length
from std.List use List, [], ◌∷◌
from std.Option use some
from std.Path use ◌≡◌
"""
    for i,words in enumerate(parts):
        source += f'\nabbrev pub bytes{i} : List ℕ\nbytes{i} = {words}\n'
    source += '\nabbrev pub image : List (List ℕ)\nimage = '
    source += ''.join(f'bytes{i} ∷ ' for i in range(count))+'[]\n'
    source += f'\npub wonderbit : {count} ≡ piece_count hints\n'
    for i in range(count):
        source += f'    → piece source statics hints {i} ≡ some bytes{i}\n'
    source += '''    → IsCompiledFrom usual_config (program_of source statics) source.main (file_of (file_from image))
wonderbit size ''' + ' '.join(f'p{i}' for i in range(count)) + ''' =
    compiled image (record { count = size; each = each })
  where
    each : (i : ℕ) → i < length image
        → piece source statics hints i ≡ some (get_or image i [])
'''
    def succ(n,term):
        return '(suc '*n+term+')'*n
    for i in range(count):
        source += f'    each {succ(i,"zero")} _ = p{i}\n'
    source += f'    each {succ(count,"k")} impossible = absurd (omega only impossible)\n'
    return source


if __name__ == '__main__':
    root = Path(sys.argv[1])
    target = root/'src'/'WonderBit.antt'
    target.write_text(generate(root, Path(sys.argv[2])))
    lib = root/'src'/'Lib.antt'
    if 'pub mod WonderBit' not in lib.read_text().splitlines():
        with lib.open('a') as out:
            out.write('pub mod WonderBit\n')
