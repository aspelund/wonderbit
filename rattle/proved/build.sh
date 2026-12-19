#!/usr/bin/env bash
# Build in a dedicated checkout so subsequent runs reuse Bazel's library proofs.
set -euo pipefail
upstream=$(cd "${1:?pass the root of a clean anthropics/rattle checkout}" && pwd)
cd "$(dirname "$0")/.."
revision=3237c1496bb7566637d2bacf51c67d8c984d4e56
compiler=f33002fbf311d44a0c1d4df229dbcbed5bdb06e401a992fb12f615fdc35747e0
workspace="$upstream/rattle"
head=$(git -C "$upstream" rev-parse HEAD)
changes=$(git -C "$upstream" status --porcelain)
if [[ $head != "$revision" || -n $changes || -e "$workspace/user.bazelrc" ]]; then
  echo "Use a clean Rattle checkout at $revision without user.bazelrc." >&2
  exit 1
fi
echo "$compiler  $workspace/build/rattle" | sha256sum -c -

mkdir -p out
tmp=$(mktemp -d out/proving.XXXXXXXX)
package="$workspace/wonderbit"
mkdir "$package" || { rmdir "$tmp"; exit 1; }
trap 'rm -rf -- "$tmp" "$package"' EXIT
mkdir "$package/src"
source proved/inputs.sh
sha256sum "${inputs[@]}" > "$tmp/SHA256SUMS"
# Test-only inputs are checked at build time. The player runs without the cartridges.
sha256sum checks/{fixtures.mjs,src/tests.rt} ../web/assembler.mjs ../carts/*.wb > "$tmp/test-inputs"
cp proved/BUILD.bazel "$package/"
mkdir "$package/proofs"
cp proved/proofs/Lib.antt "$package/proofs/"
cp proved/{main,stream}.rt "$package/src/"
./checks/stage.sh "$package/checks"
(
  cd "$workspace"
  # checked=off disables importing pre-checked library results. Rattle runs
  # the checks locally. A single Bazel job still uses multiple AnTT threads.
  run_bazel() {
    local cmd=$1
    shift
    bazel --nosystem_rc --nohome_rc --host_jvm_args=-Xmx768m "$cmd" \
      --jobs=1 --define checked=off --nokeep_going --color=no --curses=no \
      --show_progress_rate_limit=15 "$@"
  }
  run_bazel build //wonderbit:wonderbit
  run_bazel test //wonderbit/checks:console_test --test_output=all --nocache_test_results
  cd bazel-bin/wonderbit
  cmp wonderbit.verdict wonderbit
)
sha256sum --quiet -c "$tmp/SHA256SUMS" "$tmp/test-inputs"
node checks/annotate.mjs | cmp - "$package/checks/src/engine.rt"
install -m 755 "$workspace/bazel-bin/wonderbit/wonderbit.verdict" "$tmp/wonderbit"
digest=$(sha256sum "$tmp/wonderbit")
echo "${digest%% *}  out/proved/wonderbit" >> "$tmp/SHA256SUMS"
mkdir -p out/proved
mv "$tmp/wonderbit" out/proved/
mv "$tmp/SHA256SUMS" out/proved/
sha256sum -c out/proved/SHA256SUMS
