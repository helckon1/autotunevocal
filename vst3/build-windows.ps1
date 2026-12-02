# Сборка TuneForge.vst3 под Windows (для FL Studio)
#   .\build-windows.ps1 -SdkPath C:\sdk\vst3sdk
param([string]$SdkPath = $env:VST3_SDK_PATH)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not $SdkPath) { $SdkPath = Join-Path $PSScriptRoot "vst3sdk" }
if (-not (Test-Path (Join-Path $SdkPath "CMakeLists.txt"))) {
    Write-Error @"
VST3 SDK не найден по пути: $SdkPath
Клонируйте его и укажите путь:
    git clone --recursive https://github.com/steinbergmedia/vst3sdk
    .\build-windows.ps1 -SdkPath C:\путь\к\vst3sdk
"@
}

if (-not (Get-Command cmake -ErrorAction SilentlyContinue)) {
    Write-Error "CMake не найден. Установите: winget install Kitware.CMake"
}

Write-Host "VST3 SDK: $SdkPath" -ForegroundColor Cyan
cmake -B build -G "Visual Studio 17 2022" -A x64 -DVST3_SDK_PATH="$SdkPath"
if ($LASTEXITCODE -ne 0) { throw "cmake configure failed" }

cmake --build build --config Release --parallel
if ($LASTEXITCODE -ne 0) { throw "cmake build failed" }

$plugin = Get-ChildItem -Path "build\VST3" -Recurse -Filter "*.vst3" | Select-Object -First 1
if ($plugin) {
    Write-Host ""
    Write-Host "ГОТОВО: $($plugin.FullName)" -ForegroundColor Green
    Write-Host "Скопируйте папку .vst3 в C:\Program Files\Common Files\VST3\"
    Write-Host "Затем во FL Studio: Options -> File -> Manage plugins -> Refresh"
}
