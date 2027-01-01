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
$spec = Get-Content -Raw -LiteralPath "$PSScriptRoot\buildspec.json" | ConvertFrom-Json
$name = $spec.name
$prefix = Join-Path $dir 'plugins'
& $CMake --install $dir --config Release --prefix $prefix
if ($LASTEXITCODE) { throw '建立外掛目錄失敗' }
$folder = Join-Path $prefix $name
$dll = Get-Item -LiteralPath "$folder\$name.dll"
$dll | Select-Object FullName, Length
if ($Lab) { return }

# 只封裝一般版 DLL，避免把舊檔或測試檔一起發布。
$release = New-Item -ItemType Directory -Force -Path "$PSScriptRoot\release"
$zip = Join-Path $release.FullName "$name-$($spec.version)-windows-x64.zip"
$stream = [IO.File]::Create($zip)
try {
    $archive = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create)
    try {
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $dll.FullName, "$name/$name.dll") | Out-Null
    } finally { $archive.Dispose() }
} finally { $stream.Dispose() }
Get-Item -LiteralPath $zip | Select-Object FullName, Length
