@echo off
rem Double-click this file to remove the Always On Top helper.
title Always On Top
if not exist "%~dp0uninstall.ps1" (
  echo Please extract the ZIP first: right-click it and choose "Extract All".
  echo Then run uninstall from the extracted folder.
) else (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall.ps1"
)
echo.
pause
