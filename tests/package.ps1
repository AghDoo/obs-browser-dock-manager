param([string]$BuildRoot = "$PSScriptRoot\..\build")
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$spec = Get-Content -Raw -LiteralPath "$root\buildspec.json" | ConvertFrom-Json
$name = 'obs-browser-dock-manager'
if ($spec.name -cne $name) { throw '外掛名稱不符' }
$zip = "$root\release\$name-$($spec.version)-windows-x64.zip"
$archive = [IO.Compression.ZipFile]::OpenRead($zip)
try {
    if ($archive.Entries.Count -ne 1 -or $archive.Entries[0].FullName -cne "$name/$name.dll") {
        throw 'ZIP 內應只有同名目錄下的一般版 DLL'
    }
    $stream = $archive.Entries[0].Open()
    try {
        $hash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash
    } finally { $stream.Dispose() }
    foreach ($path in "Release/$name.dll", "plugins/$name/$name.dll") {
        if ((Get-FileHash -LiteralPath "$BuildRoot/lab-OFF/$path").Hash -ne $hash) {
            throw "封裝內容與一般版不符 $path"
        }
    }
    Write-Output "通過 ZIP 路徑、CMake 安裝目錄與一般版 DLL 雜湊比對 $hash"
} finally { $archive.Dispose() }
