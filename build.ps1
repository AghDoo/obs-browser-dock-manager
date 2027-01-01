param(
    [Parameter(Mandatory)][string]$ObsSdk,
    [Parameter(Mandatory)][string]$QtRoot,
    [Parameter(Mandatory)][string]$SimdeInclude,
    [string]$CMake = "cmake",
    [string]$PanelInclude = "$PSScriptRoot\.deps",
    [string]$BuildRoot = "$PSScriptRoot\build",
    [switch]$Lab
)
$ErrorActionPreference = 'Stop'
$header = Join-Path $PanelInclude 'browser-panel.hpp'
if (!(Test-Path -LiteralPath $header)) {
    New-Item -ItemType Directory -Force $PanelInclude | Out-Null
    Invoke-WebRequest 'https://raw.githubusercontent.com/obsproject/obs-browser/08a0ada1d77b7003735823ff07cf1be1fb427ac1/panel/browser-panel.hpp' -OutFile $header
}
$mode = if ($Lab) { 'ON' } else { 'OFF' }
$dir = Join-Path $BuildRoot "lab-$mode"
& $CMake -S $PSScriptRoot -B $dir -G 'Visual Studio 17 2022' -A x64 "-DOBS_SDK=$ObsSdk" "-DSIMDE_INCLUDE=$SimdeInclude" "-DCMAKE_PREFIX_PATH=$QtRoot" "-DPANEL_INCLUDE=$PanelInclude" "-DDOCK_LAB=$mode"
if ($LASTEXITCODE) { throw 'CMake 設定失敗' }
& $CMake --build $dir --config Release
if ($LASTEXITCODE) { throw '編譯失敗' }
Get-Item "$dir\Release\dock-manager.dll" | Select-Object FullName, Length
