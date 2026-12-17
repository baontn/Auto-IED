@echo off
setlocal
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
    echo [LOI] Khong tim thay Python. Hay cai dat Python 3.10+ va tich chon "Add Python to PATH".
    pause
    exit /b 1
)

python -c "import playwright" >nul 2>nul
if errorlevel 1 (
    echo [CAI DAT] Dang cai dat thu vien playwright...
    python -m pip install --upgrade playwright
    if errorlevel 1 (
        echo [LOI] Khong cai duoc playwright. Kiem tra ket noi mang hoac quyen cai dat.
        pause
        exit /b 1
    )
)

if "%~1"=="" (
    echo Dang mo hop thoai chon file Excel danh sach ma hang...
    python "%~dp0cm1_download.py"
) else (
    echo Dang chay voi file: %~1
    python "%~dp0cm1_download.py" --input "%~1"
)

echo.
pause
