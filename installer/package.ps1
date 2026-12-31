# Package the same clean application directory as the portable release.
param([Parameter(Mandatory)][string]$Source)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = '.build\wix314-binaries.zip'
if (!(Test-Path -LiteralPath $archive)) {
    curl.exe --fail --location --retry 3 https://github.com/wixtoolset/wix3/releases/download/wix3141rtm/wix314-binaries.zip -o $archive
    if ($LASTEXITCODE) { throw 'WiX download failed' }
}
if ((Get-FileHash -LiteralPath $archive).Hash -ne '6ac824e1642d6f7277d0ed7ea09411a508f6116ba6fae0aa5f2c7daa2ff43d31') {
    throw 'WiX checksum mismatch'
}
$work = New-Item -ItemType Directory -Path (Join-Path '.build' ('package-'+[guid]::NewGuid().ToString('N')))
$tools = Join-Path $work.FullName 'wix'
[IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path -LiteralPath $archive).Path,$tools)
$version = (Get-Content -LiteralPath 'src\package.json' -Raw | ConvertFrom-Json).version
$xml = [xml](Get-Content -LiteralPath 'installer\Flashbox.wxs' -Raw)
$product = $xml.Wix.Product
$product.SetAttribute('Version',$version)
$product.Icon.SetAttribute('SourceFile',(Join-Path $Source 'Flashbox.ico'))
foreach ($component in $xml.GetElementsByTagName('Component')) {
    $dir = switch ($component.Id) {
        'Application' { $Source }
        'Locales' { Join-Path $Source 'locales' }
        'Resources' { Join-Path $Source 'resources' }
        default { throw 'Unknown component' }
    }
    $n = 0
    foreach ($item in (Get-ChildItem -LiteralPath $dir -File | Sort-Object Name)) {
        $file = $xml.CreateElement('File',$xml.DocumentElement.NamespaceURI)
        $id = if ($item.Name -eq 'Flashbox.exe') {'FlashboxExe'} else {$component.Id + (++$n)}
        $file.SetAttribute('Id',$id)
        $file.SetAttribute('Source',$item.FullName)
        $null = $component.AppendChild($file)
    }
}
$wxs = Join-Path $work.FullName 'Flashbox.wxs'
$obj = Join-Path $work.FullName 'Flashbox.wixobj'
$xml.Save($wxs)
& (Join-Path $tools 'candle.exe') -nologo -arch x64 -out $obj $wxs
if ($LASTEXITCODE) { throw 'Installer compilation failed' }
& (Join-Path $tools 'light.exe') -nologo -spdb -out (Join-Path $work.FullName 'Flashbox-Setup.msi') $obj
if ($LASTEXITCODE) { throw 'Installer linking or validation failed' }
Copy-Item -LiteralPath (Join-Path $work.FullName 'Flashbox-Setup.msi') -Destination 'Flashbox-Setup.msi' -Force

# The EXE embeds the same per-user MSI. Extract it back out before publishing.
$bal = Join-Path $tools 'WixBalExtension.dll'
$bundleObj = Join-Path $work.FullName 'Bundle.wixobj'
& (Join-Path $tools 'candle.exe') -nologo -ext $bal "-dVersion=$version" -out $bundleObj 'installer\Bundle.wxs'
if ($LASTEXITCODE) { throw 'Setup EXE compilation failed' }
& (Join-Path $tools 'light.exe') -nologo -ext $bal -spdb -out 'Flashbox-Setup.exe' $bundleObj
if ($LASTEXITCODE) { throw 'Setup EXE linking failed' }
$extract = Join-Path $work.FullName 'bundle-check'
& (Join-Path $tools 'dark.exe') -nologo -x $extract 'Flashbox-Setup.exe' -o (Join-Path $work.FullName 'extracted.wxs')
if ($LASTEXITCODE) { throw 'Setup EXE extraction failed' }
$inside = @(Get-ChildItem -LiteralPath $extract -Recurse -Filter '*.msi' -File)
if ($inside.Count -ne 1 -or (Get-FileHash -LiteralPath $inside[0].FullName).Hash -ne (Get-FileHash -LiteralPath 'Flashbox-Setup.msi').Hash) {
    throw 'Setup EXE does not contain exactly the verified Flashbox MSI'
}
