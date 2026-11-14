@echo off
chcp 65001 >nul
title 👑 TEMU VIP ERP EMPIRE — v2.0 Full Pipeline
color 0A

echo ═══════════════════════════════════════════════════════════════
echo   👑 TEMU VIP ERP EMPIRE — AUTOMATED PIPELINE v2.0
echo   Algeria ^| China Supply Chain ^| Zero-Defect Mindset
echo ═══════════════════════════════════════════════════════════════
echo.
echo [PHASE 1] 1688 Sniper V2 (Extract + Gemini AI + DB Inject)
echo [PHASE 2] Spy Bot (Temu Market Intelligence)
echo [PHASE 3] Sales Sync (Profit calculation for Store B)
echo [PHASE 4] Export V2 (Temu-compatible SPU/SKU CSV)
echo [PHASE 5] API Publisher (Direct Temu Listing with Image Uploads)
echo [PHASE 6] Customs Inspector (Zero-Defect CSV Cleanup)
echo.
echo Press any key to ignite the pipeline...
pause >nul
cls

cd /d "%~dp0"

:: Check Node.js
node --version >nul 2>&1
if errorlevel 1 (
    echo ❌ Node.js is not installed or not in PATH!
    pause
    exit /b 1
)

:: Check .env
if not exist ".env" (
    echo ⚠️  .env file not found! Creating from template...
    copy ".env.example" ".env" >nul 2>&1
    echo 📝 Please edit .env with your real credentials before running again.
    pause
    exit /b 1
)

:: Run the orchestrator
echo 🚀 Starting Master Orchestrator v2.0...
echo.
node scripts/masterRun_v2.js

:: Run the Customs Inspector
echo.
echo 🕵️ Running CSV Customs Inspector...
node scripts/clean_empty_descriptions.js

echo.
echo ═══════════════════════════════════════════════════════════════
if %ERRORLEVEL% EQU 0 (
    echo   ✅ PIPELINE COMPLETED SUCCESSFULLY
    echo   Check: data/ folder for the _CLEANED.csv export
    echo   Check: temu_output/ for AI-generated content
) else (
    echo   ❌ PIPELINE FAILED — Check logs above
)
echo ═══════════════════════════════════════════════════════════════
pause