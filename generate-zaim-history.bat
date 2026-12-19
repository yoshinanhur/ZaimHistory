@echo off
setlocal
pushd "%~dp0"

echo Generating Zaim history...
call npm run generate
set "exitCode=%errorlevel%"

popd
if not "%exitCode%"=="0" (
    echo.
    echo Zaim history generation failed.
    pause
    exit /b %exitCode%
)

echo.
echo index.html was generated successfully.
pause
exit /b 0
