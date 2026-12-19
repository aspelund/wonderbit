# Sourced by the builder and launcher from rattle/. Keep glob ordering
# identical on Linux and macOS. Fixtures are erased from the player.
export LC_ALL=C
inputs=(
  proved/{BUILD.bazel,main.rt,stream.rt,build.sh,inputs.sh,proofs/Lib.antt}
  checks/{BUILD.bazel,stage.sh,annotate.mjs,src/lib.rt}
  checks/proofs/*.antt checks/specs/*.antt src/engine.rt
)
