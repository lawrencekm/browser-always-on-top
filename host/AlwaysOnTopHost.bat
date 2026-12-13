@echo off
rem Always On Top: https://github.com/lawrencekm/browser-always-on-top
rem Copyright (c) 2026 Lawrence Njenga. MIT License.
rem Entry point the browser starts for each request (see the native messaging manifest).
rem -InputFormat None: PowerShell must leave stdin alone; the script reads the browser's message from it raw.
powershell.exe -NoProfile -NonInteractive -InputFormat None -ExecutionPolicy Bypass -File "%~dp0AlwaysOnTopHost.ps1"
