#!/usr/bin/env bash
# Populate a new Bazel package. Do not edit the engine in place.
set -euo pipefail
out=${1:?pass a new output directory}
mkdir "$out"
out=$(cd "$out" && pwd)
cd "$(dirname "$0")"
cp BUILD.bazel "$out/"
cp -R src proofs specs "$out/"
node annotate.mjs > "$out/src/engine.rt"
node fixtures.mjs "$out/specs/Bounds.antt" > "$out/src/carts.rt"
echo "pub mod Bounds" >> "$out/specs/Lib.antt"
