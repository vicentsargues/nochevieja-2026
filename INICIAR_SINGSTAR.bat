@echo off
chcp 65001 >nul
title AllKaraoke SingStar Local - Nochevieja 2026
echo ============================================================
echo   NOCHEVIEJA 2026 -> 2027 • SINGSTAR LOCAL (AllKaraoke)
echo ============================================================
echo.
echo  - Juego SingStar (8.374 canciones):  http://localhost:3000/game
echo  - Moviles como microfonos:           http://localhost:3000/remote-mic
echo  - Configuracion rapida de micros:    http://localhost:3000/quick-setup
echo.
echo  Deja esta ventana abierta mientras juegues en modo SingStar.
echo.

cd /d "%~dp0singstar-local"
npx -y pnpm exec vite --host 0.0.0.0 --port 3000
pause
