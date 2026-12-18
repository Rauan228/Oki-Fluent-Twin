#!/usr/bin/env python3
"""Синтетический демо-набор для «Посмотреть на примере», пока нет живой записи.

«Оригинал» — русский голос Piper читает английскую фразу в русской транслитерации (акцент w→v),
«двойник» — английский голос Piper. Голоса разные: это заглушка, интерфейс помечает её как синтетическую.
Живой набор заменяет её через кнопку DEV на экране шеринга (см. README).

Запуск: python3 scripts/make-synthetic-demo.py <venv-python-с-piper> <папка-с-голосами> public/demo
"""

import json
import math
import subprocess
import sys
import wave
from pathlib import Path

PIPER_PY, VOICES, OUT = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
OUT.mkdir(parents=True, exist_ok=True)
RATE = 22050
TMP = OUT / ".tmp"
TMP.mkdir(exist_ok=True)

WORDS = ["Wow,", "what", "a", "wonderful", "view.", "We", "were", "very", "well."]
RU = ["Вау,", "вот", "э", "вандэрфул", "вью.", "ви", "вёр", "вэри", "вэлл."]
PHONEMES = {
    "wow": ["w", "aʊ"], "what": ["w", "ʌ", "t"], "a": ["ə"], "wonderful": ["w", "ʌ", "n", "d", "ɚ", "f", "ə", "l"],
    "view": ["v", "j", "u"], "we": ["w", "i"], "were": ["w", "ɝ"], "very": ["v", "ɛ", "ɹ", "i"], "well": ["w", "ɛ", "l"],
}


def synth(voice: str, text: str, path: Path, length_scale=1.0) -> None:
    code = (
        "import sys,wave\nfrom piper import PiperVoice, SynthesisConfig\n"
        "v=PiperVoice.load(sys.argv[1])\n"
        "with wave.open(sys.argv[3],'wb') as w: v.synthesize_wav(sys.argv[2], w, syn_config=SynthesisConfig(length_scale=float(sys.argv[4])))"
    )
    subprocess.run([PIPER_PY, "-c", code, str(VOICES / f"{voice}.onnx"), text, str(path), str(length_scale)], check=True)


def read(path: Path) -> bytes:
    with wave.open(str(path)) as w:
        assert w.getframerate() == RATE, w.getframerate()
        return w.readframes(w.getnframes())


def trim(pcm: bytes, thr=500) -> bytes:
    import array

    a = array.array("h", pcm)
    idx = [i for i, v in enumerate(a) if abs(v) > thr]
    if not idx:
        return pcm
    return a[max(0, idx[0] - 200) : idx[-1] + 400].tobytes()


def write(path: Path, pcm: bytes) -> None:
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm)


# «Оригинал» по словам — точные тайминги слов.
lead, gap = 0.6, 0.12
pcm = b"\x00\x00" * int(lead * RATE)
timings = []
for i, ru in enumerate(RU):
    p = TMP / f"o{i}.wav"
    synth("ru_RU-dmitri-medium", ru, p, 1.05)
    seg = trim(read(p))
    start = len(pcm) / 2 / RATE
    pcm += seg
    timings.append((start, len(pcm) / 2 / RATE))
    pause = 0.35 if WORDS[i].endswith(".") else gap
    pcm += b"\x00\x00" * int(pause * RATE)
pcm += b"\x00\x00" * int(0.5 * RATE)
duration = len(pcm) / 2 / RATE
write(OUT / "original.wav", pcm)

# «Двойник» целиком; тайминги — пропорционально длительностям отдельных слов.
synth("en_US-ryan-high", " ".join(WORDS), TMP / "twin.wav")
twin = read(TMP / "twin.wav")
write(OUT / "twin.wav", twin)
synth("en_US-ryan-high", "Wow.", TMP / "word.wav")
write(OUT / "word-wow.wav", trim(read(TMP / "word.wav")) + b"\x00\x00" * int(0.3 * RATE))
tw_dur = len(twin) / 2 / RATE
lens = [b - a for a, b in timings]
scale = (tw_dur - 0.5) / (sum(lens) + 0.1 * len(lens))
t = 0.25
twin_words = []
for w, l in zip(WORDS, lens):
    twin_words.append({"text": w, "score": 96, "start": round(t, 3), "end": round(t + l * scale, 3), "phonemes": []})
    t += (l + 0.1) * scale


def word_result(word: str, start: float, end: float) -> dict:
    key = word.lower().strip(",.")
    ph = PHONEMES[key]
    step = (end - start) / len(ph)
    phs = []
    for j, ipa in enumerate(ph):
        bad = ipa == "w"
        phs.append({
            "ipa": ipa,
            "score": 31 + j * 3 if bad else 86 + (j * 7 + len(key)) % 11,
            "start": round(start + j * step, 3),
            "end": round(start + (j + 1) * step, 3),
            **({"heard": "v"} if bad else {}),
        })
    return {"text": word, "score": round(sum(p["score"] for p in phs) / len(phs)), "start": round(start, 3), "end": round(end, 3), "phonemes": phs}


words = [word_result(w, a, b) for w, (a, b) in zip(WORDS, timings)]
acc = round(sum(w["score"] for w in words) / len(words))

# Сетка губ на мордочке кота: эллипс вокруг рта, раскрытие следует за речью.
CX, CY, RX = 0.682, 0.735, 0.05


def lips(open_: float, round_: float) -> list:
    pts = []
    rx = RX * (1 - 0.35 * round_)
    for k in range(20):
        th = math.pi - k * math.pi / 10 if k <= 10 else -(k - 10) * math.pi / 10
        pts += [round(CX + rx * math.cos(th), 4), round(CY + (0.018 + 0.03 * open_) * math.sin(th), 4)]
    for k in range(20):
        th = math.pi - k * math.pi / 10 if k <= 10 else -(k - 10) * math.pi / 10
        pts += [round(CX + rx * 0.7 * math.cos(th), 4), round(CY + (0.006 + 0.022 * open_) * math.sin(th), 4)]
    return pts


frames = []
fps = 24
for n in range(int(duration * fps)):
    tt = n / fps
    speaking = next((w for w in words if w["start"] <= tt <= w["end"]), None)
    ph = next((p for p in (speaking or {"phonemes": []})["phonemes"] if p["start"] <= tt <= p["end"]), None)
    open_ = 0.0 if not speaking else 0.35 + 0.45 * abs(math.sin(tt * 9))
    roll_lower = 0.42 if ph and ph["ipa"] == "w" else 0.05  # на /w/ губа у зубов → вердикт «вышло /v/»
    pucker = 0.08 if ph and ph["ipa"] == "w" else 0.12
    frames.append({
        "t": round(tt, 3),
        "bs": {"jawOpen": round(open_ * 0.6, 3), "mouthPucker": pucker, "mouthFunnel": 0.05, "mouthRollLower": roll_lower},
        "lips": lips(open_, 0.0),
    })

# Видео: мордочка кота из макета + звук «оригинала».
still = TMP / "still.png"
# Кот с левой плитки макета 06-twin: без запечённой сетки и цифр отсчёта.
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "docs/design/06-twin.png", "-vf", "crop=340:408:58:452", str(still)], check=True, stdin=subprocess.DEVNULL)
# Последовательность кадров из симлинков на один PNG; x264 в один поток — многопоточный с аудио у ffmpeg 9 зависал.
frames_dir = TMP / "frames"
frames_dir.mkdir(exist_ok=True)
for n in range(int(duration * 24) + 1):
    (frames_dir / f"f{n:05d}.png").symlink_to(still.resolve())
subprocess.run(
    ["ffmpeg", "-v", "error", "-y", "-nostdin", "-framerate", "24", "-i", str(frames_dir / "f%05d.png"), "-i", str(OUT / "original.wav"),
     "-vf", "scale=600:720,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-threads", "1",
     "-c:a", "aac", "-shortest", "-movflags", "+faststart", str(OUT / "original.mp4")],
    check=True,
    stdin=subprocess.DEVNULL,
    timeout=120,
)
(OUT / "original.wav").unlink()

manifest = {
    "phraseId": "wv",
    "video": "original.mp4",
    "mime": "video/mp4",
    "duration": round(duration, 3),
    "frames": frames,
    "assessment": {"words": words, "overall": {"pron": acc - 4, "accuracy": acc, "fluency": 74, "completeness": 100}},
    "accentDna": {"regions": [{"name": "Россия", "pct": 70}, {"name": "Казахстан", "pct": 30}], "enemy": "/w/", "joke": "Губы любят /v/."},
    "twin": {"audio": "twin.wav", "words": twin_words, "score": 96},
    "coach": [{"sound": 48, "lips": 40, "close": 46}, {"sound": 71, "lips": 63, "close": 69}, {"sound": 84, "lips": 76, "close": 82}],
    "langs": [],
    "synthetic": "Синтетический пример: озвучено синтезатором Piper, голоса «до» и «после» разные. Живой пример запишем после подключения ключей.",
}
(OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False))
import shutil

shutil.rmtree(TMP)
print("ok", OUT, round(duration, 2), "s")
