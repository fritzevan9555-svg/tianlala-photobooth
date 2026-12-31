param([switch]$Zip, [switch]$Installer)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$version = '45.8.2'
$sha256 = '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3'
$archive = '.build\electron.zip'
New-Item -ItemType Directory -Force .build | Out-Null
if (!(Test-Path -LiteralPath $archive)) {
    curl.exe --fail --location --retry 3 "https://github.com/electron/electron/releases/download/v$version/electron-v$version-win32-x64.zip" -o $archive
    if ($LASTEXITCODE) { throw 'Download failed' }
}
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $sha256) { throw 'Electron checksum mismatch' }
if (!(Test-Path -LiteralPath 'node_modules\@electron\asar\bin\asar.mjs')) {
    npm.cmd ci --ignore-scripts --no-fund --no-audit
    if ($LASTEXITCODE) { throw 'Build tools failed to install' }
}
if (!(Test-Path -LiteralPath 'Flashbox\Flashbox.exe') -or ((Get-Content 'Flashbox\version') -ne $version)) {
    Expand-Archive -LiteralPath $archive -DestinationPath 'Flashbox' -Force
    Move-Item -LiteralPath 'Flashbox\electron.exe' -Destination 'Flashbox\Flashbox.exe' -Force
    Remove-Item -LiteralPath 'Flashbox\resources\default_app.asar'
}
node node_modules\@electron\asar\bin\asar.mjs pack src Flashbox\resources\app.asar
if ($LASTEXITCODE) { throw 'Packaging failed' }
Copy-Item -LiteralPath 'START HERE.txt' -Destination 'Flashbox\START HERE.txt' -Force
Copy-Item -LiteralPath 'src\assets\Flashbox.ico' -Destination 'Flashbox\Flashbox.ico' -Force
if ($Zip -or $Installer) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    # Start with the pinned runtime, never an operator's working directory.
    $stageDir = Join-Path $PSScriptRoot ('.build\dist-' + [guid]::NewGuid().ToString('N'))
    $clean = Join-Path $stageDir 'Flashbox'
    $stage = Join-Path $stageDir 'Flashbox-Windows.zip'
    [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path -LiteralPath $archive).Path,$clean)
    Rename-Item -LiteralPath (Join-Path $clean 'electron.exe') -NewName 'Flashbox.exe'
    Remove-Item -LiteralPath (Join-Path $clean 'resources\default_app.asar')
    foreach ($name in @('resources\app.asar','START HERE.txt','Flashbox.ico')) {
        Copy-Item -LiteralPath (Join-Path 'Flashbox' $name) -Destination (Join-Path $clean $name)
    }
    [IO.Compression.ZipFile]::CreateFromDirectory($clean,$stage,[IO.Compression.CompressionLevel]::Optimal,$true)
    Copy-Item -LiteralPath $stage -Destination 'Flashbox-Windows.zip' -Force
    $hash = (Get-FileHash -LiteralPath 'Flashbox-Windows.zip' -Algorithm SHA256).Hash
    "$hash  Flashbox-Windows.zip" | Set-Content -LiteralPath .build\SHA256.txt -Encoding ASCII
    if ($Installer) {
        & .\installer\package.ps1 -Source $clean
        $setupHash = (Get-FileHash -LiteralPath 'Flashbox-Setup.msi' -Algorithm SHA256).Hash
        "$setupHash  Flashbox-Setup.msi" | Add-Content -LiteralPath .build\SHA256.txt -Encoding ASCII
        $exeHash = (Get-FileHash -LiteralPath 'Flashbox-Setup.exe' -Algorithm SHA256).Hash
        "$exeHash  Flashbox-Setup.exe" | Add-Content -LiteralPath .build\SHA256.txt -Encoding ASCII
    }
}
Get-Item -LiteralPath 'Flashbox\Flashbox.exe' | Select-Object FullName, Length
