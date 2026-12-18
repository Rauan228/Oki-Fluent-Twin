"""Собирает разметку стенда губ: scripts/lips/labels.json (и копию в ~/oki-lipdata/labels.json).

  ~/oki-lipdata/venv/bin/python -I scripts/lips/make_labels.py

GRID — носители читают по сценарию, поэтому все /w v θ/ правильные. Ошибки-«заместители» (proxy) берём из тех же
записей: [v] на месте /w/ артикуляционно и есть ошибка w→v, [w] на месте /v/ — v→w, [s t f] на месте /θ/ — θ→s/t/f.
YouTube — ручная разметка scripts/lips/yt_annotations.json: слово, верно или нет и откуда это известно.
Границы слов и время буквы целевого звука — CTC-выравнивание (prep_clips.py).
"""
import json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.expanduser("~/oki-lipdata")
CLIPS = os.path.join(DATA, "clips")

# Произношение General American в символах приложения (src/lib/phrases.ts).
LEX = {
    # GRID
    "white": "w aɪ t", "with": "w ɪ θ", "one": "w ʌ n", "five": "f aɪ v", "seven": "s ɛ v ə n", "three": "θ ɹ i",
    "soon": "s u n", "six": "s ɪ k s", "set": "s ɛ t", "two": "t u", "four": "f ɔ ɹ", "v": "v i", "t": "t i", "s": "ɛ s", "f": "ɛ f",
    # YouTube
    "we": "w i", "wash": "w ɑ ʃ", "was": "w ʌ z", "what": "w ʌ t", "whats": "w ʌ t s", "when": "w ɛ n", "where": "w ɛ ɹ", "will": "w ɪ l", "work": "w ɝ k",
    "working": "w ɝ k ɪ ŋ", "world": "w ɝ l d", "way": "w eɪ", "want": "w ɑ n t", "wanted": "w ɑ n t ɪ d", "well": "w ɛ l", "would": "w ʊ d",
    "why": "w aɪ", "wonderful": "w ʌ n d ɚ f ə l", "water": "w ɑ t ɚ", "win": "w ɪ n", "week": "w i k", "west": "w ɛ s t", "wet": "w ɛ t",
    "wine": "w aɪ n", "word": "w ɝ d", "words": "w ɝ d z", "walk": "w ɔ k", "wait": "w eɪ t", "wake": "w eɪ k", "watch": "w ɑ tʃ",
    "very": "v ɛ ɹ i", "video": "v ɪ d i oʊ", "videos": "v ɪ d i oʊ z", "have": "h æ v", "give": "g ɪ v", "love": "l ʌ v",
    "live": "l ɪ v", "over": "oʊ v ɚ", "never": "n ɛ v ɚ", "every": "ɛ v ɹ i", "everything": "ɛ v ɹ i θ ɪ ŋ", "even": "i v ə n",
    "voice": "v ɔɪ s", "vest": "v ɛ s t", "view": "v j u", "visit": "v ɪ z ɪ t", "value": "v æ l j u", "vine": "v aɪ n", "veil": "v eɪ l",
    "eleven": "ɪ l ɛ v ə n", "move": "m u v", "vowel": "v aʊ ə l", "vowels": "v aʊ ə l z", "victory": "v ɪ k t ɚ i",
    "think": "θ ɪ ŋ k", "thing": "θ ɪ ŋ", "things": "θ ɪ ŋ z", "thank": "θ æ ŋ k", "thanks": "θ æ ŋ k s", "third": "θ ɝ d",
    "thursday": "θ ɝ z d eɪ", "through": "θ ɹ u", "both": "b oʊ θ", "month": "m ʌ n θ", "mouth": "m aʊ θ", "nothing": "n ʌ θ ɪ ŋ",
    "something": "s ʌ m θ ɪ ŋ", "anything": "ɛ n i θ ɪ ŋ", "birthday": "b ɝ θ d eɪ", "thought": "θ ɔ t", "throw": "θ ɹ oʊ",
    "health": "h ɛ l θ", "thin": "θ ɪ n", "path": "p æ θ", "theater": "θ i ə t ɚ",
    "this": "ð ɪ s", "that": "ð æ t", "thats": "ð æ t s", "these": "ð i z", "those": "ð oʊ z", "they": "ð eɪ", "them": "ð ɛ m",
    "there": "ð ɛ ɹ", "then": "ð ɛ n", "than": "ð æ n", "other": "ʌ ð ɚ", "mother": "m ʌ ð ɚ", "brother": "b ɹ ʌ ð ɚ",
    "father": "f ɑ ð ɚ", "together": "t ə g ɛ ð ɚ", "weather": "w ɛ ð ɚ", "the": "ð ə",
}
# Буква, по которой CTC даёт время звука.
LETTER = {"w": "W", "v": "V", "θ": "T", "ð": "T", "s": "S", "t": "T", "f": "F"}


def phones(word):
    p = LEX.get(re.sub(r"[^a-z]", "", word.lower()))
    return p.split() if p else None


def letter_time(word_entry, sound, occurrence=0):
    """Время буквы целевого звука по CTC: для θ/ð — буква T в «th»."""
    chars = word_entry.get("chars", [])
    letters = "".join(c for c, _, _ in chars)
    target = {"θ": "TH", "ð": "TH"}.get(sound, LETTER.get(sound, ""))
    if sound == "v" and "V" not in letters and "F" in letters:
        target = "F"  # of
    i = -1
    for _ in range(occurrence + 1):
        i = letters.find(target, i + 1)
    if i < 0:
        return None
    return [chars[i][1], chars[min(len(chars) - 1, i + len(target) - 1)][2]]


def grid_labels():
    out = []
    for f in sorted(os.listdir(CLIPS)):
        if not (f.startswith("g_") and f.endswith(".words.json")):
            continue
        clip = f[: -len(".words.json")]
        meta = json.load(open(os.path.join(CLIPS, f)))
        if not os.path.exists(os.path.join(DATA, "frames", clip + ".json")):
            continue
        for w in meta["words"]:
            if "start" not in w:
                continue
            ph = phones(w["w"])
            if not ph:
                continue
            for i, p in enumerate(ph):
                # Целевые звуки (правильные) и звуки-заместители для proxy-ошибок.
                plan = []
                if p in ("w", "v", "θ") and not (w["w"] == "with" and p == "θ"):
                    plan.append((p, p, True, False))
                if p == "v":
                    plan.append(("w", "v", False, True))
                if p == "w":
                    plan.append(("v", "w", False, True))
                if p in ("s", "t", "f") and i == 0:
                    plan.append(("θ", p, False, True))
                for expected, realized, correct, proxy in plan:
                    out.append({
                        "id": f"{clip}#{w['w']}#{i}#{expected}",
                        "clip": clip,
                        "speaker": meta["speaker"],
                        "source": "grid",
                        "word": w["w"],
                        "wordStart": w["start"],
                        "wordEnd": w["end"],
                        "phonemes": ph,
                        "index": i,
                        "expected": expected,
                        "realized": realized,
                        "correct": correct,
                        "proxy": proxy,
                        "ref": letter_time(w, realized),
                        "how": "GRID: носитель читает по сценарию" + (f"; [{realized}] на месте /{expected}/ — заместитель ошибки" if proxy else ""),
                    })
    return out


# Видео → спикер и тип записи. lesson — преподаватель-носитель: звуки верные, кроме мест, где он нарочно
# показывает ошибку (они в overrides.json). vidtimit — чтение предложений TIMIT, верность по оценщику.
VIDEOS = {
    "7PavwYaxcZA": ("keenyn", "lesson"),
    "_C_uw2PaA2w": ("rachel", "lesson"),
    "nlKNo1TGALA": ("rachel", "lesson"),
    "d4qL0zrCauo": ("hadar", "lesson"),
    "ZPPBQcz-ZPk": ("hadar", "lesson"),
    "FPE_FI1nuTw": ("fpe", "lesson"),
    "iG9M0wpXfJY": ("ellii", "lesson"),
    "syboTIzBxoo": ("emma", "lesson"),
}
TARGETS = ("w", "v", "θ", "ð")


def yt_labels():
    """Целевые звуки в отрезках YouTube и VidTIMIT. Верность — по типу записи и overrides.json (оценщик, глаз)."""
    ov_path = os.path.join(HERE, "overrides.json")
    overrides = json.load(open(ov_path)) if os.path.exists(ov_path) else {}
    out = []
    for f in sorted(os.listdir(CLIPS)):
        if not (f.startswith("y_") and f.endswith(".words.json")):
            continue
        clip = f[: -len(".words.json")]
        if not os.path.exists(os.path.join(DATA, "frames", clip + ".json")):
            continue
        meta = json.load(open(os.path.join(CLIPS, f)))
        vid = meta.get("video", "")
        if vid.startswith("vidtimit-"):
            speaker, kind = vid, "vidtimit"
        elif vid in VIDEOS:
            speaker, kind = VIDEOS[vid]
        else:
            continue
        seen = {}
        for w in meta["words"]:
            if "start" not in w:
                continue
            key = re.sub(r"[^a-z]", "", w["w"].lower())
            # Заместители ошибок θ→s/t/f у преподавателей: слова на s, t, f (не th) — так выглядит рот без языка между зубами.
            if kind == "lesson" and len(key) >= 2 and key[0] in "stf" and not key.startswith(("th", "sh", "ts")) and key not in LEX:
                ph = [key[0]] + [c for c in key[1:] if c not in "aeiouy"][:2] + ["ə"]
                out.append({
                    "id": f"{clip}#{key}#{seen.get(key, 0)}#θ", "clip": clip, "speaker": speaker, "source": "youtube",
                    "word": key, "wordStart": w["start"], "wordEnd": w["end"], "phonemes": ph, "index": 0,
                    "expected": "θ", "realized": key[0], "correct": False, "proxy": True, "ref": letter_time(w, key[0].replace("s", "s")),
                    "how": f"урок: носитель говорит [{key[0]}] — заместитель ошибки θ→{key[0]}",
                })
                seen[key] = seen.get(key, 0) + 1
                continue
            ph = phones(key)
            if not ph:
                continue
            occ = seen.get(key, 0)
            seen[key] = occ + 1
            for i, p in enumerate(ph):
                if p not in TARGETS:
                    continue
                lid = f"{clip}#{key}#{occ}#{p}"
                o = overrides.get(lid)
                if o is None and kind != "lesson":
                    continue  # верность не проверена — не размечаем
                if o and o.get("skip"):
                    continue
                realized = o["realized"] if o else p
                how = o["how"] if o else "урок: преподаватель-носитель произносит слово"
                out.append({
                    "id": lid,
                    "clip": clip,
                    "speaker": speaker,
                    "source": "youtube" if kind == "lesson" else kind,
                    "word": key,
                    "wordStart": w["start"],
                    "wordEnd": w["end"],
                    "phonemes": ph,
                    "index": i,
                    "expected": p,
                    "realized": realized,
                    "correct": realized == p,
                    "proxy": False,
                    "ref": letter_time(w, p),
                    "how": how,
                })
    return out


def main():
    labels = grid_labels() + yt_labels()
    doc = {
        "about": "Разметка стенда губ: клип, слово, звук, верно ли сказан и откуда это известно. Видео — в ~/oki-lipdata (см. SOURCES.md).",
        "segments": labels,
    }
    for p in (os.path.join(HERE, "labels.json"), os.path.join(DATA, "labels.json")):
        with open(p, "w") as f:
            json.dump(doc, f, ensure_ascii=False, indent=0)
    from collections import Counter
    c = Counter((l["source"], l["expected"], "ok" if l["correct"] else ("proxy" if l["proxy"] else "wrong")) for l in labels)
    for k in sorted(c):
        print(k, c[k])


if __name__ == "__main__":
    main()
