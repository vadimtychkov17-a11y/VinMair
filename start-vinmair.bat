@echo off
chcp 65001 >nul
title VinMair — сервер
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js не найден.
  echo   Установите его с https://nodejs.org ^(кнопка LTS^) и запустите этот файл снова.
  echo.
  pause
  exit /b 1
)

echo.
echo   Запускаю сервер VinMair...
echo   Через пару секунд откроется браузер: http://localhost:3000
echo   Чтобы остановить сервер — закройте это окно или нажмите Ctrl+C.
echo.
start "" cmd /c "timeout /t 2 /nobreak >nul & start "" http://localhost:3000"
node server\server.js
pause
