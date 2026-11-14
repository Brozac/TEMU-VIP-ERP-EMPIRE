@echo off
chcp 65001 >nul
title 🧹 TEMU ERP — EMERGENCY PURGE v2.0
color 0C

cd /d "%~dp0"

echo ═══════════════════════════════════════════════════════════════
echo   🧹 EMERGENCY PURGE v2.0 — JUNK CLEANUP
echo   Mode: API + DB (if credentials configured)
echo ═══════════════════════════════════════════════════════════════
echo.
echo [STEP 1] Running DRY-RUN to analyze junk...
echo   ⚠️  Review the output above before confirming.
echo.

node scripts/emergency_purge_junk_v2.js

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo ❌ Dry-run failed. Check errors above.
    pause
    exit /b 1
)

echo.
echo ═══════════════════════════════════════════════════════════════
set /p EXECUTE_PURGE="👉 Execute this purge? (Y/N): "

if /I "%EXECUTE_PURGE%"=="Y" (
    echo.
    echo 🔴 EXECUTING LIVE PURGE...
    echo    This will delete junk products from Temu API AND local DB.
    echo.
    node scripts/emergency_purge_junk_v2.js --execute
    if %ERRORLEVEL% EQU 0 (
        echo.
        echo ✅ PURGE COMPLETE!
    ) else (
        echo.
        echo ❌ PURGE FAILED — Check logs above
    )
) else (
    echo.
    echo 🟡 Purge Cancelled. No changes were made.
)

echo.
pause