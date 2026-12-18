// pm2 — Next.js на 127.0.0.1:3130 за nginx. Рабочая папка — ссылка на текущий релиз (deploy/deploy.sh),
// поэтому перезапуск подхватывает новую сборку, а старая остаётся для отката. Ключи в .env.local релиза.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const cwd = process.env.OKI_CURRENT || "/opt/oki-fluent-twin-current";
let version = "unknown";
try {
  version = readFileSync(join(cwd, "VERSION"), "utf8").trim();
} catch {}

module.exports = {
  apps: [
    {
      name: "oki-fluent-twin",
      cwd,
      script: "node_modules/next/dist/bin/next",
      args: "start -H 127.0.0.1 -p 3130",
      env: { NODE_ENV: "production", APP_VERSION: version },
      max_memory_restart: "700M",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },
  ],
};
