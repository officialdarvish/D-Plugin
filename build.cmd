@echo off
setlocal
cd /d "%~dp0"
set GOOS=windows
set GOARCH=amd64
set CGO_ENABLED=0
set "SRID=%~1"
if not defined SRID goto template
powershell.exe -NoProfile -NonInteractive -Command "if ($env:SRID -cnotmatch '^[a-p]{32}$') {exit 2}" || exit /b 2
set "PARAM=-X main.itemID=%SRID%"
goto build
:template
set "PARAM="
:build
go build -buildvcs=false -trimpath -ldflags "-s -w %PARAM%" -o engine\SelectRouteHost.exe ./src/host || exit /b 1
go build -buildvcs=false -trimpath -ldflags "-s -w -H windowsgui %PARAM%" -o Setup.exe . || exit /b 1
