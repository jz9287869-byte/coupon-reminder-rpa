#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="coupon-reminder-rpa-release.zip"
cd "$ROOT"
npm run scan:secrets
rm -f "$NAME"
zip -r "$NAME" . \
  -x "$NAME" "node_modules/*" ".git/*" ".env" "state/*" "logs/*" "data/exports/*" "data/cleaned/*" "artifacts/*" ".rpa-browser-profile/*" "*.log" ".DS_Store"
echo "release: $ROOT/$NAME"
