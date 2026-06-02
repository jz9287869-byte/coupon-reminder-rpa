#!/usr/bin/env bash
set -euo pipefail
MODE="${1:-dry-run}"
if [ "$MODE" = "run" ]; then
  npm run start
elif [ "$MODE" = "dry-run" ]; then
  npm run dry-run
else
  node src/index.js "$@"
fi
