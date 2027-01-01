@echo off
rem Run once: starts the ERP automatically at every Windows logon.
cd /d "%~dp0"
schtasks /Create /F /TN "TEMU_ERP" /SC ONLOGON /TR "\"%~dp0START_ERP_V2.bat\""
if errorlevel 1 (echo Failed. Right-click and "Run as administrator".) else (echo Autostart installed.)
pause
