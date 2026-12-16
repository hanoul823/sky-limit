@echo off
rem Double-click to run the SKY LIMIT booth: local server + full-screen game window.
rem The leaderboard opens on the second screen at the first click.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" %*
