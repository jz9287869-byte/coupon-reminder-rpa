#!/usr/bin/env bash
set -euo pipefail
npm install
npm run install:browsers
[ -f .env ] || cp .env.example .env
echo "安装完成：请编辑 .env 后运行 bash scripts/start.sh dry-run 或 run"
