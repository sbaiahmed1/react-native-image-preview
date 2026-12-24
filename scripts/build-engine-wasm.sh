#!/bin/sh
set -e
cd "$(dirname "$0")/.."
if ! command -v em++ > /dev/null; then
  echo "em++ not found. The tests build the engine with Emscripten, install it first (macOS: brew install emscripten)." >&2
  exit 1
fi
mkdir -p cpp/engine/build/wasm
em++ -std=c++20 -O3 -fno-exceptions -fno-rtti -ffp-contract=off -Wall -Wextra -Werror \
  -Icpp/engine/include -Icpp/shell/include \
  cpp/engine/src/*.cpp cpp/shell/src/*.cpp cpp/engine/wasm/Bindings.cpp \
  --no-entry -sSTANDALONE_WASM=1 -sFILESYSTEM=0 \
  -sINITIAL_MEMORY=4MB -sALLOW_MEMORY_GROWTH=0 \
  -sEXPORTED_FUNCTIONS=@cpp/engine/wasm/exports.txt \
  -o cpp/engine/build/wasm/engine.wasm
