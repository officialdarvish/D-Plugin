@echo off
setlocal DisableDelayedExpansion
set "SR_ROOT=%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command "try { $ErrorActionPreference='Stop'; $root=[IO.Path]::GetFullPath($env:SR_ROOT); $file=Join-Path $root 'com.selectroute.engine.json'; $k='HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.selectroute.engine.portable'; if(Test-Path -LiteralPath $k){if((Get-Item -LiteralPath $k).GetValue('') -ine $file){throw 'The active registration points to a different portable folder; no change made.'}; Remove-Item -LiteralPath $k -Force}; if(Test-Path -LiteralPath $file){Remove-Item -LiteralPath $file -Force}; Write-Host 'Registration removed. You can now delete this folder.' } catch { Write-Error -ErrorAction Continue $_; exit 1 }"
set "SR_EXIT=%errorlevel%"
if not "%SR_EXIT%"=="0" echo Failed. See the error above.
pause
exit /b %SR_EXIT%
