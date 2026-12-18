#!/usr/bin/env bash
# Разовая (и повторяемая) настройка VPS: nginx, мониторинг по cron. Затем релиз — deploy/deploy.sh.
# Запуск: bash deploy/install.sh (из /opt/oki-fluent-twin, root).
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)

install -m 644 "$REPO/deploy/nginx/oki-fluent-twin.conf" /etc/nginx/sites-available/oki-fluent-twin
install -m 644 "$REPO/deploy/nginx/oki-api-proxy.conf" /etc/nginx/snippets/oki-api-proxy.conf
ln -sfn /etc/nginx/sites-available/oki-fluent-twin /etc/nginx/sites-enabled/oki-fluent-twin
nginx -t
systemctl reload nginx

cat > /etc/cron.d/oki-fluent-twin <<CRON
# Мониторинг Oki Fluent Twin (deploy/monitor.py), лог — /var/log/oki-monitor.log
*/5 * * * * root /usr/bin/python3 $REPO/deploy/monitor.py >> /var/log/oki-monitor.log 2>&1
CRON
chmod 644 /etc/cron.d/oki-fluent-twin

# Лог монитора ротируется вместе с остальными.
cat > /etc/logrotate.d/oki-monitor <<'ROT'
/var/log/oki-monitor.log {
    weekly
    rotate 4
    missingok
    notifempty
    compress
}
ROT
echo "nginx и мониторинг настроены. Telegram: TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID в $REPO/.env.monitor"
