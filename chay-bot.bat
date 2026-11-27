@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Bot Cau Ca Discord

echo ==================================================
echo   KHOI DONG BOT CAU CA DISCORD
echo ==================================================

where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] May chua cai Node.js. Hay cai Node.js phien ban 22.13 tro len tai https://nodejs.org
  pause
  exit /b 1
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo [THONG BAO] Da tao file .env tu mau .env.example.
  echo Hay mo file .env, dien DISCORD_TOKEN, CLIENT_ID va GUILD_ID roi chay lai file nay!
  notepad ".env"
  pause
  exit /b 0
)

if not exist "node_modules" (
  echo Dang cai dat thu vien lan dau...
  call npm install
  if errorlevel 1 (
    echo [LOI] Cai dat thu vien that bai.
    pause
    exit /b 1
  )
)

echo Dang dang ky lenh "/" len server Discord...
call npm run deploy
if errorlevel 1 (
  echo [CANH BAO] Khong dang ky duoc lenh "/". Kiem tra lai CLIENT_ID, GUILD_ID, DISCORD_TOKEN trong .env.
  pause
  exit /b 1
)

echo Dang bat bot... (Nhan Ctrl+C de tat bot an toan)
call npm start
pause
