#!/bin/sh
set -e
cd "$(dirname "$0")/.."
clang++ -std=c++20 -fno-exceptions -fno-rtti -Wall -Wextra -Wpedantic -Werror \
  -Icpp/engine/include -fsyntax-only cpp/engine/src/*.cpp
