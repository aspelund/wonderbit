"""Negative controls applied only to temporary copies of the generated MIR."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from shutil import copyfile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'rattle/proof'))
from mir import load
from verify import verify

# A failure must be a satisfiable counterexample, not a syntax error.
edits = [
    (12, 17922, 17921, 'short packet'),
    (15, 256, 255, 'subtraction off by one'),
    (16, 17920, 17922, 'out of bounds controller'),
    (16, 256, 255, 'early watchdog'),
    (17, 256, 255, 'missing analyzer slot'),
    (18, 240, 241, 'wrong scroll axis'),
    (19, 192, 195, 'missing sprite'),
    (20, 2048, 2047, 'one phase too short'),
    (21, 17408, 17407, 'misaligned RAM'),
]


def run(source):
    with TemporaryDirectory() as folder:
        folder = Path(folder)
        for file in ('Whole.antt','Mir0.antt','Mir10.antt','Mir21.antt'):
            copyfile(source/file,folder/file)
        for n,before,after,defect in edits:
            name = 'Mir21.antt' if n==21 else 'Mir10.antt'
            text = (source/name).read_text()
            start = text.index(f'of_code {n} record')
            token = f'M.constant M.usize {before})'
            index = text.index(token, start)
            assert index < text.index('} ∷',text.index('; body = ',start))
            replacement = f'M.constant M.usize {after})'
            (folder/name).write_text(text[:index]+replacement+text[index+len(token):])
            try:
                verify(n,load(folder)[n])
            except AssertionError as error:
                if not str(error).startswith(f'{n}: '):
                    raise
                print(f'Rejected {defect}   {str(error).split("],")[0]}]')
            else:
                raise RuntimeError(f'Undetected change in function {n}: {defect}')
            finally:
                (folder/name).write_text(text)


if __name__ == '__main__':
    if not __debug__:
        sys.exit('Python assertions must be enabled')
    run(Path(sys.argv[1]) if len(sys.argv)>1 else root/'rattle/out/proof')
