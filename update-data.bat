@echo off
chcp 65001 >nul
setlocal

pushd "%~dp0" >nul 2>&1
if errorlevel 1 goto :dir_error

title 星穹智库 - 快速更新官方数据

echo ============================================================
echo   星穹智库 // 官方观测枢快速数据同步
echo ============================================================
echo.

set "PY_CMD="
where python >nul 2>&1
if not errorlevel 1 set "PY_CMD=python"
if not defined PY_CMD (
    where py >nul 2>&1
    if not errorlevel 1 set "PY_CMD=py -3"
)

if not defined PY_CMD goto :no_python

if /i "%~1"=="--check" goto :check_ok

echo [信息] 正在增量同步全量角色/光锥/遗器/奇物/敌对物种/祝福方程及首批书籍/道具/成就与全文索引...
echo.
%PY_CMD% scripts\sync_wiki.py --refresh
if errorlevel 1 goto :sync_error

echo.
echo [完成] 数据更新成功！可双击 start-local.bat 预览最新内容。
pause
popd
exit /b 0

:check_ok
echo [自检通过] update-data.bat 就绪，将使用 %PY_CMD% 同步 scripts\sync_wiki.py
popd
exit /b 0

:dir_error
echo [错误] 无法切换到脚本所在目录。
pause
exit /b 1

:no_python
echo [错误] 未检测到 Python 3，请先安装 Python 3 后再双击运行。
if /i not "%~1"=="--check" pause
popd
exit /b 1

:sync_error
echo.
echo [错误] 同步过程中出现异常，请检查网络连接后重试。
pause
popd
exit /b 1
