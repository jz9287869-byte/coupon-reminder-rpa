@echo off
chcp 65001 > nul
echo ==================================================
echo   优惠券批量提醒 RPA - 运行真实提醒 (限制50人/次)
echo ==================================================
echo.
echo 注意：此脚本会打开本地 Chrome 浏览器，
echo 请在弹出界面中人工输入验证码并登录，脚本在登录成功后会自动继续执行。
echo.
call npm run backend:real:50
echo.
echo 批量处理运行完毕！
echo.
pause
