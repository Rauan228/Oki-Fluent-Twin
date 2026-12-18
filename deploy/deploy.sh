#!/usr/bin/env bash
# Деплой на VPS без сборки поверх работающего сервера: bash deploy/deploy.sh (из /opt/oki-fluent-twin).
#   1. git pull, исходники коммита → отдельная папка релиза; node_modules — жёсткие ссылки, если lock не менялся.
#   2. Сборка там же; сервер в это время работает на старом релизе.
#   3. Ссылка current переключается, pm2 перезапускает процесс (~0,5 с), /api/health проверяется.
#   4. Health не ответил — автоматический откат на предыдущий релиз.
# Откат вручную: bash deploy/deploy.sh --rollback. Хранятся 3 последних релиза.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)
RELEASES=${OKI_RELEASES:-/opt/oki-fluent-twin-releases}
CURRENT=${OKI_CURRENT:-/opt/oki-fluent-twin-current}
export OKI_CURRENT=$CURRENT

restart() {
  # Процесс со старой рабочей папкой (до перехода на релизы) перезапуск не перенесёт — пересоздаём.
  if pm2 describe oki-fluent-twin >/dev/null 2>&1 && ! pm2 describe oki-fluent-twin | grep -q "exec cwd.*$CURRENT"; then
    pm2 delete oki-fluent-twin >/dev/null
  fi
  pm2 startOrReload "$REPO/deploy/ecosystem.config.cjs" --update-env >/dev/null
  pm2 save >/dev/null
}
# Ждём ответа именно нужной версии, а не процесса, который ещё не успел перезапуститься.
healthy() {
  for _ in $(seq 1 30); do
    curl -fsS http://127.0.0.1:3130/api/health 2>/dev/null | grep -q "\"version\":\"$1\"" && return 0
    sleep 0.5
  done
  return 1
}
switch_to() {
  ln -sfn "$1" "$CURRENT.tmp" && mv -T "$CURRENT.tmp" "$CURRENT"
  restart
}

if [ "${1:-}" = "--rollback" ]; then
  prev=$(ls -1t "$RELEASES" | grep -vx "$(basename "$(readlink -f "$CURRENT")")" | head -1)
  [ -n "$prev" ] || { echo "нет предыдущего релиза"; exit 1; }
  switch_to "$RELEASES/$prev"
  healthy "$(cat "$RELEASES/$prev/VERSION")" && echo "откат на $prev" || { echo "откат на $prev, но health не отвечает"; exit 1; }
  exit 0
fi

cd "$REPO"
git pull --ff-only
SHA=$(git rev-parse --short HEAD)
DIR="$RELEASES/$(date +%Y%m%d-%H%M%S)-$SHA"
mkdir -p "$DIR"
git archive HEAD | tar -x -C "$DIR"
ln -s "$REPO/.env.local" "$DIR/.env.local"
echo "$SHA" > "$DIR/VERSION"

if [ -d "$CURRENT/node_modules" ] && cmp -s "$CURRENT/package-lock.json" "$DIR/package-lock.json"; then
  cp -al "$CURRENT/node_modules" "$DIR/node_modules"
else
  (cd "$DIR" && npm ci --no-audit --no-fund)
fi
(cd "$DIR" && npm run build)

PREV=$(readlink -f "$CURRENT" 2>/dev/null || true)
switch_to "$DIR"
if healthy "$SHA"; then
  echo "релиз $SHA работает"
else
  echo "релиз $SHA не ответил на /api/health"
  if [ -n "$PREV" ] && [ -d "$PREV" ]; then
    switch_to "$PREV"
    echo "откат на $(basename "$PREV")"
  fi
  exit 1
fi

# Старые релизы: оставляем 3 последних.
ls -1t "$RELEASES" | tail -n +4 | while read -r old; do rm -rf "${RELEASES:?}/$old"; done
