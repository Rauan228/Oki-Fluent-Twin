"""Готовит клипы для стенда: видео без звука (H.264) + WAV 16 кГц mono + слова с временем (CTC-выравнивание).

  ~/oki-lipdata/venv/bin/python -I scripts/lips/prep_clips.py
Источники: ~/oki-lipdata/grid/<спикер>/*.mpg (+ .json — выравнивание GRID) и ~/oki-lipdata/yt/sec/*.mp4 (+ .json — субтитры).
Результат: ~/oki-lipdata/clips/<id>.mp4, <id>.wav, <id>.words.json
  id: g_<спикер>_<фраза> для GRID, y_<видео>_<начало> для YouTube.
"""
import glob, json, os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from align_ctc import align, norm  # noqa: E402

DATA = os.path.expanduser("~/oki-lipdata")
CLIPS = os.path.join(DATA, "clips")


def ffmpeg(src, mp4, wav):
    # -threads 1: на этой машине x264 со звуком в несколько потоков иногда виснет.
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-threads", "1", "-i", src, "-an", "-c:v", "libx264", "-preset", "veryfast",
                    "-pix_fmt", "yuv420p", "-g", "15", mp4, "-vn", "-ac", "1", "-ar", "16000", wav], check=True)


def main():
    os.makedirs(CLIPS, exist_ok=True)
    jobs = []
    for mpg in sorted(glob.glob(os.path.join(DATA, "grid/s*/*.mpg"))):
        spk, utt = mpg.split("/")[-2], os.path.basename(mpg)[:-4]
        if not os.path.exists(mpg[:-4] + ".json"):
            continue  # ещё качается
        rows = json.load(open(mpg[:-4] + ".json"))
        jobs.append((f"g_{spk}_{utt}", mpg, [w for _, _, w in rows if w != "sil"], {"source": "grid", "speaker": f"grid-{spk}", "grid": rows}))
    for mp4 in sorted(glob.glob(os.path.join(DATA, "yt/sec/*.mp4"))):
        if not os.path.exists(mp4[:-4] + ".json"):
            continue
        meta = json.load(open(mp4[:-4] + ".json"))
        base = os.path.basename(mp4)[:-4]
        words = [norm(w) for _, w in meta["words"] if norm(w)]
        jobs.append((f"y_{base}", mp4, words, {"source": "youtube", "video": meta["video"], "offset": meta["start"], "subs": meta["words"]}))
    for cid, src, words, meta in jobs:
        out = os.path.join(CLIPS, cid + ".words.json")
        if os.path.exists(out):
            continue
        mp4, wav = os.path.join(CLIPS, cid + ".mp4"), os.path.join(CLIPS, cid + ".wav")
        if not os.path.exists(mp4):
            ffmpeg(src, mp4, wav)
        meta["words"] = align(wav, words) if words else []
        json.dump(meta, open(out, "w"))
        print(cid, len(words), "слов")


if __name__ == "__main__":
    main()
