#!/usr/bin/env bash
# Сборка TuneForge.vst3 под Linux
set -euo pipefail
cd "$(dirname "$0")"

SDK="${VST3_SDK_PATH:-}"
if [ -z "$SDK" ]; then
  for c in "$PWD/vst3sdk" "$HOME/vst3sdk"; do
    [ -f "$c/CMakeLists.txt" ] && SDK="$c" && break
  done
fi
if [ -z "${SDK:-}" ] || [ ! -f "$SDK/CMakeLists.txt" ]; then
  echo "VST3 SDK не найден. Клонируйте:"
  echo "  git clone --recursive https://github.com/steinbergmedia/vst3sdk"
  echo "и запустите:  VST3_SDK_PATH=/путь/к/vst3sdk ./build-linux.sh"
  exit 1
fi

echo "VST3 SDK: $SDK"
cmake -B build -DCMAKE_BUILD_TYPE=Release -DVST3_SDK_PATH="$SDK"
cmake --build build -j"$(nproc)"

echo
echo "ГОТОВО: build/VST3/Release/tuneforge.vst3"
echo "Для FL Studio на Linux:  cp -r build/VST3/Release/tuneforge.vst3 ~/.vst3/"
