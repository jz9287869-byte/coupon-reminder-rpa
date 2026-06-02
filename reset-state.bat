@echo off
chcp 65001 > nul
echo ==================================================
echo   优惠券批量提醒 RPA - 重置状态文件 (清空发送记忆)
echo ==================================================
echo.
echo 警告：这会清空本地所有“已成功提醒”的记录。
echo 重置后，下一次运行脚本将会“从头开始”重新匹配所有未使用用户（可能会重复提醒之前发送成功的人）。
echo.
set /p choice=您确定要重置状态，并从头开始提醒吗？(请输入 Y 确认，输入 N 取消): 
if /i "%choice%"=="Y" (
    if exist state\run_state.json (
        del /f /q state\run_state.json
        echo.
        echo [OK] 发送状态已被清空！下一次运行将从头开始处理。
    ) else (
        echo.
        echo 本地暂无发送状态文件，无需清理。
    )
) else (
    echo.
    echo 操作已取消，未做任何修改。
)
echo.
pause
