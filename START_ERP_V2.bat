@echo off
title TEMU VIP ERP EMPIRE - AUTONOMOUS CORE (ZERO-TOUCH)
cd /d "%~dp0"

echo ========================================================
echo   👑 TEMU VIP ERP EMPIRE — BOOTING AUTONOMOUS SYSTEM
echo ========================================================

:: 1. انتظار 15 ثانية لضمان جاهزية الشبكة وخدمة PostgreSQL بعد إقلاع الويندوز
echo [1/3] Waiting 15s for Windows services and PostgreSQL...
timeout /t 15 /nobreak >nul

:: 2. التحقق من عدم وجود سيرفر يعمل مسبقاً على المنفذ 3000 لتفادي التعارض
netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul
if %errorlevel%==0 (
    echo [!] Empire Server is already running on Port 3000. Exiting duplicate boot.
    timeout /t 5 >nul
    exit /b 0
)

:: 3. تشغيل السيرفر ومحرك الأتمتة الشامل في الخلفية
echo [2/3] Starting Next.js ERP & Zero-Touch Autonomous Engine...
start "TEMU_ERP_SERVER" /min cmd /c "npm run dev"

:: 4. انتظار 8 ثوانٍ حتى يجهز السيرفر ثم فتح غرفة العمليات في المتصفح
echo [3/3] Opening Command Center Dashboard...
timeout /t 8 /nobreak >nul
start http://localhost:3000/dashboard

echo ✅ System Boot Complete. Running in 24/7 Autonomous Mode!
timeout /t 5 >nul
exit /b 0
