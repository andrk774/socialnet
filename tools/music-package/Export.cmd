@echo off
setlocal
if exist C:\dev\local-media\bin\ffmpeg.exe set "FFMPEG_PATH=C:\dev\local-media\bin\ffmpeg.exe"
if exist C:\dev\local-media\bin\ffprobe.exe set "FFPROBE_PATH=C:\dev\local-media\bin\ffprobe.exe"
node "%~dp0export.mjs" %*
pause
