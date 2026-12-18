#!/usr/bin/env python3
"""Демо-набор «Смотреть пример»: говорящий кот Oki с нашей иллюстрации и 3D-ртом.

Звук не трогаем: audio из public/demo/original.mp4 и public/demo/twin.wav остаётся как есть
(twin.wav — клон голоса «оригинала», делает scripts/make-demo-twin.mts).
1. Пофонемные тайминги — scripts/cat3d/timings.json (пересчёт: --align <python-с-piper> <папка-голосов>).
2. Фонемы → виземы с плавной коартикуляцией (доминантные функции Коэна — Массаро), 24 кадра/с;
   лёгкие повороты головы на 2–3° и покачивание в такт речи.
3. Blender: 2.5D-кот из docs/design/03b-record-review.png (scripts/cat3d/build_cat.py, plates.py, mouth.py)
   и рендер обеих дорожек (scripts/cat3d/render_cat.py).
   «Оригинал» говорит с акцентом (на каждом /w/ нижняя губа к зубам, как /v/ в звуке), двойник — чисто (губы трубочкой).
4. ffmpeg: original.mp4 (старый звук копируется без перекодирования) и twin.mp4 (звук twin.wav).
5. Манифест: frames[].lips/bs — проекция вершин губ и замеры геометрии модели в каждом кадре «оригинала»,
   уточнённые тайминги фонем, twin.words, twinVideo и пометка synthetic.

Запуск из корня репозитория (нужны blender и ffmpeg в PATH):
  python3 scripts/make-cat-demo.py [--work <папка-для-кадров>] [--align <python> <голоса>]
После перегенерации звука (make-synthetic-demo.py) тайминги устарели — запускать с --align.
"""

import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEMO = ROOT / "public" / "demo"
CAT3D = ROOT / "scripts" / "cat3d"
TIMINGS = CAT3D / "timings.json"
SOURCE = ROOT / "docs" / "design" / "03b-record-review.png"  # иллюстрация: кот анфас с лапками
FPS = 24
LEAD = 0.03  # губы чуть опережают звук, как у живой речи

args = sys.argv[1:]
work = Path(args[args.index("--work") + 1]) if "--work" in args else Path(tempfile.mkdtemp(prefix="cat3d-"))
work.mkdir(parents=True, exist_ok=True)


# На ноутбуке с двумя GPU Blender без подсказки рендерит на встроенной (в 60 раз медленнее) — просим NVIDIA.
NV_EGL = Path("/usr/share/glvnd/egl_vendor.d/10_nvidia.json")
GPU_ENV = {"__NV_PRIME_RENDER_OFFLOAD": "1", "__GLX_VENDOR_LIBRARY_NAME": "nvidia", "__EGL_VENDOR_LIBRARY_FILENAMES": str(NV_EGL)} if NV_EGL.exists() else {}


def run(cmd, **kw):
    print("$", " ".join(str(c) for c in cmd)[:200], flush=True)
    env = {**os.environ, **GPU_ENV} if str(cmd[0]) == "blender" else None
    subprocess.run([str(c) for c in cmd], check=True, stdin=subprocess.DEVNULL, env=env, **kw)


if "--align" in args:
    i = args.index("--align")
    run([args[i + 1], CAT3D / "align.py", args[i + 2], DEMO, TIMINGS])

timings = json.loads(TIMINGS.read_text())
manifest = json.loads((DEMO / "manifest.json").read_text())

# --- Фонемы → виземы ---

# Целевая поза: доли визем (остаток до 1 — покой). Русские звуки «оригинала» и английские двойника в одной таблице.
TARGET = {
    "v": {"FV": 1}, "f": {"FV": 1},
    "w": {"W": 1}, "u": {"W": 1}, "ʊ": {"W": 0.7, "O": 0.3},
    "ɑ": {"A": 1}, "a": {"A": 1}, "ʌ": {"A": 0.75, "E": 0.25}, "ɐ": {"A": 0.5, "E": 0.2}, "ə": {"A": 0.4, "E": 0.3},
    "o": {"O": 1}, "ɵ": {"O": 0.7, "R": 0.3},
    "ɛ": {"E": 0.6, "A": 0.4}, "ɪ": {"E": 0.9}, "i": {"E": 1}, "j": {"E": 0.8},
    "t": {"LTDN": 1}, "d": {"LTDN": 1}, "n": {"LTDN": 1}, "l": {"LTDN": 1}, "ɭ": {"LTDN": 1}, "r": {"LTDN": 0.8},
    "ɚ": {"R": 1}, "ɜ": {"R": 1}, "ɹ": {"R": 1},
    "s": {"SZ": 1}, "z": {"SZ": 1}, "θ": {"TH": 1}, "ð": {"TH": 1}, "m": {"MBP": 1}, "b": {"MBP": 1}, "p": {"MBP": 1},
}
# Насколько звук «держит» губы: (сила, растекание назад, вперёд). Губные — жёстко, язычные — губы берут от соседей.
DOMINANCE = {"FV": (1.6, 0.045, 0.04), "W": (1.6, 0.085, 0.045), "MBP": (1.6, 0.04, 0.04), "LTDN": (0.45, 0.04, 0.04),
             "SZ": (0.6, 0.04, 0.04), "TH": (1.0, 0.04, 0.04), "R": (0.8, 0.06, 0.05)}
VOWEL = (0.7, 0.05, 0.05)
SILENCE = (0.6, 0.06, 0.06)


def segments(words, duration):
    """Сегменты (центр, полудлительность, цель, сила, растекание) с паузами-покоем между словами."""
    segs, t = [], 0.0
    phones = [p for w in words for p in w["phones"]]
    for p in phones:
        if p["start"] - t > 0.04:
            segs.append(((t + p["start"]) / 2, (p["start"] - t) / 2, {}, *SILENCE))
        tgt = TARGET[p["p"]]
        main = max(tgt, key=tgt.get)
        dom = DOMINANCE.get(main, VOWEL)
        segs.append(((p["start"] + p["end"]) / 2, (p["end"] - p["start"]) / 2, tgt, *dom))
        t = p["end"]
    segs.append(((t + duration) / 2 + 0.2, (duration - t) / 2 + 0.2, {}, *SILENCE))
    return segs


def weights(segs, t):
    total, acc = 0.0, {}
    for c, h, tgt, alpha, pre, post in segs:
        d = abs(t - c) - 0.6 * h
        tau = pre if t < c else post
        dom = alpha * math.exp(-((max(0.0, d) / tau) ** 1.5))
        total += dom
        for k, v in tgt.items():
            acc[k] = acc.get(k, 0.0) + dom * v
    return {k: round(v / total, 4) for k, v in acc.items() if v / total > 0.002} if total else {}


def timeline(words, duration, phase=0.0):
    segs = segments(words, duration)
    speech = [(w["start"], w["end"]) for w in words]
    frames = []
    deg = math.radians
    for n in range(round(duration * FPS)):
        t = n / FPS + phase
        w = weights(segs, n / FPS + LEAD)
        talk = max([math.exp(-((max(0.0, abs(n / FPS - (a + b) / 2) - (b - a) / 2) / 0.15) ** 2)) for a, b in speech] + [0.0])
        # Кивок, наклон к плечу, поворот: медленные волны 2–3° и лёгкий кивок в такт речи.
        head = (
            deg(1.2) * math.sin(2 * math.pi * 0.31 * t) + deg(0.8) * talk * math.sin(2 * math.pi * 1.7 * t),
            deg(2.2) * math.sin(2 * math.pi * 0.21 * t + 2.0),
            deg(2.8) * math.sin(2 * math.pi * 0.16 * t + 1.0),
        )
        bob = 0.006 * talk * math.sin(2 * math.pi * 1.7 * t + 0.6)  # ±1.6 px
        frames.append({"w": w, "head": [round(v, 5) for v in head], "bob": round(bob, 5)})
    return {"fps": FPS, "frames": frames}


orig_dur = manifest["duration"]
twin_dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", DEMO / "twin.wav"],
                                capture_output=True, text=True, check=True).stdout)
(work / "orig.json").write_text(json.dumps(timeline(timings["original"], orig_dur)))
(work / "twin.json").write_text(json.dumps(timeline(timings["twin"], twin_dur, phase=1.3)))

# --- Blender ---

blend = work / "cat.blend"
run(["blender", "-b", "--factory-startup", "-P", CAT3D / "build_cat.py", "--", SOURCE, blend, work / "plates"])
for name, lips in (("orig", work / "lips.json"), ("twin", None)):
    out = work / name
    shutil.rmtree(out, ignore_errors=True)
    run(["blender", "-b", blend, "-P", CAT3D / "render_cat.py", "--", work / f"{name}.json", out, *([lips] if lips else [])])

# --- Видео ---

old = work / "original-audio.m4a"
if not old.exists():  # звук «оригинала» берём из текущего файла один раз и больше не перекодируем
    run(["ffmpeg", "-v", "error", "-y", "-i", DEMO / "original.mp4", "-vn", "-c:a", "copy", old])


def encode(frames_dir, audio, out, audio_codec):
    run(["ffmpeg", "-v", "error", "-y", "-framerate", FPS, "-i", frames_dir / "f%04d.png", "-i", audio,
         "-map", "0:v", "-map", "1:a", "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "22",
         "-r", FPS, *audio_codec, "-movflags", "+faststart", out])


encode(work / "orig", old, DEMO / "original.mp4", ["-c:a", "copy"])
encode(work / "twin", DEMO / "twin.wav", DEMO / "twin.mp4", ["-c:a", "aac", "-b:a", "96k"])

# --- Манифест ---

# Английские фонемы разбора ↔ русские звуки «оригинала» (w ← в, aʊ ← а+у, ɚ ← э+р …).
GROUPS = {"wow": [1, 2], "what": [1, 1, 1], "a": [1], "wonderful": [1, 1, 1, 1, 2, 1, 1, 1], "view": [1, 1, 1],
          "we": [1, 1], "were": [1, 2], "very": [1, 1, 1, 1], "well": [1, 1, 1]}
for w, tw in zip(manifest["assessment"]["words"], timings["original"]):
    sizes = GROUPS[w["text"].lower().strip(",.")]
    assert len(sizes) == len(w["phonemes"]) and sum(sizes) == len(tw["phones"]), w["text"]
    k = 0
    for ph, n in zip(w["phonemes"], sizes):
        ph["start"], ph["end"] = tw["phones"][k]["start"], tw["phones"][k + n - 1]["end"]
        k += n

manifest["frames"] = json.loads((work / "lips.json").read_text())
# Двойник — клон голоса «оригинала» (scripts/make-demo-twin.mts): оценки судьи оттуда.
judge_path = CAT3D / "twin-judge.json"
judge = json.loads(judge_path.read_text()) if judge_path.exists() else {}
twin_score = judge.get("score", manifest["twin"].get("score", 96))
manifest["twin"]["score"] = twin_score
if "similarity" in judge:
    manifest["twin"]["similarity"] = judge["similarity"]
manifest["twin"]["words"] = [
    {"text": w["text"], "score": twin_score, "start": w["start"], "end": w["end"], "phonemes": []} for w in timings["twin"]
]
manifest["twinVideo"] = "twin.mp4"
manifest["synthetic"] = "Пример: кот Oki, голос сгенерирован синтезатором; двойник — клон этого же голоса, как в настоящем режиме."
(DEMO / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False))
print("ok", DEMO, "work:", work)
