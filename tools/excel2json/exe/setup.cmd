@echo off
rem ==========================================================================
rem  excel2json - setup.cmd
rem
rem    setup.cmd              Cai excel2json.exe vao may (copy + them vao PATH)
rem    setup.cmd build        Cai Node.js (neu thieu) va build lai exe\excel2json.exe
rem    setup.cmd uninstall    Go excel2json khoi may
rem
rem  Khong can quyen Administrator: cai vao %LOCALAPPDATA%\Programs\excel2json
rem  va chi sua PATH cua user hien tai.
rem ==========================================================================
setlocal EnableExtensions

set "HERE=%~dp0"
rem Thu muc ma nguon (co package.json): chinh no, hoac thu muc cha neu dang o trong exe\
set "SRC="
if exist "%HERE%package.json" set "SRC=%HERE%"
if not defined SRC if exist "%HERE%..\package.json" for %%D in ("%HERE%..") do set "SRC=%%~fD\"
set "INSTALL_DIR=%LOCALAPPDATA%\Programs\excel2json"
set "PAUSE_AT_END=0"
if "%~1"=="" set "PAUSE_AT_END=1"

if /i "%~1"=="install"   goto :cmd_install
if /i "%~1"=="build"     goto :cmd_build
if /i "%~1"=="uninstall" goto :cmd_uninstall
if /i "%~1"=="help"      goto :usage
if /i "%~1"=="/?"        goto :usage
if not "%~1"=="" goto :usage
goto :cmd_install


rem --------------------------------------------------------------------------
:cmd_install
rem --------------------------------------------------------------------------
echo [excel2json] Cai dat vao: %INSTALL_DIR%

set "SRC_EXE="
if exist "%HERE%excel2json.exe"      set "SRC_EXE=%HERE%excel2json.exe"
if exist "%HERE%exe\excel2json.exe" set "SRC_EXE=%HERE%exe\excel2json.exe"

if defined SRC_EXE goto :have_exe
echo [excel2json] Khong tim thay excel2json.exe canh setup.cmd hoac trong exe\.
if not defined SRC (
    echo [LOI] Cung khong co ma nguon de build. Hay copy excel2json.exe vao cung thu muc voi setup.cmd.
    goto :fail
)
echo [excel2json] Se build tu ma nguon...
call :build || goto :fail
set "SRC_EXE=%SRC%exe\excel2json.exe"

:have_exe
if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%" || goto :fail
copy /y "%SRC_EXE%" "%INSTALL_DIR%\excel2json.exe" >nul || (
    echo [LOI] Khong copy duoc exe. excel2json.exe co dang chay khong?
    goto :fail
)

call :path_add "%INSTALL_DIR%" || goto :fail

echo.
echo [OK] Da cai xong. Mo cua so CMD/PowerShell MOI roi chay:
echo        excel2json file.xlsx output.json
goto :done


rem --------------------------------------------------------------------------
:cmd_build
rem --------------------------------------------------------------------------
call :build || goto :fail
echo.
echo [OK] Da build: %SRC%exe\excel2json.exe
goto :done


rem --------------------------------------------------------------------------
:cmd_uninstall
rem --------------------------------------------------------------------------
echo [excel2json] Go cai dat khoi: %INSTALL_DIR%
call :path_remove "%INSTALL_DIR%"
if exist "%INSTALL_DIR%" rmdir /s /q "%INSTALL_DIR%"
echo [OK] Da go excel2json.
goto :done


rem ==========================================================================
rem  Ham con
rem ==========================================================================

:build
rem Can Node.js + npm de build. Neu thieu thi cai Node.js LTS bang winget.
where node >nul 2>&1
if not errorlevel 1 goto :build_have_node
echo [excel2json] Chua co Node.js. Dang cai Node.js LTS bang winget...
where winget >nul 2>&1
if errorlevel 1 (
    echo [LOI] May khong co winget. Hay tai Node.js LTS tai https://nodejs.org roi chay lai.
    exit /b 1
)
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
rem PATH cua cua so hien tai chua duoc cap nhat, them tay thu muc Node mac dinh.
set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>&1
if errorlevel 1 (
    echo [LOI] Cai Node.js chua thanh cong. Dong cua so nay, mo lai va chay "setup.cmd build".
    exit /b 1
)

:build_have_node
for /f "delims=" %%v in ('node -v') do echo [excel2json] Node.js %%v
if not defined SRC (
    echo [LOI] Khong tim thay ma nguon ^(package.json^) o day hoac thu muc cha.
    exit /b 1
)
pushd "%SRC%"
echo [excel2json] Cai thu vien (npm install)...
call npm install --no-audit --no-fund
if errorlevel 1 (popd & echo [LOI] npm install that bai. & exit /b 1)
echo [excel2json] Dang build exe (lan dau se tai Node base binary, mat vai phut)...
call npm run build
if errorlevel 1 (popd & echo [LOI] Build that bai. & exit /b 1)
popd
if not exist "%SRC%exe\excel2json.exe" (
    echo [LOI] Build xong nhung khong thay exe\excel2json.exe
    exit /b 1
)
exit /b 0


:path_add
rem Them %1 vao PATH cua user (giu nguyen kieu REG_EXPAND_SZ cua gia tri cu).
set "E2J_DIR=%~1"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$d=$env:E2J_DIR; $k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment',$true);" ^
  "$p=[string]$k.GetValue('Path','',[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames);" ^
  "$parts=@($p -split ';' | Where-Object { $_ -ne '' });" ^
  "if ($parts -contains $d) { Write-Host '[excel2json] PATH da co san thu muc cai dat.'; exit 0 };" ^
  "$k.SetValue('Path', (($parts + $d) -join ';'), [Microsoft.Win32.RegistryValueKind]::ExpandString);" ^
  "[Environment]::SetEnvironmentVariable('E2J_TMP','1','User'); [Environment]::SetEnvironmentVariable('E2J_TMP',$null,'User');" ^
  "Write-Host '[excel2json] Da them vao PATH cua user.'"
if errorlevel 1 (echo [LOI] Khong sua duoc PATH. & exit /b 1)
exit /b 0


:path_remove
set "E2J_DIR=%~1"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$d=$env:E2J_DIR; $k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment',$true);" ^
  "$p=[string]$k.GetValue('Path','',[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames);" ^
  "$parts=@($p -split ';' | Where-Object { $_ -ne '' });" ^
  "if (-not ($parts -contains $d)) { exit 0 };" ^
  "$k.SetValue('Path', (($parts | Where-Object { $_ -ne $d }) -join ';'), [Microsoft.Win32.RegistryValueKind]::ExpandString);" ^
  "[Environment]::SetEnvironmentVariable('E2J_TMP','1','User'); [Environment]::SetEnvironmentVariable('E2J_TMP',$null,'User');" ^
  "Write-Host '[excel2json] Da xoa khoi PATH cua user.'"
exit /b 0


:usage
echo Cach dung:
echo   setup.cmd              Cai excel2json.exe vao may (copy + them vao PATH)
echo   setup.cmd build        Cai Node.js (neu thieu) va build lai exe\excel2json.exe
echo   setup.cmd uninstall    Go excel2json khoi may
goto :done

:fail
echo.
echo [THAT BAI] Xem thong bao loi o tren.
if "%PAUSE_AT_END%"=="1" pause
exit /b 1

:done
if "%PAUSE_AT_END%"=="1" pause
exit /b 0
