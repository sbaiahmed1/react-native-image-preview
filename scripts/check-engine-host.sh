#!/bin/sh
set -e
cd "$(dirname "$0")/.."
for file in cpp/engine/src/*.cpp cpp/shell/src/*.cpp cpp/engine/wasm/Bindings.cpp; do
  clang++ -std=c++20 -fno-exceptions -fno-rtti -ffp-contract=off -Wall -Wextra -Wpedantic -Werror \
    -Icpp/engine/include -Icpp/shell/include -c "$file" -o /dev/null
done
