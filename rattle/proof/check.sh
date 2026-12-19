#!/bin/bash
# Called only on a fresh output directory from stage0.
set -euo pipefail
proof=$(cd "$(dirname "$0")" && pwd)
cd "${WORK:?stage0 work directory required}"
test ! -s skipped
test ! -s uncompiled
test ! -s stubs
test "$(cat Main)" = 12
python3 "$proof/link.py" . wonderbit
# Re-elaborate the backend theorem and its specialization without cached proofs.
"$ANTT" check --no-cache --step-limit 400000000000 --memory-limit 4GiB src/WonderBit.antt
# Check the concrete premises with the official normalizer. Compare its
# rendering of each piece with the words used in the theorem and ELF.
for part in Count Piece{0..11}; do
  "$ANTT" nf --whole --step-limit 400000000000 --memory-limit 4GiB \
    "src/Step$part.antt" value > "$part.repeat" 2> "$part.repeat.log" ||
    { cat "$part.repeat.log" >&2; exit 1; }
  cmp "$part" "$part.repeat"
done
test "$(cat Count)" = 12
echo "AnTT normalized 12 pieces. All bytes match the ELF."
python3 "$proof/verify.py" src
