#!/usr/bin/env python3
"""Ролик для лендинга, вкладка «Запись» (MotionLab): Oki снимает себя на телефон и говорит фразу.

Иллюстрация public/img/landing/lab-rec.webp → 2.5D-сцена (scripts/cat3d/build_lab.py) с 3D-ртом, губы идут по таймингам
двойника из демо-набора (scripts/cat3d/timings.json — чистый /w/ трубочкой читается лучше). Голова слегка кивает,
телефон покачивается. На экране телефона — «фронталка»: тот же кот из того же кадра, зеркально, и плашка REC с таймером
(scripts/cat3d/compose_lab.py, rec_badge.mjs); они едут с экраном вместе. Нужен node с playwright-core (PLAYWRIGHT_CORE=путь).
Петля 6,5 с без шва: на краях покой, все колебания укладываются в петлю целое число раз. Без звука.

Запуск из корня репозитория (нужны blender и ffmpeg в PATH):
  python3 scripts/make-lab-rec.py [--work <папка-для-кадров>]
Пишет public/img/landing/lab-rec.mp4, lab-rec.webm (если заметно меньше), lab-rec-poster.webp
и печатает тайминги слов для MotionLab.tsx (REC_WORDS).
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
CAT3D = ROOT / "scripts" / "cat3d"
OUT = ROOT / "public" / "img" / "landing"
sys.path.insert(0, str(CAT3D))
sys.dont_write_bytecode = True
from coartic import segments, weights  # noqa: E402

FPS = 24
LOOP = 6.5  # с: таймер REC доходит до 00:06
LEAD = 0.03

args = sys.argv[1:]
work = Path(args[args.index("--work") + 1]) if "--work" in args else Path(tempfile.mkdtemp(prefix="lab-rec-"))
work.mkdir(parents=True, exist_ok=True)

NV_EGL = Path("/usr/share/glvnd/egl_vendor.d/10_nvidia.json")
GPU_ENV = {"__NV_PRIME_RENDER_OFFLOAD": "1", "__GLX_VENDOR_LIBRARY_NAME": "nvidia", "__EGL_VENDOR_LIBRARY_FILENAMES": str(NV_EGL)} if NV_EGL.exists() else {}


def run(cmd):
    print("$", " ".join(str(c) for c in cmd)[:200], flush=True)
    env = {**os.environ, **GPU_ENV} if str(cmd[0]) == "blender" else None
    subprocess.run([str(c) for c in cmd], check=True, stdin=subprocess.DEVNULL, env=env)


words = json.loads((CAT3D / "timings.json").read_text())["twin"]
segs = segments(words, LOOP)
speech = [(w["start"], w["end"]) for w in words]
deg = math.radians
frames = []
for n in range(round(LOOP * FPS)):
    t = n / FPS
    ph = 2 * math.pi * t / LOOP  # одна петля — один оборот: шва нет
    talk = max(math.exp(-((max(0.0, abs(t - (a + b) / 2) - (b - a) / 2) / 0.15) ** 2)) for a, b in speech)
    frames.append({
        "w": weights(segs, t + LEAD),
        # Кивок, наклон к плечу, поворот — как наклон Oki в первом экране, плюс лёгкий кивок в такт речи.
        "head": [round(v, 5) for v in (
            deg(1.2) * math.sin(2 * ph) + deg(0.8) * talk * math.sin(11 * ph),
            deg(2.2) * math.sin(ph + 0.5),
            deg(2.4) * math.sin(ph + 2.0),
        )],
        "bob": round(0.006 * talk * math.sin(11 * ph + 0.6), 5),
        # Телефон в вытянутой лапе чуть покачивается.
        "phone": [round(deg(0.6) * math.sin(ph + 1.0), 5), round(deg(1.4) * math.sin(2 * ph + 1.0), 5), 0.0],
    })
(work / "lab.json").write_text(json.dumps({"fps": FPS, "frames": frames}))

src = work / "lab-rec.png"
run(["ffmpeg", "-v", "error", "-y", "-i", OUT / "lab-rec.webp", src])
blend = work / "lab.blend"
run(["blender", "-b", "--factory-startup", "-P", CAT3D / "build_lab.py", "--", src, blend, work / "plates"])
shutil.rmtree(work / "frames", ignore_errors=True)
shutil.rmtree(work / "composed", ignore_errors=True)
run(["blender", "-b", blend, "-P", CAT3D / "render_cat.py", "--", work / "lab.json", work / "frames"])

# Плашки REC (прозрачные PNG размером с экран) — их compose_lab.py проецирует в экран вместе с «фронталкой».
run(["node", CAT3D / "rec_badge.mjs", work / "badges", 7])
run(["blender", "-b", "--factory-startup", "-P", CAT3D / "compose_lab.py", "--", work / "frames", work / "composed", work / "badges", FPS])

seq = work / "composed" / "f%04d.png"
mp4, webm, poster = OUT / "lab-rec.mp4", OUT / "lab-rec.webm", OUT / "lab-rec-poster.webp"
run(["ffmpeg", "-v", "error", "-y", "-framerate", FPS, "-i", seq, "-an", "-c:v", "libx264", "-preset", "veryslow", "-crf", "27",
     "-tune", "animation", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4])
tmp_webm = work / "lab-rec.webm"
run(["ffmpeg", "-v", "error", "-y", "-framerate", FPS, "-i", seq, "-an", "-c:v", "libvpx-vp9", "-crf", "38", "-b:v", "0",
     "-row-mt", "1", "-deadline", "good", "-cpu-used", "2", "-pix_fmt", "yuv420p", tmp_webm])
# WebM оставляем, только если он заметно меньше MP4 (иначе лишний запрос не нужен).
if tmp_webm.stat().st_size < 0.8 * mp4.stat().st_size:
    shutil.copy(tmp_webm, webm)
elif webm.exists():
    webm.unlink()
run(["ffmpeg", "-v", "error", "-y", "-i", work / "composed" / "f0000.png", "-c:v", "libwebp", "-quality", "78", poster])

for f in (mp4, webm, poster):
    if f.exists():
        print(f"{f.name}: {f.stat().st_size // 1024} КБ")
print("REC_WORDS =", json.dumps([[w["text"], w["start"], w["end"]] for w in words], ensure_ascii=False))
