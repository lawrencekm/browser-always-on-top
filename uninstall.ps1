# Always On Top: removes the native helper registration.
# Double-click uninstall.cmd, or run:
#   powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
# Remove the extension itself from the browser's extensions page.
#
# https://github.com/lawrencekm/browser-always-on-top
# Copyright (c) 2026 Lawrence Njenga. MIT License.
$hostName = 'com.alwaysontop.host'

foreach ($key in 'HKCU\Software\Google\Chrome\NativeMessagingHosts',
                 'HKCU\Software\Microsoft\Edge\NativeMessagingHosts',
                 'HKCU\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts',
                 'HKCU\Software\Chromium\NativeMessagingHosts') {
    reg.exe delete "$key\$hostName" /f 2>$null | Out-Null
}

Remove-Item (Join-Path $PSScriptRoot "host\$hostName.json") -ErrorAction SilentlyContinue
Write-Host 'The helper is removed.' -ForegroundColor Green
Write-Host 'You can now remove the extension from your browser and delete this folder.'
