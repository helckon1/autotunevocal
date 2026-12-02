#!/usr/bin/env bash
# Собирает и прогоняет офлайн-проверку плагина (Linux, без хоста).
set -euo pipefail
cd "$(dirname "$0")/.."

# Ищем VST3 SDK: переменная окружения → корень репозитория (так клонирует CI) → ~/vst3sdk
SDK="${VST3_SDK_PATH:-}"
if [ -z "$SDK" ] || [ ! -f "$SDK/CMakeLists.txt" ]; then
  for c in "$(cd .. && pwd)/vst3sdk" "$HOME/vst3sdk" "$PWD/vst3sdk"; do
    if [ -f "$c/CMakeLists.txt" ]; then SDK="$c"; break; fi
  done
fi
if [ -z "${SDK:-}" ] || [ ! -f "$SDK/CMakeLists.txt" ]; then
  echo "VST3 SDK не найден. Задайте VST3_SDK_PATH или клонируйте:" >&2
  echo "  git clone --recursive https://github.com/steinbergmedia/vst3sdk.git ../vst3sdk" >&2
  exit 1
fi
echo "VST3 SDK: $SDK"

LIB="build/lib/Release"
BIN="build/test"
PLUGIN="build/VST3/Release/tuneforge.vst3/Contents/x86_64-linux/tuneforge.so"

mkdir -p "$BIN"
g++ -std=c++17 -O2 -Wall \
    -I"$SDK" \
    -Iplugin/source \
    test/verify.cpp \
    "$SDK/public.sdk/source/common/memorystream.cpp" \
    -L"$LIB" -lsdk -lsdk_common -lpluginterfaces -lbase \
    -ldl -lpthread \
    -o "$BIN/verify"

"$BIN/verify" "$PLUGIN"
