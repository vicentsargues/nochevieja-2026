@echo off
chcp 65001 >nul
title Nochevieja 2026 - Lanzador Completo (Web Party + SingStar + PiKaraoke)
set "PROJECT_DIR=%~dp0"

echo [1/3] Iniciando Servidor Web Party + Musica Compartida (puerto 8080)...
start "Web Party Nochevieja 2026 (8080)" cmd /k "cd /d "%PROJECT_DIR%" && node server.js"

echo [2/3] Iniciando PiKaraoke Local YouTube (puerto 5555)...
start "PiKaraoke Local (5555)" "%PROJECT_DIR%INICIAR_KARAOKE.bat"

echo [3/3] Iniciando AllKaraoke SingStar Local (puerto 3000)...
start "SingStar Local AllKaraoke (3000)" "%PROJECT_DIR%INICIAR_SINGSTAR.bat"

timeout /t 4 /nobreak >nul
echo Abriendo Nochevieja 2026 en el navegador...
start "" "http://localhost:8080"
