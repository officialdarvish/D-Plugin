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
if not exist engine\xray.exe (
  echo Place the verified Xray Windows x64 binary in packaging\companion\engine\xray.exe first.
  exit /b 2
)
powershell.exe -NoLogo -NoProfile -NonInteractive -Command "if ((Get-FileHash -LiteralPath 'engine\xray.exe' -Algorithm SHA256).Hash -ine '1ca7a2cf61ba2c5d20b21a80d405b57933939751081cb289f07bd8ddf7cc3185') { exit 2 }" || exit /b 2
copy /y ..\..\licenses\Xray-MPL-2.0.txt engine\LICENSE >nul || exit /b 1
copy /y ..\..\docs\install\companion-fa.txt README-FA.txt >nul || exit /b 1
if not exist ..\..\dist\companion mkdir ..\..\dist\companion
go build -buildvcs=false -trimpath -ldflags "-s -w %PARAM%" -o engine\SelectRouteHost.exe ../../bridge || exit /b 1
go build -buildvcs=false -trimpath -ldflags "-s -w -H windowsgui %PARAM%" -o ..\..\dist\companion\Setup.exe . || exit /b 1
copy /y Remove.cmd ..\..\dist\companion\Remove.cmd >nul || exit /b 1
