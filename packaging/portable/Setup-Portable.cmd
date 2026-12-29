@echo off
setlocal DisableDelayedExpansion
set "SR_ROOT=%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command "try { $ErrorActionPreference='Stop'; $root=[IO.Path]::GetFullPath($env:SR_ROOT); $file=Join-Path $root 'com.selectroute.engine.json'; $k='HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.selectroute.engine.portable'; Get-Item -LiteralPath (Join-Path $root 'SelectRoute\manifest.json'),(Join-Path $root 'engine\xray.exe'),(Join-Path $root 'engine\SelectRouteHost18.exe') -ErrorAction Stop | Out-Null; $exe=Join-Path $root 'engine\SelectRouteHost18.exe'; $obj=[ordered]@{name='com.selectroute.engine.portable';description='SelectRoute Portable multi-core host';path=$exe;type='stdio';allowed_origins=@('chrome-extension://nfobdlmgipabklijkgafggfcjlkpaffg/')}; [IO.File]::WriteAllText($file,($obj | ConvertTo-Json -Depth 3),[Text.UTF8Encoding]::new($false));  $rk=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($k.Substring(6)); try { $rk.SetValue('', $file, [Microsoft.Win32.RegistryValueKind]::String); if($rk.GetValue('') -cne $file){throw 'Registration could not be verified'} } finally {$rk.Dispose()}; Write-Host ('Registered. Load this Chrome extension folder: '+(Join-Path $root 'SelectRoute')) } catch { Write-Error -ErrorAction Continue $_; exit 1 }"
set "SR_EXIT=%errorlevel%"
if not "%SR_EXIT%"=="0" echo Failed. See the error above.
pause
exit /b %SR_EXIT%
