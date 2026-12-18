#!/usr/bin/env python3
"""Мониторинг Oki Fluent Twin на VPS. Cron раз в 5 минут (deploy/install.sh ставит /etc/cron.d/oki-fluent-twin).

Проверяет:
- живость: /api/health через nginx и TLS, и фронт на Vercel;
- ошибки 5xx и отказы 429 в /var/log/nginx/oki.access.log с прошлого запуска;
- расходы: OpenAI — по строкам «[cost]» в логе pm2, WaveSpeed — по изменению баланса (раз в час);
- утренний отчёт за вчера в 09:00.

Тревоги и отчёт уходят в Telegram, если в /opt/oki-fluent-twin/.env.monitor заданы TELEGRAM_BOT_TOKEN и
TELEGRAM_CHAT_ID; иначе только в лог. Одна и та же тревога повторяется не чаще раза в час.
Только стандартная библиотека Python.
"""

import json
import os
import re
import sys
import time
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path

REPO = Path(os.environ.get("OKI_REPO", "/opt/oki-fluent-twin"))
STATE = Path(os.environ.get("OKI_MONITOR_STATE", "/var/lib/oki-monitor/state.json"))
ACCESS_LOG = Path("/var/log/nginx/oki.access.log")
PM2_LOG = Path("/root/.pm2/logs/oki-fluent-twin-out.log")
API = "https://oki.178.88.115.213.sslip.io"
FRONT = "https://oki-fluent-twin.vercel.app"
DAILY_USD_ALERT = float(os.environ.get("OKI_DAILY_USD_ALERT", "3"))
WAVESPEED_LOW = float(os.environ.get("OKI_WAVESPEED_LOW", "3"))
ERRORS_ALERT = 3  # 5xx за 5 минут


def env_file(path: Path) -> dict:
    out = {}
    if path.exists():
        for line in path.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip('"')
    return out


SECRETS = {**env_file(REPO / ".env.local"), **env_file(REPO / ".env.monitor")}


def http(url: str, headers: dict | None = None, data: bytes | None = None, timeout=15):
    req = urllib.request.Request(url, data=data, headers=headers or {})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read()


def notify(state: dict, key: str, text: str, every=3600):
    """Тревога с подавлением повторов: один ключ — не чаще раза в every секунд."""
    last = state.setdefault("sent", {}).get(key, 0)
    if time.time() - last < every:
        return
    state["sent"][key] = time.time()
    print(f"{datetime.now():%F %T} ALERT {key}: {text}")
    token, chat = SECRETS.get("TELEGRAM_BOT_TOKEN"), SECRETS.get("TELEGRAM_CHAT_ID")
    if token and chat:
        body = json.dumps({"chat_id": chat, "text": f"Oki Fluent Twin: {text}"}).encode()
        try:
            http(f"https://api.telegram.org/bot{token}/sendMessage", {"Content-Type": "application/json"}, body)
        except Exception as e:  # noqa: BLE001 — монитор не должен падать из-за Telegram
            print(f"telegram: {e}")


def check_alive(state: dict):
    for name, url in (("api", f"{API}/api/health"), ("front", f"{FRONT}/")):
        try:
            status, _ = http(url)
            ok = status == 200
        except Exception as e:  # noqa: BLE001
            ok, status = False, str(e)[:80]
        if not ok:
            notify(state, f"down-{name}", f"{url} не отвечает ({status})", every=900)
        elif state.get("sent", {}).pop(f"down-{name}", None):
            notify(state, f"up-{name}", f"{url} снова работает", every=0)


LINE = re.compile(r'"(?P<method>\S+) (?P<path>\S+) [^"]*" (?P<status>\d{3}) ')


def scan_access(state: dict):
    """Новые строки access.log с прошлого запуска; при ротации файла начинаем сначала."""
    if not ACCESS_LOG.exists():
        return
    st = ACCESS_LOG.stat()
    pos = state.get("access_pos", 0)
    if state.get("access_inode") != st.st_ino or pos > st.st_size:
        pos = 0
    errors, limited, requests = [], 0, 0
    with ACCESS_LOG.open("rb") as f:
        f.seek(pos)
        for raw in f:
            m = LINE.search(raw.decode("utf-8", "replace"))
            if not m:
                continue
            requests += 1
            code = int(m["status"])
            if code >= 500:
                errors.append(f"{code} {m['method']} {m['path'].split('?')[0]}")
            elif code == 429:
                limited += 1
        state["access_pos"], state["access_inode"] = f.tell(), st.st_ino
    day = state.setdefault("days", {}).setdefault(date.today().isoformat(), {"requests": 0, "5xx": 0, "429": 0})
    day["requests"] += requests
    day["5xx"] += len(errors)
    day["429"] += limited
    if len(errors) >= ERRORS_ALERT:
        notify(state, "5xx", f"{len(errors)} ошибок 5xx за 5 минут, например: {'; '.join(errors[:3])}", every=1800)


def openai_spent(day: date) -> float:
    """Сумма «[cost]» за день по логу pm2 (строки начинаются с даты: log_date_format в ecosystem)."""
    total = 0.0
    prefix = day.isoformat()
    for path in sorted(PM2_LOG.parent.glob(PM2_LOG.name + "*")):
        try:
            for line in path.open(errors="replace"):
                if line.startswith(prefix) and "[cost] " in line:
                    usd = json.loads(line.split("[cost] ", 1)[1]).get("usd")
                    total += usd or 0
        except (OSError, ValueError):
            continue
    return total


def wavespeed_balance() -> float | None:
    key = SECRETS.get("WAVESPEED_API_KEY")
    if not key:
        return None
    _, body = http("https://api.wavespeed.ai/api/v3/balance", {"Authorization": f"Bearer {key}"})
    data = json.loads(body).get("data", {})
    return float(data.get("balance")) if isinstance(data, dict) and data.get("balance") is not None else None


def check_spend(state: dict):
    today = date.today().isoformat()
    spent = openai_spent(date.today())
    state.setdefault("days", {}).setdefault(today, {})["openai"] = round(spent, 4)
    if spent > DAILY_USD_ALERT:
        notify(state, f"openai-{today}", f"OpenAI сегодня уже ≈ ${spent:.2f} (порог ${DAILY_USD_ALERT:.0f})", every=6 * 3600)

    if time.time() - state.get("ws_checked", 0) < 3600:
        return
    state["ws_checked"] = time.time()
    try:
        bal = wavespeed_balance()
    except Exception as e:  # noqa: BLE001
        print(f"wavespeed: {e}")
        return
    if bal is None:
        return
    start = state.setdefault("ws_day_start", {})
    start.setdefault(today, bal)
    state["days"][today]["wavespeed"] = round(start[today] - bal, 4)
    state["ws_balance"] = bal
    if bal < WAVESPEED_LOW:
        notify(state, "ws-low", f"на WaveSpeed осталось ${bal:.2f}", every=12 * 3600)


def morning_report(state: dict):
    now = datetime.now()
    yesterday = (now - timedelta(days=1)).date().isoformat()
    if now.hour != 9 or state.get("reported") == yesterday:
        return
    state["reported"] = yesterday
    d = state.get("days", {}).get(yesterday, {})
    if not d:
        return
    d["openai"] = round(openai_spent((now - timedelta(days=1)).date()), 4)
    text = (
        f"за {yesterday}: запросов {d.get('requests', 0)}, 5xx {d.get('5xx', 0)}, 429 {d.get('429', 0)}, "
        f"OpenAI ≈ ${d.get('openai', 0):.2f}, WaveSpeed ≈ ${d.get('wavespeed', 0):.2f}, "
        f"баланс WaveSpeed ${state.get('ws_balance', 0):.2f}"
    )
    notify(state, f"report-{yesterday}", text, every=0)


def main():
    STATE.parent.mkdir(parents=True, exist_ok=True)
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    for step in (check_alive, scan_access, check_spend, morning_report):
        try:
            step(state)
        except Exception as e:  # noqa: BLE001 — один сломанный шаг не должен глушить остальные
            print(f"{datetime.now():%F %T} {step.__name__}: {e}", file=sys.stderr)
    keep = {(date.today() - timedelta(days=i)).isoformat() for i in range(14)}
    state["days"] = {k: v for k, v in state.get("days", {}).items() if k in keep}
    state["ws_day_start"] = {k: v for k, v in state.get("ws_day_start", {}).items() if k in keep}
    STATE.write_text(json.dumps(state))


if __name__ == "__main__":
    main()
