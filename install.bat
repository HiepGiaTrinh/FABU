@echo off
rem Bam dup de cai. Ban portable: keo thu muc foobar2000 tha len file nay.
if not exist "%~dp0install.ps1" (
  echo Hay giai nen ca file zip ra truoc, roi chay lai install.bat.
  echo Please extract the whole zip first, then run install.bat again.
  pause
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" -Target "%~1"
