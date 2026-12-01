@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion

pushd "%~dp0" >nul 2>&1
if errorlevel 1 goto :dir_error

title 星穹智库 // ASTRAL DATA BANK - 本地静态预览服务

echo ============================================================
echo   星穹智库 // ASTRAL DATA BANK - 本地预览启动器
echo ============================================================
echo.

set "PY_CMD="
where python >nul 2>&1
if not errorlevel 1 set "PY_CMD=python"
if not defined PY_CMD (
    where py >nul 2>&1
    if not errorlevel 1 set "PY_CMD=py -3"
)

if not defined PY_CMD goto :try_npx

for /f "usebackq delims=" %%P in (`%PY_CMD% -c "import socket; print(next((p for p in range(8080,8100) if socket.socket().connect_ex(('127.0.0.1',p))), 8080))"`) do set "PORT=%%P"
if not defined PORT set "PORT=8080"

if /i "%~1"=="--check" goto :check_ok

echo [信息] 正在启动本地静态服务：http://127.0.0.1:!PORT!/
echo [提示] 已自动修正 Windows 下 .js/.json/.css 静态资源 MIME 类型。
echo [提示] 浏览器将自动打开；如需停止服务，请直接关闭此窗口或按 Ctrl+C。
echo.
start "" "http://127.0.0.1:!PORT!/"
%PY_CMD% -c "import http.server, socketserver; H=http.server.SimpleHTTPRequestHandler; H.extensions_map.update({'.js':'application/javascript; charset=utf-8','.mjs':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml'}); socketserver.TCPServer.allow_reuse_address=True; httpd=http.server.ThreadingHTTPServer(('127.0.0.1', !PORT!), H); httpd.serve_forever()"
popd
exit /b 0

:check_ok
echo [自检通过] 检测到运行时：%PY_CMD%，分配可用预览端口：!PORT!
popd
exit /b 0

:try_npx
where npx >nul 2>&1
if errorlevel 1 goto :no_runtime
if /i "%~1"=="--check" goto :check_npx_ok
echo [信息] 未检测到 Python，正在使用 npx serve 启动本地预览...
start "" "http://127.0.0.1:8080/"
npx --yes serve -l 8080 .
popd
exit /b 0

:check_npx_ok
echo [自检通过] 检测到备用运行时：npx，默认端口：8080
popd
exit /b 0

:dir_error
echo [错误] 无法切换到星穹智库所在目录。
pause
exit /b 1

:no_runtime
echo [错误] 未检测到 Python 3 或 Node.js (npx)，无法启动本地 HTTP 服务。
echo [建议] 请安装 Python 3（https://www.python.org/）后重新双击本脚本，
echo        或直接将本项目部署至 Netlify / GitHub Pages / Cloudflare Pages。
echo.
if /i not "%~1"=="--check" pause
popd
exit /b 1
