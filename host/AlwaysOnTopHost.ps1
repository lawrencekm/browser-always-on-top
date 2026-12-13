# Native messaging helper for the "Always On Top" extension, started by AlwaysOnTopHost.bat.
# The window logic is in AlwaysOnTopHost.cs, compiled in memory here: Smart App Control
# blocks unsigned .exe files, but allows this because powershell.exe is Microsoft-signed.
# Nothing else may be written to stdout: it carries the reply to the browser.
#
# https://github.com/lawrencekm/browser-always-on-top
# Copyright (c) 2026 Lawrence Njenga. MIT License.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

try {
    Add-Type -Path (Join-Path $PSScriptRoot 'AlwaysOnTopHost.cs') -ReferencedAssemblies 'System.Web.Extensions'
} catch {
    # Reply with the error so the extension can show it, instead of just exiting.
    $text = '{"ok":false,"error":"Helper failed to start: ' + ($_.Exception.Message -replace '[\\"]', "'" -replace '\s+', ' ') + '"}'
    $body = [Text.Encoding]::UTF8.GetBytes($text)
    $out = [Console]::OpenStandardOutput()
    $out.Write([BitConverter]::GetBytes($body.Length), 0, 4)
    $out.Write($body, 0, $body.Length)
    $out.Flush()
    exit 1
}

exit [AlwaysOnTopHost]::Main()
