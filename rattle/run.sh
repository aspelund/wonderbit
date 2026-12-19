#!/bin/bash
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
binary="$here/out/wonderbit-rattle"
# Prevent accidental reuse of an old proof report after a binary or source edit.
cd "$here"
if [ "$(uname -s)" = Linux ]; then
  sha256sum -c out/proof/SHA256SUMS >/dev/null
else
  shasum -a 256 --quiet -c out/proof/SHA256SUMS >&2
fi
if [ "$(uname -sm)" = "Linux x86_64" ]; then
  exec "$binary"
fi
exec node "$here/desktop.mjs" "$binary"
