#!/usr/bin/env bash
# Обновление на VPS: bash deploy/deploy.sh (из /opt/oki-fluent-twin).
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
npm ci
npm run build
pm2 startOrReload deploy/ecosystem.config.cjs --update-env
pm2 save
