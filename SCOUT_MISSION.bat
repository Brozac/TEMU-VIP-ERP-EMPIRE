@echo off
chcp 65001 >nul
title 🕵️ TEMU VIP EMPIRE — 1688 SCOUT MISSION
color 0E

cd /d "%~dp0"
echo ═══════════════════════════════════════════════════════════════
echo   🕵️ 1688 SCOUT MISSION — CATEGORY TO LINKS
echo ═══════════════════════════════════════════════════════════════
echo.
set /p CATEGORY_URL="👉 Paste the 1688 Category/Search URL: "

node scripts/1688_scout_url.js "%CATEGORY_URL%"

echo.
echo ═══════════════════════════════════════════════════════════════
echo   ✅ Links are saved to data/links.txt
echo   🚀 You can now run START_ERP_V2.1.bat to ignite the pipeline!
echo ═══════════════════════════════════════════════════════════════
pause