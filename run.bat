@echo off
setlocal
cd /d "%~dp0"

set "PORT=8080"
if not "%~1"=="" set "PORT=%~1"
set "APP_DIR=%~dp0cbt-pwa"

where py >nul 2>nul
if %errorlevel%==0 (
  set "PY=py -3"
) else (
  where python >nul 2>nul
  if %errorlevel%==0 (
    set "PY=python"
  ) else (
    set "PY="
  )
)

if not defined PY goto :try_node

echo Menjalankan CBT SD di http://localhost:%PORT%/
echo Tekan Ctrl+C untuk menghentikan server.
echo.
start "" /b cmd /c "timeout /t 1 /nobreak >nul & start http://localhost:%PORT%/"
%PY% -m http.server %PORT% --directory "%APP_DIR%"
goto :end

:try_node
where node >nul 2>nul
if not %errorlevel%==0 (
  echo Python atau Node.js tidak ditemukan.
  echo Install salah satunya ^(mis. Python dari https://www.python.org^) lalu jalankan ulang run.bat.
  pause
  exit /b 1
)

echo Menjalankan CBT SD di http://localhost:%PORT%/ (Node.js)
echo Tekan Ctrl+C untuk menghentikan server.
echo.
start "" /b cmd /c "timeout /t 1 /nobreak >nul & start http://localhost:%PORT%/"
node -e "const http=require('http'),fs=require('fs'),path=require('path');const root=process.argv[1],port=+process.argv[2];const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.css':'text/css'};http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(root,p);if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('Not found');}res.writeHead(200,{'Content-Type':types[path.extname(f).toLowerCase()]||'application/octet-stream','Cache-Control':'no-cache'});fs.createReadStream(f).pipe(res);}).listen(port,()=>console.log('Server aktif di http://localhost:'+port+'/'));" "%APP_DIR%" %PORT%
goto :end

:end
endlocal
