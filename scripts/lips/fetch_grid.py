"""Выборочная загрузка GRID (Zenodo 3625687, CC BY 4.0) без скачивания архивов целиком.

Читает центральный каталог zip по HTTP Range и достаёт только видео с нужными словами
(white, with, five, seven, three). Запуск:
  ~/oki-lipdata/venv/bin/python -I scripts/lips/fetch_grid.py s1 s2 ... [--per-speaker 40]
"""
import io, json, os, sys, time, urllib.error, urllib.request, zipfile

BASE = "https://zenodo.org/api/records/3625687/files/{}/content"
OUT = os.path.expanduser("~/oki-lipdata/grid")
WORDS = {"white", "with", "five", "seven", "three", "one"}
# Фраза GRID закодирована в имени файла: команда, цвет, предлог, буква, цифра, наречие.
CODE = [
    {"b": "bin", "l": "lay", "p": "place", "s": "set"},
    {"b": "blue", "g": "green", "r": "red", "w": "white"},
    {"a": "at", "b": "by", "i": "in", "w": "with"},
    None,
    {"z": "zero", "1": "one", "2": "two", "3": "three", "4": "four", "5": "five", "6": "six", "7": "seven", "8": "eight", "9": "nine"},
    {"a": "again", "n": "now", "p": "please", "s": "soon"},
]


def words_from_id(utt):
    try:
        return [utt[3] if c is None else c[utt[i]] for i, c in enumerate(CODE)]
    except (KeyError, IndexError):
        return None


class HttpFile(io.RawIOBase):
    def __init__(self, url):
        self.url, self.pos = url, 0
        self.cache_at, self.cache = 0, b""
        req = urllib.request.Request(url, method="HEAD")
        self.size = int(urllib.request.urlopen(req).headers["Content-Length"])

    def seekable(self):
        return True

    def readable(self):
        return True

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else self.pos + off if whence == 1 else self.size + off
        return self.pos

    def tell(self):
        return self.pos

    def read(self, n=-1):
        if n < 0:
            n = self.size - self.pos
        if n == 0 or self.pos >= self.size:
            return b""
        # Кэш блоками по 2 МБ: zip читает мелкими кусками, а Zenodo ограничивает число запросов.
        if not (self.cache_at <= self.pos and self.pos + n <= self.cache_at + len(self.cache)):
            end = min(self.size, self.pos + max(n, 2 << 20)) - 1
            self.cache_at, self.cache = self.pos, self.fetch(self.pos, end)
        off = self.pos - self.cache_at
        data = self.cache[off : off + n]
        self.pos += len(data)
        return data

    def fetch(self, a, b):
        req = urllib.request.Request(self.url, headers={"Range": f"bytes={a}-{b}"})
        for attempt in range(8):
            try:
                data = urllib.request.urlopen(req, timeout=60).read()
                if len(data) == b - a + 1:
                    return data
            except urllib.error.HTTPError as e:
                if e.code != 429 or attempt == 7:
                    raise
                time.sleep(65)
            except Exception:
                if attempt == 7:
                    raise
                time.sleep(3)
        raise IOError("short read")

    def readinto(self, b):
        d = self.read(len(b))
        b[: len(d)] = d
        return len(d)


def alignments():
    path = os.path.join(OUT, "alignments.zip")
    if not os.path.exists(path):
        urllib.request.urlretrieve(BASE.format("alignments.zip"), path)
    return zipfile.ZipFile(path)


def main():
    args = sys.argv[1:]
    per = 40
    if "--per-speaker" in args:
        i = args.index("--per-speaker")
        per = int(args[i + 1])
        del args[i : i + 2]
    os.makedirs(OUT, exist_ok=True)
    al = alignments()
    for spk in args:
        z = zipfile.ZipFile(HttpFile(BASE.format(f"{spk}.zip")))
        names = [n for n in z.namelist() if n.endswith(".mpg") and "MACOSX" not in n]
        picked = []
        for n in sorted(names):
            utt = os.path.splitext(os.path.basename(n))[0]
            try:
                ali = al.read(f"alignments/{spk}/{utt}.align").decode().split()
            except KeyError:
                # У части спикеров имена видео и выравниваний не совпадают — слова берём из имени, время даст CTC.
                ws = words_from_id(utt)
                if not ws:
                    continue
                ali = [x for w in ws for x in ("0", "0", w)]
            words = ali[2::3]
            if WORDS & set(words):
                picked.append((n, utt, ali))
        # Равномерно по списку, чтобы попали разные слова.
        step = max(1, len(picked) // per)
        picked = picked[::step][:per]
        d = os.path.join(OUT, spk)
        os.makedirs(d, exist_ok=True)
        for n, utt, ali in picked:
            dst = os.path.join(d, utt + ".mpg")
            if not os.path.exists(dst):
                with open(dst, "wb") as f:
                    f.write(z.read(n))
            # .align: начало и конец в единицах 1/25000 с (кадры по 1000 = 40 мс).
            rows = [(int(ali[i]) / 25000, int(ali[i + 1]) / 25000, ali[i + 2]) for i in range(0, len(ali), 3)]
            with open(os.path.join(d, utt + ".json"), "w") as f:
                json.dump(rows, f)
        print(spk, len(names), "видео, взято", len(picked))


if __name__ == "__main__":
    main()
