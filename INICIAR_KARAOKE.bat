@echo off
chcp 65001 >nul
title PiKaraoke Local - Nochevieja 2026
echo ============================================================
echo   NOCHEVIEJA 2026 -> 2027 • SERVIDOR KARAOKE LOCAL (PiKaraoke)
echo ============================================================
echo.

set "PROJECT_DIR=%~dp0"
set "SONGS_DIR=%PROJECT_DIR%karaoke-songs"
if not exist "%SONGS_DIR%" mkdir "%SONGS_DIR%"

if exist "C:\Program Files\Jellyfin\Server\ffmpeg.exe" (
  set "PATH=C:\Program Files\Jellyfin\Server;%PATH%"
) else if exist "%LOCALAPPDATA%\Learnpulse\Screenpresso\FFmpeg\ffmpeg.exe" (
  set "PATH=%LOCALAPPDATA%\Learnpulse\Screenpresso\FFmpeg;%PATH%"
)

if not exist "%PROJECT_DIR%karaoke-local\.venv\Scripts\pikaraoke.exe" (
  echo [ERROR] No se encontro el entorno virtual de PiKaraoke en karaoke-local\.venv
  pause
  exit /b 1
)

echo  - Mando Karaoke (moviles / PC):  http://localhost:5555
echo  - Pantalla TV (proyectar):       http://localhost:5555/splash
echo  - Carpeta de canciones:          %SONGS_DIR%
echo.
echo  Deja esta ventana abierta mientras uses el karaoke. Pulsa Ctrl+C para cerrar.
echo.

"%PROJECT_DIR%karaoke-local\.venv\Scripts\pikaraoke.exe" --headless -p 5555 -d "%SONGS_DIR%" --preferred-language es_VE --skip-ytdl-upgrade --keep-awake
pause
