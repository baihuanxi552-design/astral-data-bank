@echo off
chcp 65001 >nul
setlocal

pushd "%~dp0" >nul 2>&1
if errorlevel 1 goto :dir_error

title 星穹智库 - 全量同步全部官方数据

echo ============================================================
echo   星穹智库 // 官方观测枢全库同步 (--all)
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

echo [信息] 正在全量同步全库十大板块（角色/光锥/遗器/奇物/书籍/道具/敌对物种/祝福方程/事件/成就）及全文索引...
echo [提示] 首次全量同步约需 2~3 分钟，支持断点续传，请耐心等待。
echo.
%PY_CMD% scripts\sync_wiki.py --all --refresh
if errorlevel 1 goto :sync_error

echo.
echo [完成] 全库数据同步成功！可双击 start-local.bat 浏览全量内容。
pause
popd
exit /b 0

:check_ok
echo [自检通过] update-all-data.bat 就绪，将使用 %PY_CMD% 执行 --all 全库同步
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
echo [错误] 全量同步过程中出现异常，可再次双击本脚本断点续传。
pause
popd
exit /b 1
