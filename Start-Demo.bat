@echo off
setlocal EnableExtensions
title Al Amroniya Medical Center - Academic Demo
cd /d "%~dp0"

echo ==============================================================
echo  Al Amroniya Medical Center - ACADEMIC DEMO (fictional data)
echo  The backend and database run on THIS computer only.
echo ==============================================================
echo.

rem ---- Node.js -------------------------------------------------
set "NODE_EXE="
for /f "delims=" %%N in ('where node.exe 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%N"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE (
  echo [X] Node.js was not found.
  echo     Install the LTS version from https://nodejs.org ^(Node.js 22 or newer^),
  echo     then run Start-Demo.bat again.
  goto :fail
)
for %%D in ("%NODE_EXE%") do set "PATH=%%~dpD;%PATH%"
"%NODE_EXE%" -e "process.exit(Number(process.versions.node.split('.')[0])>=22?0:1)"
if errorlevel 1 (
  echo [X] Node.js 22 or newer is required. Installed:
  "%NODE_EXE%" --version
  goto :fail
)
for /f "delims=" %%V in ('call "%NODE_EXE%" --version') do echo [OK] Node.js %%V  ^(%NODE_EXE%^)
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo [X] npm was not found next to Node.js. Reinstall Node.js with default options.
  goto :fail
)

rem ---- PostgreSQL (informative; the connection is tested next) --
set "PG_FOUND="
sc query state= all 2>nul | findstr /i /c:"SERVICE_NAME: postgresql" >nul && set "PG_FOUND=1"
if exist "%ProgramFiles%\PostgreSQL" set "PG_FOUND=1"
if defined PG_FOUND (
  echo [OK] PostgreSQL appears to be installed.
) else (
  echo [!] PostgreSQL was not detected on this computer.
  echo     Install PostgreSQL 16 or 17 from https://www.postgresql.org/download/windows/
  echo     Remember the password you choose for the "postgres" user.
  echo     If PostgreSQL runs elsewhere, set DB_HOST / DB_PORT before starting.
)

rem ---- First run: dependencies need the internet once -----------
if not exist "backend\node_modules" echo [i] First run: downloading backend libraries ^(internet needed once^)...
if not exist "web\node_modules" echo [i] First run: downloading website libraries ^(internet needed once^)...

echo.
"%NODE_EXE%" "%~dp0scripts\demo.mjs" %*
if errorlevel 1 goto :fail
goto :end

:fail
echo.
echo The demo did not start. See the message above and PROFESSOR_DEMO_GUIDE.md.
pause
exit /b 1

:end
echo.
echo Demo server stopped.
pause
