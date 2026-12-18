"""«Фронталка» на экране телефона: в каждом кадре — тот же кот из этого же кадра, зеркально, крупным планом.

Берём область головы (с плечами) из готового кадра, отражаем по горизонтали, чуть смягчаем и добавляем
лёгкое «широкоугольное» вздутие и виньетку, как у фронтальной камеры, и проецируем в экран телефона
по его углам в этом кадре (screen.json от render_cat.py: телефон покачивается, большой палец закрывает угол).
Поэтому рот, мимика и кивок на экране всегда совпадают с котом в том же кадре.
Запуск: blender -b --factory-startup -P scripts/cat3d/compose_lab.py -- <папка-кадров> <папка-результата>
"""

import json
import os
import sys

import bpy
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1 :]
SRC_DIR, OUT_DIR = argv[0], argv[1]
BADGE_DIR, FPS = argv[2], float(argv[3])  # плашки REC из rec_badge.mjs
os.makedirs(OUT_DIR, exist_ok=True)
shots = json.load(open(os.path.join(SRC_DIR, "screen.json")))

# Кадр фронталки в координатах иллюстрации: голова крупно и плечи, пропорция экрана (~0,55).
CROP = (170, -75, 610, 720)
BULGE = 0.10  # «широкий угол»: середина чуть ближе
FACE = (0.5, 0.46)  # центр вздутия в кадре фронталки


def load(path, alpha=False):
    img = bpy.data.images.load(path)
    if alpha:
        img.alpha_mode = "STRAIGHT"
    w, h = img.size
    buf = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(buf)
    bpy.data.images.remove(img)
    out = buf.reshape(h, w, 4)[::-1].copy()
    return out if alpha else out[:, :, :3].copy()


def save(path, rgb):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new("out", w, h, alpha=False)
    img.pixels.foreach_set(np.concatenate([rgb, np.ones((h, w, 1), np.float32)], -1)[::-1].ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def blur(a, r=1):
    out = a.copy()
    for axis in (0, 1):
        acc = np.zeros_like(out)
        for d in range(-r, r + 1):
            acc += np.roll(out, d, axis=axis)
        out = acc / (2 * r + 1)
    return out


def bilinear(img, x, y):
    h, w = img.shape[:2]
    x = np.clip(x, 0, w - 1.001)
    y = np.clip(y, 0, h - 1.001)
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    a, b = img[y0, x0], img[y0, x0 + 1]
    c, d = img[y0 + 1, x0], img[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def homography(src, dst):
    """3×3 матрица, переводящая четыре точки src в dst."""
    A, b = [], []
    for (x, y), (u, v) in zip(src, dst):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
        b += [u, v]
    h = np.linalg.solve(np.array(A, float), np.array(b, float))
    return np.append(h, 1).reshape(3, 3)


def coverage(poly, xs, ys, ss=4):
    """Доля пикселя внутри многоугольника (сглаженный край): ss×ss подвыборок."""
    off = (np.arange(ss) + 0.5) / ss
    acc = np.zeros(xs.shape, np.float32)
    n = len(poly)
    for oy in off:
        for ox in off:
            px, py = xs + ox, ys + oy
            inside = np.zeros(xs.shape, bool)
            for i in range(n):
                x1, y1 = poly[i]
                x2, y2 = poly[(i + 1) % n]
                if y1 == y2:
                    continue
                cond = (py >= min(y1, y2)) & (py < max(y1, y2))
                inside ^= cond & (px < x1 + (py - y1) * (x2 - x1) / (y2 - y1))
            acc += inside
    return acc / (ss * ss)


badges = {}


def badge(n):
    """Плашка REC для кадра n: секунда петли и мигающая точка (период 1 с)."""
    t = n / FPS
    key = (int(t), 1 if t % 1 < 0.5 else 0)
    if key not in badges:
        badges[key] = load(os.path.join(BADGE_DIR, f"rec_{key[0]}_{key[1]}.png"), alpha=True)
    return badges[key]


names = sorted(f for f in os.listdir(SRC_DIR) if f.endswith(".png"))
assert len(names) == len(shots), (len(names), len(shots))
x0, y0, x1, y1 = CROP
for n, (name, shot) in enumerate(zip(names, shots)):
    frame = load(os.path.join(SRC_DIR, name))
    H, W = frame.shape[:2]
    # Кадр фронталки: строки выше картинки — фон (верхняя строка кадра), затем зеркало и мягкость камеры.
    rows = np.clip(np.arange(y0, y1), 0, H - 1)
    crop = blur(blur(frame[rows][:, x0:x1][:, ::-1], 1), 1)
    ch, cw = crop.shape[:2]

    pts = np.array(shot["screen"])
    bx0, by0 = np.floor(pts.min(0)).astype(int) - 1
    bx1, by1 = np.ceil(pts.max(0)).astype(int) + 1
    ys, xs = np.mgrid[by0:by1, bx0:bx1].astype(np.float32)
    mask = coverage(shot["screen"], xs, ys)
    # Экран → кадр фронталки: обратная проекция по четырём углам экрана в этом кадре.
    Hm = np.linalg.inv(homography([(0, 0), (1, 0), (1, 1), (0, 1)], shot["quad"]))
    q = Hm @ np.stack([xs.ravel() + 0.5, ys.ravel() + 0.5, np.ones(xs.size)])
    u, v = (q[0] / q[2]).reshape(xs.shape), (q[1] / q[2]).reshape(xs.shape)
    du, dv = u - FACE[0], (v - FACE[1]) * (ch / cw)
    r2 = du * du + dv * dv
    k = 1 - BULGE * r2
    su, sv = FACE[0] + du * k, FACE[1] + (v - FACE[1]) * k
    content = bilinear(crop, su * cw - 0.5, sv * ch - 0.5)
    content *= (1 - 0.16 * np.clip(r2 * 2.2, 0, 1))[..., None]  # виньетка
    sheen = np.clip(1 - np.abs((u + v) - 0.55) / 0.18, 0, 1) * 0.07  # блик стекла по диагонали
    content = content + (1 - content) * sheen[..., None]

    # Плашка REC лежит на экране: те же углы, поэтому качается и наклоняется вместе с телефоном. 3×3 подвыборки — гладкий край.
    tex = badge(n)
    th, tw = tex.shape[:2]
    acc = np.zeros(xs.shape + (4,), np.float32)
    for oy in (0.17, 0.5, 0.83):
        for ox in (0.17, 0.5, 0.83):
            qq = Hm @ np.stack([xs.ravel() + ox, ys.ravel() + oy, np.ones(xs.size)])
            uu, vv = (qq[0] / qq[2]).reshape(xs.shape), (qq[1] / qq[2]).reshape(xs.shape)
            inb = ((uu >= 0) & (uu < 1) & (vv >= 0) & (vv < 1))[..., None]
            s4 = bilinear(tex, uu * tw - 0.5, vv * th - 0.5) * inb
            acc += np.concatenate([s4[..., :3] * s4[..., 3:], s4[..., 3:]], -1)
    acc /= 9
    content = content * (1 - acc[..., 3:]) + acc[..., :3]

    region = frame[by0:by1, bx0:bx1]
    frame[by0:by1, bx0:bx1] = region * (1 - mask[..., None]) + content * mask[..., None]
    save(os.path.join(OUT_DIR, name), np.clip(frame, 0, 1))
print("composed", len(names))
