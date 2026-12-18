#!/usr/bin/env python3
"""Сверка ответов «виден ли язык» со слепым набором scripts/lips/tongue_pack.py.

Запуск: python3 -I scripts/lips/score_tongue.py ~/oki-lipdata/tongue-key.json spike/out/codex-tongue.json
Положительный класс — /θ ð/ (язык должен быть у зубов), отрицательный — [s t f].
GRID считается отдельно: рот там ~45 px, честный ответ — «unsure».
"""

import json
import sys
from collections import Counter

key = json.load(open(sys.argv[1]))
ans = json.load(open(sys.argv[2]))
TH = {"θ", "ð"}

for group in ("youtube", "grid"):
    rows = [(k, v) for k, v in key.items() if v["source"] == group and k in ans]
    if not rows:
        continue
    tp = fn = fp = tn = unsure = 0
    sound_ok = 0
    conf = Counter()
    for k, v in rows:
        a = ans[k]
        th = v["realized"] in TH
        if a.get("tongue") == "unsure":
            unsure += 1
        elif a.get("tongue") == "yes":
            tp, fp = (tp + 1, fp) if th else (tp, fp + 1)
        else:
            fn, tn = (fn + 1, tn) if th else (fn, tn + 1)
        guess = a.get("sound", "unsure")
        real = "th" if th else v["realized"]
        sound_ok += guess == real
        conf[(real, guess)] += 1
    pos = sum(1 for _, v in rows if v["realized"] in TH)
    neg = len(rows) - pos
    prec = tp / (tp + fp) if tp + fp else 0
    rec = tp / pos if pos else 0
    fa = fp / neg if neg else 0
    print(f"{group}: {len(rows)} пунктов (θ/ð {pos}, s/t/f {neg}), «не разглядел» {unsure}")
    print(f"  язык виден на θ/ð: {tp}/{pos} ({rec:.0%}); ложно «виден» на s/t/f: {fp}/{neg} ({fa:.0%}); точность «виден»: {prec:.0%}")
    print(f"  звук угадан: {sound_ok}/{len(rows)} ({sound_ok / len(rows):.0%})")
    print("  настоящий → ответ:", ", ".join(f"{r}→{g}: {n}" for (r, g), n in sorted(conf.items())))
missing = [k for k in key if k not in ans]
if missing:
    print(f"нет ответа: {len(missing)}")
