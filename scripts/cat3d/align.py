#!/usr/bin/env python3
"""Пофонемные тайминги демо-аудио для липсинка 3D-кота.

Piper умеет отдавать длительности фонем (include_alignments), но исходные файлы синтезированы со случайным
шумом длительностей. Поэтому синтезируем эталон тем же голосом без шума, знаем его границы фонем и переносим их
на настоящий звук через DTW по MFCC. «Оригинал» выравниваем по словам (границы слов в манифесте точные),
«двойника» — по предложениям. Двойник — клон другим голосом, поэтому для него сравниваем не MFCC, а признаки
энкодера Whisper (почти не зависят от голоса; faster-whisper small, локально, без API).

Запуск (нужны numpy, scipy, piper-tts[alignment], faster-whisper и голоса из make-synthetic-demo.py):
  <venv>/bin/python scripts/cat3d/align.py <папка-с-голосами> public/demo scripts/cat3d/timings.json
"""

import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np
from scipy.fft import dct
from piper_tts import PiperVoice, SynthesisConfig

VOICES, DEMO, OUT = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
RATE = 22050
HOP = 0.005
# Как в make-synthetic-demo.py: русская транслитерация даёт акцент w→v.
RU = ["Вау,", "вот", "э", "вандэрфул", "вью.", "ви", "вёр", "вэри", "вэлл."]
EN = "Wow, what a wonderful view. We were very well."
SKIP = {"^", "$", " ", ",", ".", "!", "?"}


def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path)) as w:
        assert w.getframerate() == RATE, w.getframerate()
        return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32)


def mfcc(a: np.ndarray) -> np.ndarray:
    a = np.append(a[0], a[1:] - 0.97 * a[:-1])
    win, hop = int(0.025 * RATE), int(HOP * RATE)
    a = np.pad(a, (win // 2, win // 2))
    n = 1 + (len(a) - win) // hop
    frames = np.stack([a[i * hop : i * hop + win] for i in range(n)]) * np.hamming(win)
    spec = np.abs(np.fft.rfft(frames, 1024)) ** 2
    mel = lambda f: 2595 * np.log10(1 + f / 700)
    imel = lambda m: 700 * (10 ** (m / 2595) - 1)
    pts = imel(np.linspace(mel(60), mel(8000), 42))
    bins = np.floor((1024 + 1) * pts / RATE).astype(int)
    fb = np.zeros((40, spec.shape[1]))
    for m in range(1, 41):
        l, c, r = bins[m - 1], bins[m], bins[m + 1]
        fb[m - 1, l:c] = (np.arange(l, c) - l) / max(1, c - l)
        fb[m - 1, c:r] = (r - np.arange(c, r)) / max(1, r - c)
    feat = dct(np.log(spec @ fb.T + 1e-6), norm="ortho")[:, 1:14]
    energy = np.log(np.sum(frames**2, axis=1) + 1e-3)[:, None]
    f = np.hstack([feat, energy * 0.5])
    return (f - f.mean(0)) / (f.std(0) + 1e-6)


def dtw_map(ref: np.ndarray, tgt: np.ndarray):
    """Возвращает функцию: время в эталоне → время в целевом звуке."""
    A, B = mfcc(ref), mfcc(tgt)
    cost = np.sqrt(((A[:, None, :] - B[None, :, :]) ** 2).sum(-1))
    n, m = cost.shape
    acc = np.full((n + 1, m + 1), np.inf)
    acc[0, 0] = 0
    for i in range(1, n + 1):
        row = cost[i - 1]
        for j in range(1, m + 1):
            acc[i, j] = row[j - 1] + min(acc[i - 1, j - 1], acc[i - 1, j] + 0.3, acc[i, j - 1] + 0.3)
    i, j, path = n, m, []
    while i > 0 and j > 0:
        path.append((i - 1, j - 1))
        k = np.argmin([acc[i - 1, j - 1], acc[i - 1, j], acc[i, j - 1]])
        i, j = (i - 1, j - 1) if k == 0 else (i - 1, j) if k == 1 else (i, j - 1)
    path = np.array(path[::-1])
    ri, tj = path[:, 0] * HOP, path[:, 1] * HOP
    return lambda t: float(np.interp(t, ri, tj))


def whisper_dtw_map(ref: np.ndarray, tgt: np.ndarray):
    """DTW по признакам энкодера Whisper (20 мс): эталон и цель — разные голоса."""
    try:
        import ctranslate2
        from faster_whisper import WhisperModel
        from scipy.signal import resample_poly
    except ImportError:
        return dtw_map(ref, tgt)
    global _WM
    if "_WM" not in globals():
        _WM = WhisperModel("small", device="cpu", compute_type="int8")

    def enc(a):
        a16 = resample_poly(a / 32768, 320, 441).astype(np.float32)
        feats = _WM.feature_extractor(np.pad(a16, (0, max(0, 16000 * 30 - len(a16)))))[:, :3000]
        out = _WM.model.encode(ctranslate2.StorageView.from_array(feats[None].astype(np.float32)), to_cpu=True)
        e = np.array(out)[0][: int(len(a16) / 16000 / 0.02) + 1]
        return e / (np.linalg.norm(e, axis=1, keepdims=True) + 1e-6)

    cost = 1 - enc(ref) @ enc(tgt).T
    n, m = cost.shape
    acc = np.full((n + 1, m + 1), np.inf)
    acc[0, 0] = 0
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            acc[i, j] = cost[i - 1, j - 1] + min(acc[i - 1, j - 1], acc[i - 1, j] + 0.05, acc[i, j - 1] + 0.05)
    i, j, path = n, m, []
    while i > 0 and j > 0:
        path.append((i - 1, j - 1))
        k = np.argmin([acc[i - 1, j - 1], acc[i - 1, j], acc[i, j - 1]])
        i, j = (i - 1, j - 1) if k == 0 else (i - 1, j) if k == 1 else (i, j - 1)
    p = np.array(path[::-1])
    return lambda t: float(np.interp(t, p[:, 0] * 0.02, p[:, 1] * 0.02))


def synth(voice: PiperVoice, text: str, length_scale=1.0):
    """Эталон без шума длительностей: звук и список (фонема, начало, конец) в секундах."""
    cfg = SynthesisConfig(noise_w_scale=0.0, length_scale=length_scale)
    audio, phones, t = [], [], 0.0
    for chunk in voice.synthesize(text, syn_config=cfg, include_alignments=True):
        audio.append(chunk.audio_int16_array.astype(np.float32))
        for al in chunk.phoneme_alignments:
            d = al.num_samples / RATE
            phones.append([al.phoneme, t, t + d])
            t += d
    return np.concatenate(audio), phones


def merge(phones):
    """Ударения и мягкость приклеиваем к соседям, паузы и пунктуацию превращаем в границы слов."""
    words, cur, pending = [], [], None
    for p, a, b in phones:
        if p in ("ˈ", "ˌ"):
            pending = a if pending is None else pending
            continue
        if p in ("ː", "ʲ") and cur:
            cur[-1][2] = b
            continue
        if p in SKIP:
            if cur:
                words.append(cur)
            cur, pending = [], None
            continue
        cur.append([p, a if pending is None else pending, b])
        pending = None
    if cur:
        words.append(cur)
    # «лл», «jj» — один звук.
    out = []
    for w in words:
        dedup = [w[0]]
        for ph in w[1:]:
            if ph[0] == dedup[-1][0]:
                dedup[-1][2] = ph[2]
            else:
                dedup.append(ph)
        out.append(dedup)
    return out


def onset(a: np.ndarray, thr=300.0) -> float:
    """Начало речи по огибающей (окна 10 мс)."""
    hop = int(0.01 * RATE)
    for i in range(0, len(a) - hop, hop):
        if np.sqrt(np.mean(a[i : i + hop] ** 2)) > thr:
            return i / RATE
    return 0.0


def trim_offset(a: np.ndarray, thr=500) -> tuple[int, int]:
    idx = np.nonzero(np.abs(a) > thr)[0]
    return max(0, idx[0] - 200), idx[-1] + 400


def r3(x: float) -> float:
    return round(x, 3)


manifest = json.loads((DEMO / "manifest.json").read_text())
result = {}

# «Оригинал»: звук из original.mp4, слова — точные границы из манифеста.
with tempfile.TemporaryDirectory() as tmp:
    wav = Path(tmp) / "orig.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-nostdin", "-i", str(DEMO / "original.mp4"), "-vn", "-ac", "1", "-ar", str(RATE), str(wav)], check=True)
    orig = read_wav(wav)
ru = PiperVoice.load(str(VOICES / "ru_RU-dmitri-medium.onnx"), include_alignments=True)
words = []
for text, w in zip(RU, manifest["assessment"]["words"]):
    ref, phones = synth(ru, text, 1.05)
    a, b = trim_offset(ref)
    ref = ref[a:b]
    phones = [[p, s - a / RATE, e - a / RATE] for p, s, e in phones]
    seg = orig[int(w["start"] * RATE) : int(w["end"] * RATE)]
    to_t = dtw_map(ref, seg)
    groups = merge(phones)
    assert len(groups) == 1, (text, groups)
    dur = w["end"] - w["start"]
    out = []
    for p, s, e in groups[0]:
        s, e = min(max(0.0, to_t(max(0.0, s))), dur), min(max(0.0, to_t(max(0.0, e))), dur)
        out.append({"p": p, "start": r3(w["start"] + s), "end": r3(w["start"] + e)})
    out[0]["start"] = r3(w["start"])
    out[-1]["end"] = r3(w["end"])
    words.append({"text": w["text"], "start": r3(w["start"]), "end": r3(w["end"]), "phones": out})
result["original"] = words

# «Двойник»: каждое предложение отдельно, тишина по краям срезана с обеих сторон —
# у клона длинные паузы (до 1,5 с между предложениями), и цельный DTW на них «плыл».
twin = read_wav(DEMO / "twin.wav")
en = PiperVoice.load(str(VOICES / "en_US-ryan-high.onnx"), include_alignments=True)
sentences = [x.strip() for x in EN.replace(". ", ".|").split("|")]


def speech_runs(a: np.ndarray, gap=0.45, thr=300.0):
    """Куски речи, разделённые паузами длиннее gap (по огибающей 10 мс)."""
    hop = int(0.01 * RATE)
    on = [np.sqrt(np.mean(a[i : i + hop] ** 2)) > thr for i in range(0, len(a) - hop, hop)]
    runs, start, last = [], None, None
    for k, v in enumerate(on):
        if v:
            if start is None:
                start = k
            elif (k - last) * 0.01 > gap:
                runs.append((start, last + 1))
                start = k
            last = k
    if start is not None:
        runs.append((start, last + 1))
    return [(a0 * hop, a1 * hop) for a0, a1 in runs]


runs = speech_runs(twin)
if len(runs) != len(sentences):  # паузы не совпали с предложениями — одним куском
    runs = [(runs[0][0], runs[-1][1])]
    sentences = [EN]
words = []
texts = EN.split()
for sent, (t0, t1) in zip(sentences, runs):
    ref, phones = synth(en, sent)
    a, b = trim_offset(ref)
    ref = ref[a:b]
    phones = [[p, s - a / RATE, e - a / RATE] for p, s, e in phones]
    to_t = whisper_dtw_map(ref, twin[t0:t1])
    base = t0 / RATE
    for gi, g in enumerate(merge(phones)):
        text = texts[len(words)]
        out = [{"p": p, "start": r3(base + max(0.0, to_t(max(0.0, s)))), "end": r3(base + to_t(max(0.0, e)))} for p, s, e in g]
        if gi == 0:
            out[0]["start"] = r3(base)  # предложение начинается с первого звука: эталонная «^» срезана
        words.append({"text": text, "start": out[0]["start"], "end": out[-1]["end"], "phones": out})
assert len(words) == 9, [w["text"] for w in words]
result["twin"] = words

OUT.write_text(json.dumps(result, ensure_ascii=False, indent=1))
for k, ws in result.items():
    print(k)
    for w in ws:
        print(f"  {w['text']:10s} {w['start']:.3f}-{w['end']:.3f} ", " ".join(f"{p['p']}@{p['start']:.2f}" for p in w["phones"]))
