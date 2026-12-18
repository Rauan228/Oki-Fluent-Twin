"""Принудительное выравнивание текста по аудио: wav2vec2-base-960h (ONNX fp32, 378 МБ; int8 на GRID не распознаёт речь) + CTC Viterbi на numpy.

Нужен для разметки и как эталон времени звуков: даёт границы слов и букв. Начало и конец записи свободны
(звёздочка), поэтому отрезок может начинаться и кончаться посреди чужих слов.
  ~/oki-lipdata/venv/bin/python -I scripts/lips/align_ctc.py <clip.wav> "<текст>"   — печать
  import: align(wav_path, words) -> [{"w", "start", "end", "chars": [[буква, start, end], ...]}]
Модель: ~/oki-lipdata/models/w2v/model.onnx (huggingface.co/Xenova/wav2vec2-base-960h).
"""
import json, os, re, sys, wave

import numpy as np
import onnxruntime as ort

MODEL = os.path.expanduser("~/oki-lipdata/models/w2v")
STRIDE = 0.02  # 320 сэмплов при 16 кГц
# Штраф за кадр «вне текста»: тишину лучше объясняет blank, а чужую речь — звёздочка.
STAR_COST = 1.5
_sess = None
_vocab = None


def load():
    global _sess, _vocab
    if _sess is None:
        so = ort.SessionOptions()
        so.intra_op_num_threads = int(os.environ.get("ALIGN_THREADS", "4"))
        _sess = ort.InferenceSession(os.path.join(MODEL, "model.onnx"), so, providers=["CPUExecutionProvider"])
        _vocab = json.load(open(os.path.join(MODEL, "vocab.json")))
    return _sess, _vocab


def read_wav(path):
    with wave.open(path) as w:
        assert w.getframerate() == 16000 and w.getnchannels() == 1
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    return x


def logprobs(x):
    sess, _ = load()
    x = (x - x.mean()) / (x.std() + 1e-7)
    logits = sess.run(None, {sess.get_inputs()[0].name: x[None, :].astype(np.float32)})[0][0]
    m = logits.max(axis=1, keepdims=True)
    return logits - m - np.log(np.exp(logits - m).sum(axis=1, keepdims=True))


def align_lp(lp, words):
    """CTC Viterbi c «звёздочкой» до и после текста. Возвращает кадры (start, end) каждой буквы."""
    _, vocab = load()
    blank = vocab["<pad>"]
    sep = vocab["|"]
    toks, owner = [], []  # owner: (индекс слова, индекс буквы) или None для разделителя
    for wi, w in enumerate(words):
        letters = [c for c in w.upper() if c in vocab]
        for ci, c in enumerate(letters):
            toks.append(vocab[c])
            owner.append((wi, ci))
        if wi < len(words) - 1:
            toks.append(sep)
            owner.append(None)
    T = lp.shape[0]
    star = lp.max(axis=1)  # «любой токен» — для свободных краёв
    # Состояния: 0 — звезда до, затем blank/токен по CTC, последнее — звезда после.
    S = 2 * len(toks) + 1
    NEG = -1e9
    emit = np.full((T, S), NEG, dtype=np.float32)
    for s in range(S):
        emit[:, s] = lp[:, blank] if s % 2 == 0 else lp[:, toks[s // 2]]
    dp = np.full((T, S + 2), NEG, dtype=np.float64)  # +2 звезды: индекс 0 и S+1
    bp = np.zeros((T, S + 2), dtype=np.int32)
    dp[0, 0] = star[0] - STAR_COST
    dp[0, 1] = emit[0, 0]
    dp[0, 2] = emit[0, 1]
    for t in range(1, T):
        prev = dp[t - 1]
        dp[t, 0] = prev[0] + star[t] - STAR_COST
        bp[t, 0] = 0
        for s in range(S):
            j = s + 1
            cands = [(prev[j], j), (prev[j - 1], j - 1)]
            if s % 2 == 1 and s >= 2 and toks[s // 2] != toks[s // 2 - 1]:
                cands.append((prev[j - 2], j - 2))
            if s <= 1:
                cands.append((prev[0], 0))
            v, k = max(cands)
            dp[t, j] = v + emit[t, s]
            bp[t, j] = k
        last = S + 1
        c2 = [(prev[last], last), (prev[S], S), (prev[S - 1], S - 1)]
        v, k = max(c2)
        dp[t, last] = v + star[t] - STAR_COST
        bp[t, last] = k
    finals = [(dp[T - 1, S + 1], S + 1), (dp[T - 1, S], S), (dp[T - 1, S - 1], S - 1)]
    _, j = max(finals)
    path = [0] * T
    for t in range(T - 1, -1, -1):
        path[t] = j
        j = bp[t, j]
    spans = {}
    for t, j in enumerate(path):
        s = j - 1
        if 0 <= s < S and s % 2 == 1:
            k = s // 2
            a, b = spans.get(k, (t, t))
            spans[k] = (min(a, t), max(b, t))
    return toks, owner, spans


def align(wav_path, words):
    x = read_wav(wav_path)
    lp = logprobs(x)
    toks, owner, spans = align_lp(lp, words)
    out = [{"w": w, "chars": []} for w in words]
    for k, o in enumerate(owner):
        if o is None or k not in spans:
            continue
        a, b = spans[k]
        letter = [c for c in words[o[0]].upper() if c in load()[1]][o[1]]
        out[o[0]]["chars"].append([letter, round(a * STRIDE, 3), round((b + 1) * STRIDE, 3)])
    for w in out:
        if w["chars"]:
            w["start"] = w["chars"][0][1]
            w["end"] = w["chars"][-1][2]
    # Буквы, которые CTC «склеил» в один кадр, всё равно получают время; слова без букв — без времени.
    return out


def norm(w):
    return re.sub(r"[^A-Za-z']", "", w)


if __name__ == "__main__":
    words = [norm(w) for w in sys.argv[2].split() if norm(w)]
    for w in align(sys.argv[1], words):
        print(w.get("start"), w.get("end"), w["w"], " ".join(f"{c}:{a:.2f}-{b:.2f}" for c, a, b in w["chars"]))
