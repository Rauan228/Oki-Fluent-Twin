"""Слои 2.5D-кота из нашей иллюстрации (docs/design/03b-record-review.png): фон, тело с лапками, голова.

Кадр 600×720 вырезается 1:1 из карточки видео на макете. Кот отделяется от бирюзового фона ключом по цвету,
нарисованный рот (и зелёная сетка поверх него) закрашивается цветом мордочки, а места, которые откроются при
лёгком повороте головы (тело под подбородком, голова за лапками, фон за котом), достраиваются заливкой.
Только numpy, без внешних пакетов: импортируется из build_cat.py внутри Blender, отдельно не запускается.
"""

import numpy as np

W, H = 600, 720
SRC_BOX = (122, 488)  # левый верхний угол кадра на макете
SRC_FIRST_ROW = 621  # выше — рамка карточки и интерфейс: фон достраиваем
SRC_LAST_ROW = 1207  # ниже — плашка плеера
S = 270.0  # пикселей на единицу сцены Blender

# Подбородок: граница головы и тела (x, y в пикселях кадра); ниже — тело.
# Снято по краю головы на фоне и по тёмной складке под щеками (+2 px на сглаженный край).
CHIN = [(0, 500), (40, 528), (60, 561), (80, 581), (100, 596), (120, 607), (140, 615), (160, 621), (180, 622), (230, 626),
        (280, 630), (320, 631), (360, 630), (410, 626), (450, 620), (460, 617), (470, 612), (480, 607), (490, 602), (510, 590), (530, 572),
        (550, 548), (570, 523), (600, 500)]
# Лапки — впереди головы.
PAWS = [
    [(150, 720), (118, 690), (140, 655), (168, 624), (192, 606), (222, 598), (250, 601), (267, 613), (277, 638), (280, 680), (277, 720)],
    [(352, 720), (350, 680), (352, 645), (361, 619), (384, 603), (414, 598), (444, 603), (469, 619), (491, 650), (509, 690), (520, 720)],
]
# Нарисованный рот вместе с точками сетки: закрашиваем.
MOUTH_PAINT = [(256, 541), (271, 494), (369, 496), (382, 541), (346, 584), (297, 584)]
NOSE = (321, 471)
MOUTH = (321, 510)  # центр 3D-рта (линия смыкания губ), чуть выше середины нарисованного рта
# Голова как купол для параллакса: центр, полуоси (пиксели), высота (единицы сцены).
DOME = (320, 420, 290, 280, 0.5)


def to_world(px, py):
    return (px - W / 2) / S, (H / 2 - py) / S


def chin_y(x):
    xs, ys = zip(*CHIN)
    return np.interp(x, xs, ys)


def poly_mask(poly, shape=(H, W)):
    """Заливка многоугольника (чётно-нечётное правило) по центрам пикселей."""
    yy, xx = np.mgrid[0 : shape[0], 0 : shape[1]] + 0.5
    inside = np.zeros(shape, bool)
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if y1 == y2:
            continue
        cond = (yy >= min(y1, y2)) & (yy < max(y1, y2))
        xc = x1 + (yy - y1) * (x2 - x1) / (y2 - y1)
        inside ^= cond & (xx < xc)
    return inside


def blur(a, r=1):
    out = a.copy()
    for axis in (0, 1):
        acc = np.zeros_like(out)
        for d in range(-r, r + 1):
            acc += np.roll(out, d, axis=axis)
        out = acc / (2 * r + 1)
    return out


def erode(m, n):
    out = m.copy()
    for _ in range(n):
        out = out & np.roll(out, 1, 0) & np.roll(out, -1, 0) & np.roll(out, 1, 1) & np.roll(out, -1, 1)
    return out


def dilate(m, n):
    return ~erode(~m, n)


def fill(img, known):
    """Пирамидальная заливка (push-pull): неизвестные пиксели — гладкое продолжение известных."""
    w = known.astype(np.float32)
    h, wd = w.shape
    if min(h, wd) <= 2:
        tot = w.sum()
        mean = (img * w[..., None]).sum((0, 1)) / max(tot, 1e-6)
        return img * w[..., None] + mean * (1 - w[..., None])
    ph, pw = h % 2, wd % 2
    im2 = np.pad(img * w[..., None], ((0, ph), (0, pw), (0, 0)), mode="edge")
    w2 = np.pad(w, ((0, ph), (0, pw)), mode="edge")
    si = im2[0::2, 0::2] + im2[1::2, 0::2] + im2[0::2, 1::2] + im2[1::2, 1::2]
    sw = w2[0::2, 0::2] + w2[1::2, 0::2] + w2[0::2, 1::2] + w2[1::2, 1::2]
    coarse = fill(si / np.maximum(sw, 1e-6)[..., None], sw > 0.5)
    up = np.repeat(np.repeat(coarse, 2, 0), 2, 1)[:h, :wd]
    up = blur(blur(up, 1), 1)
    return img * w[..., None] + up * (1 - w[..., None])


def build(src):
    """src — макет float RGB (высота, ширина, 3) 0..1, строки сверху вниз. Возвращает слои и маски."""
    x0, y0 = SRC_BOX
    frame = np.zeros((H, W, 3), np.float32)
    real = np.zeros((H, W), bool)
    r0, r1 = SRC_FIRST_ROW - y0, SRC_LAST_ROW - y0 + 1
    frame[r0:r1] = src[SRC_FIRST_ROW : SRC_LAST_ROW + 1, x0 : x0 + W]
    real[r0:r1] = True
    yy, xx = np.mgrid[0:H, 0:W] + 0.5

    # Фон и ключ.
    bg_col = np.array([120, 229, 202], np.float32) / 255
    dist0 = np.sqrt(((frame - bg_col) ** 2).sum(-1))
    bg_known = real & (dist0 < 0.09)
    bg = fill(frame, bg_known)
    dist = np.sqrt(((frame - bg) ** 2).sum(-1))
    # Второй проход: светлый ореол вокруг силуэта на макете — тоже фон, его пиксели сохраняем как есть.
    smooth_bg = bg
    halo = real & (dist < 0.13)
    bg = np.where(halo[..., None], frame, bg)
    dist = np.sqrt(((frame - bg) ** 2).sum(-1))
    alpha = np.clip((dist - 0.07) / 0.16, 0, 1) * real

    mouth_paint = dilate(poly_mask(MOUTH_PAINT), 3)
    # Зелёная сетка близка к фону по цвету; её ореол (зелёный больше красного) внутри мордочки — тоже под закраску.
    near = dilate(mouth_paint, 12)
    mouth_paint |= dilate(near & (frame[..., 1] > frame[..., 0] - 0.05), 2)
    alpha = np.maximum(alpha, mouth_paint)
    paws = [poly_mask(p) for p in PAWS]
    paw_any = paws[0] | paws[1]
    chin = chin_y(xx)
    above = yy < chin
    cat = alpha > 0.5
    soft = alpha > 0.02
    # Цвет кота на краях без примеси фона: тогда слой поверх фона даёт ровно исходный пиксель.
    a3 = np.maximum(alpha, 0.02)[..., None]
    fg = np.clip(np.where(soft[..., None], (frame - (1 - a3) * bg) / a3, frame), 0, 1)

    # Голова: всё выше подбородка, включая место за лапками; рот закрашиваем.
    head_known = soft & (yy < chin + 6) & ~mouth_paint & ~erode(paw_any, 2)
    head = fill(fg, head_known)
    # Зерно меха внутри закрашенного рта, как вокруг.
    ring = dilate(mouth_paint, 16) & ~dilate(mouth_paint, 4) & cat
    hp = frame - blur(blur(frame, 2), 2)
    hp_ring = np.abs(hp[ring]).max(-1) if ring.any() else np.zeros(1)
    sigma = float(np.median(hp_ring)) * 1.25  # медиана: контуры носа и глаз не в счёт
    rng = np.random.default_rng(7)
    noise = blur(rng.normal(0, 1, (H, W, 1)).astype(np.float32), 1)
    noise *= sigma / max(float(noise.std()), 1e-6)
    # Для заплатки рта берём только мех: тёмный нос и контуры глаз её бы затемнили.
    lum = frame @ np.array([0.3, 0.59, 0.11], np.float32)
    fur = head_known & ~dilate(lum < 0.45, 3)
    patch = fill(fg, fur)
    head = np.where(mouth_paint[..., None], patch + noise, head)
    hull = dilate(erode(dilate(cat & above, 4), 4), 1) | (soft & above)  # без дырок, с полупрозрачным краем
    feather = np.clip((chin + 2 - yy) / 2, 0, 1)  # мягкий край головы лежит на теле, ниже подбородка
    head_alpha = np.where(paw_any & above, 1.0, np.where(mouth_paint, 1.0, alpha)) * feather
    head_alpha = np.where(hull, head_alpha, 0)
    # Светлый ореол вокруг головы на макете едет вместе с головой, а не остаётся «призраком» на фоне.
    head_halo = dilate(hull, 5) & ~hull & above & real & ~soft
    head = np.where(head_halo[..., None], frame, head)
    head_alpha = np.where(head_halo, 1.0, head_alpha)
    bg = np.where(head_halo[..., None], smooth_bg, bg)

    # Тело с лапками: под подбородком ещё полоса, которая откроется при движении головы.
    static_known = soft & ((yy >= chin - 6) | paw_any)
    body = fill(fg, static_known)
    # Тело под головой — только там, где под подбородком действительно есть тело (не за щеками на фоне).
    cols = np.clip(np.round(chin[0] + 10).astype(int), 0, H - 1)
    body_cols = cat[cols, np.arange(W)]
    # Отступ только от внешнего фона (мелкие просветы между головой, лапкой и плечом закрыты),
    # и только там, где на покое голова всё закрывает — кадр покоя не меняется.
    cat_closed = erode(dilate(cat, 10), 10)
    under = erode(cat_closed, 25) & above & (head_alpha > 0.99) & (yy > chin - 120) & body_cols[None, :]
    paw_soft = np.clip(blur(paw_any.astype(np.float32), 1) * 2 - 0.5, 0, 1) * cat  # край лапок мягкий на пиксель
    static_alpha = np.maximum(alpha * (yy >= chin), paw_soft)
    # Мягкий только верхний край полосы: снизу она сливается с телом без просвета.
    static_alpha = np.maximum(static_alpha, blur((under | (cat & ~above)).astype(np.float32), 2) * under)

    return {
        "frame": frame,
        "bg": np.clip(bg, 0, 1),
        "head": np.clip(head, 0, 1),
        "head_alpha": np.clip(head_alpha, 0, 1).astype(np.float32),
        "body": np.clip(body, 0, 1),
        "body_alpha": np.clip(static_alpha, 0, 1).astype(np.float32),
        "paw_alpha": np.clip(np.minimum(paw_soft, static_alpha), 0, 1).astype(np.float32),
        "paws": paw_any,
        "real": real,
        "mouth_paint": mouth_paint,
    }


def dome_depth(px, py):
    """Насколько точка головы выступает к камере (единицы сцены)."""
    cx, cy, rx, ry, a = DOME
    r2 = ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2
    return a * np.sqrt(np.clip(1 - r2, 0, 1))
