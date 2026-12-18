#!/usr/bin/env python3
"""Слепой набор вырезок рта на /θ ð/ и их заместителях [s t f] — проверить, видит ли модель язык.

Каждый пункт — PNG 3×2: шесть кадров рта подряд вокруг звука (±100 мс), увеличено. Слово и звук не подписаны.
Ответы (что сказано на самом деле) лежат отдельно, вне проекта — чтобы проверяющий их не видел.

Запуск: python3 -I scripts/lips/tongue_pack.py ~/oki-lipdata spike/tongue ~/oki-lipdata/tongue-key.json
Нужны ffmpeg и magick. Видео и кадры в репозиторий не попадают (spike/tongue в .gitignore).
"""

import json
import random
import subprocess
import sys
from pathlib import Path

DATA, OUT, KEY = Path(sys.argv[1]).expanduser(), Path(sys.argv[2]), Path(sys.argv[3]).expanduser()
TILE = 320  # ширина одного кадра в сетке
random.seed(7)

segs = json.loads((DATA / "labels.json").read_text())["segments"]
pick = lambda src, exp, real, n: random.sample(
    [s for s in segs if s["source"] == src and s["expected"] == exp and s["realized"] == real],
    k=min(n, sum(1 for s in segs if s["source"] == src and s["expected"] == exp and s["realized"] == real)),
)
items = (
    pick("youtube", "θ", "θ", 99) + pick("youtube", "ð", "ð", 30)
    + pick("youtube", "θ", "s", 99) + pick("youtube", "θ", "t", 99) + pick("youtube", "θ", "f", 99)
    + pick("grid", "θ", "θ", 15) + pick("grid", "θ", "s", 8) + pick("grid", "θ", "t", 4) + pick("grid", "θ", "f", 3)
)
random.shuffle(items)


def mouth_box(frames, width, height):
    """Квадрат вокруг внешнего контура губ за окно, с запасом — чтобы были видны зубы и кончик носа нет."""
    xs, ys = [], []
    for f in frames:
        pts = f["lips"][:40]
        xs += pts[0::2]
        ys += pts[1::2]
    x0, x1, y0, y1 = min(xs) * width, max(xs) * width, min(ys) * height, max(ys) * height
    cx, cy, w = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * 1.6
    h = w * 0.75
    x, y = max(0, cx - w / 2), max(0, cy - h / 2)
    return int(min(w, width - x)), int(min(h, height - y)), int(x), int(y)


OUT.mkdir(parents=True, exist_ok=True)
tmp = OUT / ".tmp"
tmp.mkdir(exist_ok=True)
key, manifest = {}, []
for n, s in enumerate(items, 1):
    fid = f"m{n:03d}"
    fr = json.loads((DATA / "frames" / f"{s['clip']}.json").read_text())
    mid = (s["ref"][0] + s["ref"][1]) / 2
    win = [f for f in fr["frames"] if abs(f["t"] - mid) <= 0.1 and f.get("lips")]
    if len(win) < 4:
        continue
    w, h, x, y = mouth_box(win, fr["width"], fr["height"])
    times = [mid - 0.1 + i * 0.04 for i in range(6)]
    tiles = []
    for i, t in enumerate(times):
        p = tmp / f"{fid}_{i}.png"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-nostdin", "-ss", f"{max(0, t):.3f}", "-i", str(DATA / "clips" / f"{s['clip']}.mp4"),
             "-frames:v", "1", "-vf", f"crop={w}:{h}:{x}:{y},scale={TILE}:-2:flags=lanczos", str(p)],
            check=True,
        )
        if p.exists():  # окно у самого конца клипа — кадра может не быть
            tiles.append(str(p))
    if len(tiles) < 4:
        continue
    subprocess.run(["magick", "montage", *tiles, "-tile", "3x2", "-geometry", "+4+4", "-background", "#222", str(OUT / f"{fid}.png")], check=True)
    key[fid] = {"id": s["id"], "source": s["source"], "speaker": s["speaker"], "realized": s["realized"],
                "mouthPx": round(w / 1.6), "how": s["how"]}
    manifest.append(fid)

for p in tmp.iterdir():
    p.unlink()
tmp.rmdir()
(OUT / "items.json").write_text(json.dumps(manifest))
KEY.write_text(json.dumps(key, ensure_ascii=False, indent=1))
print(f"{len(manifest)} пунктов → {OUT}, ответы → {KEY}")
