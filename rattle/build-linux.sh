#!/bin/bash
# Run from a Linux checkout with the pinned AnTT Rust toolchain installed.
# This uses Rattle's reference compiler, not the self-hosted optimizer.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
upstream=$(cd "${1:?pass the root of the anthropics/rattle checkout}" && pwd)
mkdir -p "$here/out"
python3 -c "import z3, cvc5"
if [ "$(git -C "$upstream" rev-parse HEAD)" != 3237c1496bb7566637d2bacf51c67d8c984d4e56 ]; then
  echo 'Expected anthropics/rattle revision 3237c14' >&2
  exit 1
fi
cd "$upstream/antt"
cargo build --locked --release -p antt --jobs "${CARGO_BUILD_JOBS:-2}" \
  --config profile.release.lto=false --config profile.release.codegen-units=16
export ANTT="${CARGO_TARGET_DIR:-$upstream/antt/target}/release/antt"
export ANTT_CACHE_DIR="${ANTT_CACHE_DIR:-$upstream/rattle/build/wonderbit-antt}"
export JOBS="${JOBS:-2}" JOB_MEMORY="${JOB_MEMORY:-2}"
export WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cd "$upstream/rattle"
reference/stage0/stage0.sh --unproved "$here/stage0/crates" "$WORK/wonderbit"
# Publish only after all checks pass. Preserve the previous build on failure.
"$here/proof/check.sh" 2>&1 | tee "$WORK/check.log"
mkdir -p "$here/out/proof"
cp "$WORK"/src/{Mir[0-9]*,Whole,WonderBit}.antt "$WORK/check.log" "$here/out/proof/"
cd "$here"
install -m 755 "$WORK/wonderbit" out/wonderbit-next
mv out/wonderbit-next out/wonderbit-rattle
sha256sum out/wonderbit-rattle src/*.rt stage0/core/lib.rt stage0/crates   proof/*.py proof/*.sh proof/requirements.txt build-linux.sh out/proof/*.antt | tee out/proof/SHA256SUMS
