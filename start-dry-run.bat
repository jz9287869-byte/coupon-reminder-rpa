@echo off
chcp 65001 > nul
echo ==================================================
echo   优惠券批量提醒 RPA - 运行模拟测试 (Dry-Run)
echo ==================================================
echo.
call npm run dry-run
echo.
echo 模拟运行已完成，请检查上方的输出日志或 logs/ 文件夹。
echo.
pause
