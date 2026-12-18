"""Фонемы → веса визем с плавной коартикуляцией (доминантные функции Коэна — Массаро).

Общий модуль для scripts/make-cat-demo.py и scripts/make-lab-rec.py, отдельно не запускается.
"""

import math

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
