@echo off
title Serata Giochi
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js non risulta installato.
  echo   Scaricalo da https://nodejs.org ^(versione LTS^), installalo,
  echo   poi CHIUDI e riapri questa finestra e riprova.
  echo.
  pause
  exit /b 1
)

echo.
echo   Avvio della Serata Giochi...
echo   La pagina si aprira' da sola tra qualche secondo.
echo   Per chiudere: premi CTRL+C oppure chiudi questa finestra.
echo.

REM Apre il browser in ritardo, cosi' il server e' gia' in ascolto.
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 3; Start-Process 'http://localhost:3000'"

node server.js

echo.
echo   Il server si e' fermato.
pause
