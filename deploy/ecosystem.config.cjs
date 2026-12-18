// pm2 start deploy/ecosystem.config.cjs — Next.js на 127.0.0.1:3130 за nginx. Ключи в .env.local рядом с проектом.
module.exports = {
  apps: [
    {
      name: "oki-fluent-twin",
      cwd: __dirname + "/..",
      script: "node_modules/next/dist/bin/next",
      args: "start -H 127.0.0.1 -p 3130",
      env: { NODE_ENV: "production" },
      max_memory_restart: "700M",
    },
  ],
};
