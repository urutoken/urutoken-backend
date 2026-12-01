@echo off
setlocal
cd /d "%~dp0.."
where node >nul 2>&1 || (echo Install Node.js 22 first.& pause & exit /b 1)
where docker >nul 2>&1 || (echo A local Docker engine is required.& pause & exit /b 1)
docker info >nul 2>&1 || (echo Start your local Docker engine first.& pause & exit /b 1)
if not exist node_modules\express\package.json (
 echo Install the repository dependencies first: npm install --ignore-scripts --no-audit --no-fund --package-lock=false
 pause
 exit /b 1
)
docker run --rm -d --name uru-preview-local -p 127.0.0.1:55439:5432 -e POSTGRES_USER=uru_preview -e POSTGRES_PASSWORD=uru_local_preview_only -e POSTGRES_DB=uru_preview postgres:16
if errorlevel 1 (echo Could not start disposable database. No existing container will be removed.& pause & exit /b 1)
for /l %%i in (1,1,30) do (
 docker exec uru-preview-local pg_isready -U uru_preview -d uru_preview >nul 2>&1 && goto ready
 timeout /t 1 /nobreak >nul
)
echo Database startup failed.
goto cleanup
:ready
echo Open http://127.0.0.1:8765/community/ after the server prints demo credentials.
node community/local-preview.js
:cleanup
docker stop uru-preview-local
pause
