#!/bin/sh
set -e
cd "$(dirname "$0")/.."
traces=cpp/engine/build/traces
build=cpp/engine/replay/build

fail() {
  echo "$1" >&2
  exit 1
}

# Builds the replayer for a target with the compiler and flags that follow.
compile() {
  target=$1
  shift
  mkdir -p "$build"
  "$@" -std=c++20 -O2 -fno-exceptions -fno-rtti -ffp-contract=off -Wall -Wextra -Werror \
    -Icpp/engine/include -Icpp/shell/include \
    cpp/engine/src/*.cpp cpp/shell/src/*.cpp cpp/engine/replay/main.cpp \
    -o "$build/$target"
}

# Replays a trace with damage, which has to end with differences. $1 names the damage, $2 marks the lines it needs, $3 is the awk program that makes it.
must_notice() {
  sample=$(grep -l "^[0-9]* $2 " "$traces"/*.trace | head -n 1)
  if [ -z "$sample" ]; then
    echo "No trace can show whether the replay notices $1."
    return
  fi
  LC_ALL=C awk "$3" "$sample" > "$build/damaged.trace"
  code=0
  "$build/host" "$build/damaged.trace" > /dev/null || code=$?
  [ $code -eq 1 ] ||
    fail "The replay does not notice $1, so its result means nothing. Check the comparison in cpp/engine/replay/main.cpp."
}

oldest=$(ls -tr "$traces"/*.trace 2> /dev/null | head -n 1)
[ -n "$oldest" ] ||
  fail "No traces found. The tests record them, run them first: ENGINE_TRACES=1 yarn test"
changed=$(find cpp/engine/include cpp/engine/src cpp/engine/wasm cpp/shell src/engine -type f ! -name '.*' -newer "$oldest" | head -n 1)
[ -z "$changed" ] ||
  echo "Warning: $changed changed after the traces were recorded. To record them again: ENGINE_TRACES=1 yarn test" >&2

case $1 in
  host)
    compile host ${CXX:-clang++}
    "$build/host" "$traces"/*.trace
    # 0.002 is twice what the comparison allows.
    must_notice "a changed number" = '$2 == "=" && !done { $(NF - 2) += 0.002; done = 1 } { print }'
    must_notice "a changed event" ! '$2 == "!" && !done { $4 += 1; done = 1 } { print }'
    must_notice "a removed event" ! '$2 == "!" && !done { done = 1; next } { print }'
    must_notice "a changed frame" "#" '$2 == "#" && !done { $NF += 1; done = 1 } { print }'
    must_notice "a removed frame" "#" '$2 == "#" && !done { done = 1; next } { print }'
    must_notice "a changed position" @ '$2 == "@" && !done { $NF += 1; done = 1 } { print }'
    must_notice "a removed position" @ '$2 == "@" && !done { done = 1; next } { print }'
    ;;
  ios)
    compile ios xcrun --sdk iphonesimulator clang++ -arch arm64 -mios-simulator-version-min=15.1
    # "<id> <name>" of every booted simulator, or only of the one in IOS_SIMULATOR.
    simulators=$(xcrun simctl list devices booted |
      sed -n 's/^ *\(.*\) (\([0-9A-F-]\{36\}\)) (Booted).*/\2 \1/p' |
      awk -v wanted="$IOS_SIMULATOR" 'wanted == "" || wanted == $1 || wanted == substr($0, 38)')
    [ -n "$simulators" ] ||
      fail "No iOS simulator ${IOS_SIMULATOR:+called $IOS_SIMULATOR }is running, boot one first."
    [ "$(echo "$simulators" | wc -l)" -eq 1 ] ||
      fail "Several iOS simulators are running, say which one to use: IOS_SIMULATOR=<name or id> yarn engine:replay ios"
    echo "Replaying on ${simulators#* } (${simulators%% *})"
    xcrun simctl spawn "${simulators%% *}" "$PWD/$build/ios" "$PWD/$traces"/*.trace
    ;;
  android)
    # The compiler of the newest NDK.
    compiler=$(ls "$ANDROID_HOME"/ndk/*/toolchains/llvm/prebuilt/*/bin/aarch64-linux-android24-clang++ 2> /dev/null |
      sort -V | tail -n 1)
    [ -n "$compiler" ] || fail "No Android NDK found in \$ANDROID_HOME/ndk, install one first."
    compile android "$compiler" -static-libstdc++
    [ "$(adb get-state 2> /dev/null)" = device ] ||
      fail "No Android device is ready, start an emulator first (set ANDROID_SERIAL when several run)."
    echo "Replaying on $(adb shell getprop ro.product.model) ($(adb get-serialno))"
    device=/data/local/tmp/imagepreview-replay
    adb shell "rm -rf $device && mkdir $device"
    adb push "$build/android" "$traces"/*.trace "$device" > /dev/null
    adb shell "cd $device && ./android *.trace"
    ;;
  *)
    fail "Usage: yarn engine:replay <host|ios|android>"
    ;;
esac
