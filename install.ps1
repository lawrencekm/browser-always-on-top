# Always On Top: registers the native helper for the current user (no admin needed).
# Double-click install.cmd, or run:
#   powershell -ExecutionPolicy Bypass -File .\install.ps1
#
# https://github.com/lawrencekm/browser-always-on-top
# Copyright (c) 2026 Lawrence Njenga. MIT License.
$ErrorActionPreference = 'Stop'

$root     = $PSScriptRoot
$hostName = 'com.alwaysontop.host'
$launcher = Join-Path $root 'host\AlwaysOnTopHost.bat'   # runs AlwaysOnTopHost.ps1 (no .exe: Smart App Control blocks unsigned ones)
$hostJson = Join-Path $root "host\$hostName.json"

# 1. Check the helper files are there, and clear the "downloaded from the internet" mark
#    Windows puts on files extracted from a ZIP, so the browser can run them.
foreach ($f in 'AlwaysOnTopHost.bat', 'AlwaysOnTopHost.ps1', 'AlwaysOnTopHost.cs') {
    $path = Join-Path $root "host\$f"
    if (-not (Test-Path $path)) { throw "Missing host\$f" }
    Unblock-File -Path $path
}

# 2. Work out the extension ID from the key pinned in extension\manifest.json.
$manifest = Get-Content (Join-Path $root 'extension\manifest.json') -Raw | ConvertFrom-Json
$hash = [Security.Cryptography.SHA256]::Create().ComputeHash([Convert]::FromBase64String($manifest.key))
$extensionId = -join ($hash[0..15] | ForEach-Object { [char](97 + ($_ -shr 4)); [char](97 + ($_ -band 15)) })

# 3. Write the native messaging manifest (UTF-8 without BOM; browsers reject a BOM).
$json = [ordered]@{
    name            = $hostName
    description     = 'Always On Top helper'
    path            = $launcher
    type            = 'stdio'
    allowed_origins = @("chrome-extension://$extensionId/")
} | ConvertTo-Json
[IO.File]::WriteAllText($hostJson, $json, (New-Object Text.UTF8Encoding $false))
Write-Host "Wrote   $hostJson"

# 4. Register it with each Chromium browser (harmless if a browser isn't installed).
$browsers = [ordered]@{
    'Chrome'   = 'HKCU\Software\Google\Chrome\NativeMessagingHosts'
    'Edge'     = 'HKCU\Software\Microsoft\Edge\NativeMessagingHosts'
    'Brave'    = 'HKCU\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts'
    'Chromium' = 'HKCU\Software\Chromium\NativeMessagingHosts'
}
foreach ($b in $browsers.GetEnumerator()) {
    reg.exe add "$($b.Value)\$hostName" /ve /t REG_SZ /d $hostJson /f | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Registering for $($b.Key) failed." }
    Write-Host "Registered for $($b.Key)"
}

Write-Host ''
Write-Host 'The helper is installed.' -ForegroundColor Green
Write-Host ''
Write-Host 'Now add the extension to your browser:'
Write-Host '  1. Open chrome://extensions (edge://extensions or brave://extensions in those browsers).'
Write-Host '  2. Turn on Developer mode.'
Write-Host '  3. Click "Load unpacked" and choose this folder:'
Write-Host "     $(Join-Path $root 'extension')" -ForegroundColor Cyan
Write-Host ''
Write-Host 'Keep this folder where it is: the browser uses it every time.'
