# TuneForge — сборка VST3-плагина
#
#   cmake -B build -DVST3_SDK_PATH=/путь/к/vst3sdk
#   cmake --build build --config Release
#
# Путь к SDK можно задать и переменной окружения VST3_SDK_PATH.
cmake_minimum_required(VERSION 3.25.0)

project(tuneforge
    VERSION 1.0.0
    DESCRIPTION "TuneForge — Auto-Tune vocal plugin (VST3)"
)

# ── где лежит VST3 SDK ──────────────────────────────────────────────
set(VST3_SDK_PATH "$ENV{VST3_SDK_PATH}" CACHE PATH "Путь к VST3 SDK (github.com/steinbergmedia/vst3sdk)")
if(NOT VST3_SDK_PATH)
    foreach(cand "${CMAKE_CURRENT_SOURCE_DIR}/../vst3sdk" "$ENV{HOME}/vst3sdk" "$ENV{HOME}/sdk/vst3sdk")
        if(EXISTS "${cand}/CMakeLists.txt")
            set(VST3_SDK_PATH "${cand}")
            break()
        endif()
    endforeach()
endif()
if(NOT EXISTS "${VST3_SDK_PATH}/CMakeLists.txt")
    message(FATAL_ERROR
        "Не найден VST3 SDK. Клонируйте его и укажите путь:\n"
        "  git clone --recursive https://github.com/steinbergmedia/vst3sdk\n"
        "  cmake -B build -DVST3_SDK_PATH=/путь/к/vst3sdk")
endif()
message(STATUS "VST3 SDK: ${VST3_SDK_PATH}")

# ── отключаем всё лишнее в SDK ──────────────────────────────────────
set(SMTG_ENABLE_VST3_PLUGIN_EXAMPLES OFF CACHE BOOL "" FORCE)
set(SMTG_ENABLE_VST3_HOSTING_EXAMPLES OFF CACHE BOOL "" FORCE)
set(SMTG_ENABLE_VSTGUI_SUPPORT OFF CACHE BOOL "" FORCE)
set(SMTG_ENABLE_WAYLAND_SUPPORT OFF CACHE BOOL "" FORCE)

add_subdirectory("${VST3_SDK_PATH}" vst3sdk)

# Эти переменные задаёт CMake самого SDK; plugin/ — соседняя подпапка, поэтому
# задаём их явно, иначе не добавится точка входа (linuxmain/dllmain) и хост
# не найдёт ModuleEntry.
set(SDK_ROOT "${VST3_SDK_PATH}")
set(public_sdk_SOURCE_DIR "${VST3_SDK_PATH}/public.sdk")
set(pluginterfaces_SOURCE_DIR "${VST3_SDK_PATH}/pluginterfaces")
set(vst3sdk_SOURCE_DIR "${VST3_SDK_PATH}")

add_subdirectory(plugin)
