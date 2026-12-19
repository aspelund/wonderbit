#!/bin/sh
set -eu
cd "$(dirname "$0")"
lake build
lake env lean Audit.lean
# Use only on this trusted local checkout. On Linux leave Lake's bwrap
# isolation enabled. macOS has no Linux namespaces.
if [ "$(uname)" = Darwin ]; then
  exec lake check --paranoid --inadvisably-no-sandbox
fi
exec lake check --paranoid
