#!/usr/bin/env bash
# Build public/ym2608.wasm (+ .b64, the committed/served form) from the
# vendored ymfm sources (BSD-3-Clause).
# Requires wasi-sdk (https://github.com/WebAssembly/wasi-sdk); set WASI_SDK
# to its root, or put its bin/ on PATH. The resulting module imports only
# a few wasi_snapshot_preview1 stubs, which the AudioWorklet provides.
set -euo pipefail
cd "$(dirname "$0")/.."
CLANGXX="${WASI_SDK:+$WASI_SDK/bin/}clang++"
"$CLANGXX" --target=wasm32-wasi -O2 -std=c++17 -fno-exceptions -fno-rtti \
  -mexec-model=reactor \
  -Wl,--export=ym_init -Wl,--export=ym_write \
  -Wl,--export=ym_buffer -Wl,--export=ym_render \
  -Wl,--export-memory -Wl,--initial-memory=1048576 \
  -o public/ym2608.wasm \
  native/ym2608_wasm.cpp \
  native/ymfm/ymfm_opn.cpp native/ymfm/ymfm_ssg.cpp native/ymfm/ymfm_adpcm.cpp
base64 -w 76 public/ym2608.wasm > public/ym2608.wasm.b64
ls -lh public/ym2608.wasm public/ym2608.wasm.b64
