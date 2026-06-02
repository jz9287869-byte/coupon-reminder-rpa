@echo off
chcp 65001 > nul
echo ==================================================
echo   优惠券批量提醒 RPA - Windows 依赖安装脚本
echo ==================================================
echo.
echo 正在安装 Node.js 项目依赖包，这可能需要一两分钟...
call npm install
if %errorlevel% neq 0 (
    echo [ERROR] npm install 失败，请检查是否已正确安装 Node.js！
    pause
    exit /b %errorlevel%
)

echo.
echo 正在安装 Playwright 浏览器组件...
call npm run install:browsers
if %errorlevel% neq 0 (
    echo [ERROR] 浏览器组件安装失败，请检查网络！
    pause
    exit /b %errorlevel%
)

echo.
if not exist .env (
    echo 正在创建配置文件 .env (从模版 .env.example 复制)...
    copy .env.example .env > nul
    echo 请记得打开项目根目录下的 .env 文件，修改其中的后台网址与账号密码！
) else (
    echo 配置文件 .env 已存在，跳过创建。
)

echo.
echo ==================================================
echo   安装成功！
echo   请修改好 .env 后，双击运行以下脚本：
echo   - 双击 start-dry-run.bat  - 运行安全模拟测试
echo   - 双击 start-real-50.bat  - 运行真实后台提醒(单次50条)
echo ==================================================
echo.
pause
