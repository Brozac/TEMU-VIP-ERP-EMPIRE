@echo off
chcp 65001 >nul
title 🌙 TEMU VIP EMPIRE — NIGHT HARVEST v2.0 (Hybrid Mode)
color 0B

:: تثبيت المسار لتفادي أخطاء الـ Paths
cd /d "%~dp0"

echo ═══════════════════════════════════════════════════════════════
echo   🌙 TEMU VIP EMPIRE — NIGHT HARVEST v2.0
echo   Profit Sync: API Mode ^| CSV Mode ^| Hybrid Mode
echo ═══════════════════════════════════════════════════════════════
echo.

:: Check Node.js
node --version >nul 2>&1
if errorlevel 1 (
    echo ❌ Node.js is not installed or not in PATH!
    pause
    exit /b 1
)

:: Check .env
if not exist ".env" (
    echo ❌ .env file not found! Please configure your environment.
    pause
    exit /b 1
)

:: Detect API availability
set API_MODE=0
node -e "require('dotenv').config(); process.exit(process.env.TEMU_APP_KEY ? 0 : 1)" >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    set API_MODE=1
    echo ✅ Temu API credentials detected. API mode is AVAILABLE.
) else (
    echo ⚠️  Temu API credentials NOT found. Will use CSV fallback mode.
)
echo.

:ASK_MODE
echo Select Sync Mode:
if %API_MODE%==1 (
    echo [1] 🌐 API MODE    — Fetch directly from Temu Open Platform (Recommended)
)
echo [2] 📁 CSV MODE    — Read from temu_raw_export_%%STORE%%.csv (Manual)
if %API_MODE%==1 (
    echo [3] 🔀 HYBRID     — API first, CSV fallback for failed orders
)
set /p SYNC_MODE="👉 Your choice: "

if "%SYNC_MODE%"=="1" if %API_MODE%==1 goto ASK_STORE_API
if "%SYNC_MODE%"=="2" goto ASK_STORE_CSV
if "%SYNC_MODE%"=="3" if %API_MODE%==1 goto ASK_STORE_HYBRID

echo ❌ Invalid choice!
goto ASK_MODE

:ASK_STORE_API
echo.
echo Select Store:
echo [A] Store A (Volume)
echo [B] Store B (VIP — x3 Margin)
echo [ALL] Both Stores
echo [X] Back to Mode Selection
set /p STORE="👉 Store (A/B/ALL/X): "
if /I "%STORE%"=="X" goto ASK_MODE
if /I "%STORE%"=="A" call :RUN_API A & goto END
if /I "%STORE%"=="B" call :RUN_API B & goto END
if /I "%STORE%"=="ALL" call :RUN_API A & call :RUN_API B & goto END
echo ❌ Invalid store! & goto ASK_STORE_API

:ASK_STORE_CSV
echo.
echo Select Store:
echo [A] Store A (Volume)
echo [B] Store B (VIP — x3 Margin)
echo [ALL] Both Stores
echo [X] Back to Mode Selection
set /p STORE="👉 Store (A/B/ALL/X): "
if /I "%STORE%"=="X" goto ASK_MODE
if /I "%STORE%"=="A" call :RUN_CSV A & goto END
if /I "%STORE%"=="B" call :RUN_CSV B & goto END
if /I "%STORE%"=="ALL" call :RUN_CSV A & call :RUN_CSV B & goto END
echo ❌ Invalid store! & goto ASK_STORE_CSV

:ASK_STORE_HYBRID
echo.
echo Select Store:
echo [A] Store A (Volume)
echo [B] Store B (VIP — x3 Margin)
echo [ALL] Both Stores
echo [X] Back to Mode Selection
set /p STORE="👉 Store (A/B/ALL/X): "
if /I "%STORE%"=="X" goto ASK_MODE
if /I "%STORE%"=="A" call :RUN_HYBRID A & goto END
if /I "%STORE%"=="B" call :RUN_HYBRID B & goto END
if /I "%STORE%"=="ALL" call :RUN_HYBRID A & call :RUN_HYBRID B & goto END
echo ❌ Invalid store! & goto ASK_STORE_HYBRID

:: ─── API MODE ───
:RUN_API
set STORE=%~1
echo.
echo ═══════════════════════════════════════════════════════════════
echo   🌐 API MODE — Store %STORE%
echo   Fetching directly from Temu Open Platform...
echo ═══════════════════════════════════════════════════════════════
node scripts/night_harvest_v2.js --store=%STORE%
if %ERRORLEVEL% NEQ 0 (
    echo ❌ [FATAL] API harvest failed for Store %STORE%.
    exit /b 1
)
echo ✅ API harvest complete for Store %STORE%.
exit /b 0

:: ─── CSV MODE ───
:RUN_CSV
set STORE=%~1
echo.
echo ═══════════════════════════════════════════════════════════════
echo   📁 CSV MODE — Store %STORE%
echo   Reading from data\temu_raw_export_%STORE%.csv
echo ═══════════════════════════════════════════════════════════════

if not exist "data\temu_raw_export_%STORE%.csv" (
    echo ❌ [ERROR] data\temu_raw_export_%STORE%.csv NOT FOUND!
    echo ⚠️  Skipping Store %STORE%.
    exit /b 1
)

echo 1. Converting Raw Temu CSV to System Format...
node scripts/convert_v2.js %STORE%
if %ERRORLEVEL% NEQ 0 (
    echo ❌ [FATAL] convert_v2.js failed for Store %STORE%.
    exit /b 1
)

echo 2. Pumping Sales into PostgreSQL...
node scripts/sync_temu_sales_v2.js %STORE%
if %ERRORLEVEL% NEQ 0 (
    echo ❌ [FATAL] sync_temu_sales_v2.js failed for Store %STORE%.
    exit /b 1
)
echo ✅ CSV harvest complete for Store %STORE%.
exit /b 0

:: ─── HYBRID MODE ───
:RUN_HYBRID
set STORE=%~1
echo.
echo ═══════════════════════════════════════════════════════════════
echo   🔀 HYBRID MODE — Store %STORE%
echo   API first, CSV fallback for any gaps...
echo ═══════════════════════════════════════════════════════════════

:: Step 1: Try API first
node scripts/night_harvest_v2.js --store=%STORE% --hours=24
set API_STATUS=%ERRORLEVEL%

if %API_STATUS% EQU 0 (
    echo ✅ API harvest successful for Store %STORE%.
    echo 🔄 Checking for gaps with CSV fallback...

    :: Step 2: CSV fills any API gaps
    if exist "data\temu_raw_export_%STORE%.csv" (
        node scripts/convert_v2.js %STORE%
        node scripts/sync_temu_sales_v2.js %STORE% --fill-gaps-only
    ) else (
        echo ⚠️  No CSV backup found. API data is all we have.
    )
) else (
    echo ⚠️  API harvest FAILED for Store %STORE%. Falling back to CSV...
    if exist "data\temu_raw_export_%STORE%.csv" (
        node scripts/convert_v2.js %STORE%
        node scripts/sync_temu_sales_v2.js %STORE%
    ) else (
        echo ❌ [FATAL] No API and no CSV. Store %STORE% harvest FAILED.
        exit /b 1
    )
)
echo ✅ Hybrid harvest complete for Store %STORE%.
exit /b 0

:END
echo.
echo ═══════════════════════════════════════════════════════════════
echo   ✅ NIGHT HARVEST v2.0 COMPLETE
echo   📊 Check your dashboard:
echo   Store A: http://localhost:3000/api/dashboard/summary?store=A
echo   Store B: http://localhost:3000/api/dashboard/summary?store=B
echo ═══════════════════════════════════════════════════════════════
pause