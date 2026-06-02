# 优惠券提醒自动化 RPA

本项目用于本地执行优惠券提醒自动化：读取/导出优惠券数据，清洗并筛选“未使用”用户，每天按固定数量批量提醒，并通过本地状态文件保证第二天续跑不重复。

## 当前状态

- 已完成：项目骨架、清洗、未使用筛选、每日限量、已处理状态落盘、dry-run 续跑验证、脱敏扫描、安装/启动/打包脚本。
- 待实测：后台图像验证码登录、优惠券列表筛选、导出按钮、提醒按钮 selector。真实页面动作需要进入后台后补齐，不能在未实测前伪造成功。

## 安装

```bash
npm install
npm run install:browsers
cp .env.example .env
```

然后编辑 `.env`，填入后台地址、账号、密码和每日处理数量。`.env` 已被 `.gitignore` 排除，不能提交。

## 一键启动

```bash
bash scripts/start.sh dry-run
bash scripts/start.sh run
```

## 常用命令

```bash
npm run self-check              # 检查目录/配置
npm run dry-run                 # 使用样例数据验证清洗、限量、续跑
node src/index.js dry-run --source data/exports/coupons.csv --limit 100
npm run scan:secrets            # 发布前脱敏扫描
npm run package:release         # 生成 release zip，不包含 .env/data/state/logs/node_modules
```

## 续跑机制

唯一键：`user_id|phone|coupon_id`。

每条提醒成功后立即写入 `state/run_state.json` 的 `processed`，下一次运行会用待处理名单减去 `processed`，因此不会重复提醒。失败项写入 `failed`，不会阻塞其他条目。

## 下周一/日常运行方式

保持每次只处理 50 条、每 10 条一分片：

```bash
cd /path/to/coupon-reminder-rpa
npm run backend:real:50
```

运行逻辑：自动打开后台/读取登录态，自动导出“未使用”优惠券，自动跳过 `state/run_state.json` 里已成功提醒的记录，只处理下一批 50 条。成功后写入 `processed`，失败写入 `failed` 并中断，避免重复提醒。

如果登录态过期，Chrome 会停在登录页，需要人工输入一次图像验证码并登录；登录后脚本会继续执行。若当天要处理多批，每跑完一批先查看日志和状态，再执行下一次。

## 发布注意

GitHub 只提交源码、配置模板、脚本和文档；不要提交 `.env`、导出数据、清洗数据、日志、状态文件、真实账号密码、Cookie、Token、用户明细。


## 真实后台实测结果

已用本机 Chrome + Playwright 验证登录页、人工验证码登录、后台首页、优惠券列表、优惠券领取记录、导出列表。详见 `docs/真实后台实测报告.md`。

安全说明：`批量提醒` 会触发真实用户消息，默认不自动点击。需要真实执行 100 人提醒前，必须确认执行范围。
