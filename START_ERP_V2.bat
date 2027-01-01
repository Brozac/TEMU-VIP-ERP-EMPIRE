@echo off
rem Production runner: builds once, starts the server, restarts it if it crashes.
title TEMU VIP ERP - AUTONOMOUS CORE
cd /d "%~dp0"
if not exist logs mkdir logs
timeout /t 15 /nobreak >nul

netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul
if %errorlevel%==0 exit /b 0

call npm run db:init
if errorlevel 1 goto failed
call npm run build
if errorlevel 1 goto failed

:serve
echo [%date% %time%] server start >> logs\supervisor.log
call npm start
echo [%date% %time%] server stopped, restarting in 30s >> logs\supervisor.log
timeout /t 30 /nobreak >nul
goto serve

:failed
echo [%date% %time%] startup failed (database or build) >> logs\supervisor.log
timeout /t 60 /nobreak >nul
exit /b 1
