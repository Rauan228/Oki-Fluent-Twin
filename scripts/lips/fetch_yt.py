"""Короткие отрезки YouTube вокруг слов с /w v θ ð/ — только нужные секунды (yt-dlp --download-sections).

Слова и их время берём из автосубтитров (json3, тайминг слов), окна по ~5 с вокруг скоплений целевых слов.
Запуск:
  ~/oki-lipdata/venv/bin/python -I scripts/lips/fetch_yt.py [id ...]
Результат: ~/oki-lipdata/yt/sec/<id>_<начало>.mp4 и ~/oki-lipdata/yt/sec/<id>_<начало>.json (слова отрезка).
"""
import json, os, re, subprocess, sys, time

DATA = os.path.expanduser("~/oki-lipdata")
YTDLP = os.path.join(DATA, "venv/bin/yt-dlp")
SUBS = os.path.join(DATA, "yt/subs")
OUT = os.path.join(DATA, "yt/sec")

# id: (высота, сколько окон, с какой секунды, до какой). Уроки — правильная артикуляция, интервью — реальные ошибки.
VIDEOS = {
    # Уроки
    "7PavwYaxcZA": (720, 10, 0, 1e9),
    "_C_uw2PaA2w": (360, 6, 0, 1e9),
    "d4qL0zrCauo": (1080, 10, 0, 1e9),
    "FPE_FI1nuTw": (1080, 8, 0, 1e9),
    "iG9M0wpXfJY": (1080, 6, 0, 1e9),
    "nlKNo1TGALA": (1080, 10, 0, 1e9),
    "syboTIzBxoo": (1080, 10, 0, 1e9),
    "ZPPBQcz-ZPk": (1080, 12, 0, 1e9),
    # Русско- и казахоязычные говорят по-английски
    "c3Q8FRzgmN8": (720, 10, 0, 1e9),
    "RaEzjoO3hWw": (1080, 10, 0, 1e9),
    "Gp-5ApQfoWU": (1080, 8, 0, 1e9),
    "V-4hyvX7mT4": (1080, 8, 0, 1e9),
    "N6XobyiqW0s": (1080, 10, 0, 1e9),
    "oSM3aFyyuN0": (1080, 10, 0, 1e9),
    "MJlHXzR8K2I": (1080, 10, 0, 1e9),
}

TARGET = re.compile(
    r"^(we|was|what|when|where|will|with|work\w*|world|way|want\w*|well|would|why|white|wonderful|water|win\w*|week\w*|west|wet|wine|word\w*|walk\w*|wait\w*|"
    r"very|video\w*|have|five|give|love\w*|live\w*|over|never|every\w*|even|voice|vest|view\w*|visit\w*|value|vow\w*|vine|veil|seven|eleven|move\w*|"
    r"think\w*|thing\w*|three|thank\w*|third|thursday|through|both|month\w*|mouth|nothing|something|anything|everything|birthday|thought\w*|throw\w*|health\w*|thin|path|"
    r"this|that|these|those|they|them|there|then|than|other\w*|mother|brother|father|together|weather)$",
    re.I,
)


def sub_words(vid):
    for name in (f"{vid}.en-orig.json3", f"{vid}.en.json3"):
        p = os.path.join(SUBS, name)
        if os.path.exists(p):
            d = json.load(open(p))
            out = []
            for ev in d.get("events", []):
                t0 = ev.get("tStartMs", 0)
                segs = [s for s in ev.get("segs", []) or [] if s.get("utf8", "").strip()]
                for k, s in enumerate(segs):
                    out.append([(t0 + s.get("tOffsetMs", 0)) / 1000, s["utf8"].strip()])
            return out
    return []


def windows(words, n, lo, hi):
    hits = [t for t, w in words if TARGET.match(re.sub(r"[^a-z]", "", w.lower())) and lo <= t <= hi]
    # Жадно: окно 5 с, где больше всего целевых слов, без пересечений.
    cands = sorted({round(t - 1.0, 1) for t in hits})
    scored = sorted(((sum(1 for h in hits if a + 0.3 <= h <= a + 4.2), a) for a in cands), reverse=True)
    picked = []
    for score, a in scored:
        if len(picked) >= n:
            break
        if all(abs(a - b) >= 5.5 for b in picked):
            picked.append(a)
    return sorted(max(0.0, a) for a in picked)


def main():
    os.makedirs(OUT, exist_ok=True)
    ids = sys.argv[1:] or list(VIDEOS)
    for vid in ids:
        height, n, lo, hi = VIDEOS[vid]
        words = sub_words(vid)
        if not words:
            print(vid, "нет субтитров")
            continue
        for a in windows(words, n, lo, hi):
            base = f"{vid}_{a:.1f}"
            dst = os.path.join(OUT, base + ".mp4")
            if not os.path.exists(dst):
                cmd = [YTDLP, "-q", "--no-warnings", "-f", f"bv*[height<={height}][vcodec^=avc1]+ba[ext=m4a]/b[height<={height}]",
                       "--download-sections", f"*{a:.1f}-{a + 5:.1f}", "--force-keyframes-at-cuts", "-o", dst, "--", vid]
                r = subprocess.run(cmd, capture_output=True, text=True)
                if r.returncode:
                    print(vid, a, r.stderr.strip()[-200:], flush=True)
                    if "not a bot" in r.stderr:
                        sys.exit("YouTube просит подтвердить, что не бот: подождать и повторить позже")
                    continue
                # Медленно: YouTube ограничивает частые запросы.
                time.sleep(float(os.environ.get("YT_PAUSE", "20")))
            rel = [[round(t - a, 2), w] for t, w in words if a - 0.5 <= t <= a + 5.5]
            json.dump({"video": vid, "start": a, "words": rel}, open(os.path.join(OUT, base + ".json"), "w"))
            print(base, " ".join(w for _, w in rel), flush=True)


if __name__ == "__main__":
    main()
