@echo off
rem Double-click this file to set up the Always On Top helper.
title Always On Top
if not exist "%~dp0install.ps1" (
  echo Please extract the ZIP first: right-click it and choose "Extract All".
  echo Then run install from the extracted folder.
) else (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
)
echo.
pause
