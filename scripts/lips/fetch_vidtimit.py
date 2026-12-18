"""Выборочная загрузка VidTIMIT (Zenodo 158963, CC BY-NC-ND 4.0, только для локальной проверки):
предложения TIMIT, 512×384, 25 кадров/с. Берём только звук и кадры предложений (без поворотов головы).

  ~/oki-lipdata/venv/bin/python -I scripts/lips/fetch_vidtimit.py fadg0 mabw0 ...
Результат: ~/oki-lipdata/yt/sec/v_<спикер>_<предложение>.mp4 (видео + звук) и .json (слова — распознавание wav2vec2),
дальше — как отрезки YouTube (prep_clips.py).
"""
import io, json, os, subprocess, sys, tempfile, zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_grid import HttpFile  # noqa: E402

BASE = "https://zenodo.org/api/records/158963/files/{}.zip/content"
DATA = os.path.expanduser("~/oki-lipdata")
OUT = os.path.join(DATA, "yt/sec")


def recognize(wav16):
    """Текст предложения: жадное декодирование wav2vec2 (чистое чтение, ошибок мало)."""
    import align_ctc as A

    lp = A.logprobs(A.read_wav(wav16))
    _, vocab = A.load()
    inv = {i: k for k, i in vocab.items()}
    ids = lp.argmax(1)
    out, prev = [], -1
    for i in ids:
        if i != prev and i != vocab["<pad>"]:
            out.append(inv[i])
        prev = i
    return "".join(out).replace("|", " ").split()


def main():
    os.makedirs(OUT, exist_ok=True)
    for spk in sys.argv[1:]:
        z = zipfile.ZipFile(HttpFile(BASE.format(spk)))
        names = z.namelist()
        sents = sorted({n.split("/")[2] for n in names if n.startswith(f"{spk}/video/") and n.count("/") == 3 and not n.split("/")[2].startswith("head")})
        for s in sents:
            base = os.path.join(OUT, f"v_{spk}_{s}")
            if os.path.exists(base + ".json"):
                continue
            frames = sorted(n for n in names if n.startswith(f"{spk}/video/{s}/") and not n.endswith("/"))
            with tempfile.TemporaryDirectory(dir=DATA) as tmp:
                for k, n in enumerate(frames):
                    with open(os.path.join(tmp, f"{k:04d}.jpg"), "wb") as f:
                        f.write(z.read(n))
                wav = os.path.join(tmp, "a.wav")
                with open(wav, "wb") as f:
                    f.write(z.read(f"{spk}/audio/{s}.wav"))
                wav16 = os.path.join(tmp, "a16.wav")
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-ac", "1", "-ar", "16000", wav16], check=True)
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-threads", "1", "-framerate", "25", "-i", os.path.join(tmp, "%04d.jpg"), "-i", wav,
                                "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-g", "15", "-c:a", "aac", "-shortest", base + ".mp4"], check=True)
                words = recognize(wav16)
            json.dump({"video": f"vidtimit-{spk}", "start": 0, "words": [[0, w.lower()] for w in words]}, open(base + ".json", "w"))
            print(spk, s, " ".join(words), flush=True)


if __name__ == "__main__":
    main()
