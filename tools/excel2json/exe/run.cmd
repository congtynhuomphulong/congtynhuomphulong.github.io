@echo off
rem ==========================================================================
rem  excel2json - run.cmd
rem  Nhap dup de chon file Excel + folder output bang hop thoai roi chuyen
rem  sang JSON. Co the keo tha file Excel len run.cmd.
rem  Toan bo xu ly nam trong run.ps1 (cung thu muc).
rem ==========================================================================
setlocal
if not exist "%~dp0run.ps1" (
    echo [LOI] Khong tim thay run.ps1 canh run.cmd.
    pause
    exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -File "%~dp0run.ps1" %*
set "RC=%ERRORLEVEL%"
echo.
echo Bam phim bat ky de dong...
pause >nul
exit /b %RC%
