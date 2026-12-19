#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
binary=out/proved/wonderbit
inputs=(proved/{BUILD.bazel,main.rt,stream.rt,build.sh,proofs/Lib.antt} src/engine.rt "$binary")
if [[ $(uname -s) == Linux ]]; then
  sha256sum "${inputs[@]}" | cmp - out/proved/SHA256SUMS >&2
else
  shasum -a 256 "${inputs[@]}" | cmp - out/proved/SHA256SUMS >&2
fi
[[ ${1:-} == --verify ]] && exit 0
if [[ $(uname -sm) == 'Linux x86_64' ]]; then
  exec "$binary"
fi
exec node "$PWD/desktop.mjs" "$PWD/$binary"
