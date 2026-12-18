"""Слои 2.5D для лендинга, вкладка «Запись» (public/img/landing/lab-rec.webp, 960×720): Oki снимает себя на телефон.

Слои: фон, тело (хвост, туловище, рука), голова (кивает), телефон с лапой (чуть покачивается).
Нарисованный рот большого кота закрашивается цветом мордочки — на его место build_lab.py ставит 3D-рот.
Экран телефона очищается целиком: на нём compose_lab.py показывает того же кота, как во фронтальной камере.
Только numpy; импортируется из build_lab.py, отдельно не запускается.
"""

import numpy as np

from plates import blur, dilate, erode, fill, poly_mask

W, H = 960, 720
S = 300.0  # пикселей на единицу сцены
BG = np.array([82, 218, 177], np.float32) / 255

# Нижний край головы: по краю на фоне и по складке под подбородком (+2 px).
CHIN = [(0, 360), (90, 380), (120, 406), (140, 446), (160, 470), (180, 490), (200, 504), (220, 516), (240, 524), (260, 532),
        (280, 538), (320, 545), (380, 547), (430, 547), (480, 545), (520, 527), (540, 518), (560, 504), (580, 492), (600, 476),
        (620, 454), (640, 422), (660, 395), (700, 380), (960, 380)]
# Телефон в рамке и держащая его лапа — отдельный слой поверх тела.
PHONE = [(712, 176), (744, 166), (882, 152), (892, 176), (880, 440), (900, 470), (900, 535), (880, 566), (840, 574),
         (800, 562), (792, 500), (700, 492), (694, 470)]
FRAME = [(712, 176), (744, 166), (882, 152), (892, 176), (872, 480), (700, 492), (694, 470)]
# Нарисованные рты: закрашиваем (у большого — вместе со спинкой носа).
MOUTH_BIG = [(416, 416), (428, 405), (470, 397), (520, 398), (527, 411), (510, 470), (482, 501), (448, 501), (424, 468)]
MOUTH = (470, 412)  # линия смыкания губ большого кота
# Экран телефона внутри рамки (скруглённые углы, справа внизу его закрывает большой палец) и его четыре угла
# без скругления (TL, TR, BR, BL) — для проекции картинки «фронталки».
# Контур взят на ~2 px под рамку и под край пальца, чтобы между ними и картинкой не было просвета.
SCREEN = [(722, 212), (726, 200), (735, 194), (750, 191), (800, 184), (850, 177), (863, 177), (871, 184), (872, 200), (868, 300),
          (864, 380), (862, 427), (851, 431), (840, 438), (833, 448), (831, 460), (821, 469), (806, 473), (760, 471), (713, 469),
          (705, 463), (703, 445), (710, 330), (717, 250)]
SCREEN_QUAD = [(722, 196), (871, 178), (858, 471), (703, 467)]
SCREEN_BG = np.array([96, 214, 186], np.float32) / 255
DOME = (390, 320, 290, 270, 0.5)
NECK = (390, 560)
WRIST = (842, 520)  # ось покачивания телефона


def to_world(px, py):
    return (px - W / 2) / S, (H / 2 - py) / S


def chin_y(x):
    xs, ys = zip(*CHIN)
    return np.interp(x, xs, ys)


def dome_depth(px, py):
    cx, cy, rx, ry, a = DOME
    r2 = ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2
    return a * np.sqrt(np.clip(1 - r2, 0, 1))


def build(src):
    """src — иллюстрация float RGB (H, W, 3) 0..1. Возвращает слои и маски."""
    frame = src[:H, :W].astype(np.float32)
    shape = (H, W)
    yy, xx = np.mgrid[0:H, 0:W] + 0.5

    dist0 = np.sqrt(((frame - BG) ** 2).sum(-1))
    bg = fill(frame, dist0 < 0.09)
    dist = np.sqrt(((frame - bg) ** 2).sum(-1))
    smooth_bg = bg
    halo = dist < 0.13
    bg = np.where(halo[..., None], frame, bg)
    dist = np.sqrt(((frame - bg) ** 2).sum(-1))
    alpha = np.clip((dist - 0.07) / 0.16, 0, 1)
    cat = alpha > 0.5
    soft = alpha > 0.02
    a3 = np.maximum(alpha, 0.02)[..., None]
    fg = np.clip(np.where(soft[..., None], (frame - (1 - a3) * bg) / a3, frame), 0, 1)

    phone = dilate(poly_mask(PHONE, shape), 4)
    screen = poly_mask(FRAME, shape)
    frame_zone = dilate(screen, 4)  # с запасом: сглаженный край рамки тоже телефон
    phone_soft = np.clip(blur(phone.astype(np.float32), 1) * 2 - 0.5, 0, 1)
    paint_big = dilate(poly_mask(MOUTH_BIG, shape), 3)
    screen_in = erode(poly_mask(SCREEN, shape), 1)  # очищаем ровно то, что потом закроет «фронталка»
    chin = chin_y(xx)
    above = (yy < chin) & ~phone

    lum = frame @ np.array([0.3, 0.59, 0.11], np.float32)

    def paint(img, known, region):
        """Закрашиваем рот мехом вокруг (тёмные нос и контуры в заливку не берём) + зерно меха."""
        fur = known & ~dilate(lum < 0.45, 3)
        patch = fill(img, fur)
        ring = dilate(region, 14) & ~dilate(region, 4) & cat
        hp = frame - blur(blur(frame, 2), 2)
        sigma = float(np.median(np.abs(hp[ring]).max(-1))) * 1.25 if ring.any() else 0.0
        noise = blur(np.random.default_rng(7).normal(0, 1, (H, W, 1)).astype(np.float32), 1)
        noise *= sigma / max(float(noise.std()), 1e-6)
        return np.where(region[..., None], patch + noise, img)

    # Голова.
    head_known = soft & (yy < chin + 6) & ~phone & ~paint_big
    head = paint(fill(fg, head_known), head_known, paint_big)
    hull = dilate(erode(dilate(cat & above, 4), 4), 1) | (soft & above)
    hull &= xx < 680  # левее телефона: края рамки к голове не относятся
    feather = np.clip((chin + 2 - yy) / 2, 0, 1)
    head_alpha = np.where(hull, np.maximum(alpha, paint_big), 0) * feather * ~phone
    head_halo = dilate(hull, 5) & ~hull & (yy < chin) & ~phone & ~soft
    head = np.where(head_halo[..., None], frame, head)
    head_alpha = np.where(head_halo, 1.0, head_alpha)
    bg = np.where(head_halo[..., None], smooth_bg, bg)

    # Телефон с лапой; старый маленький кот с экрана убран — экран залит ровным цветом.
    phone_rgb = np.where(screen_in[..., None], SCREEN_BG, frame)
    phone_alpha = phone_soft * np.maximum(alpha, blur(screen.astype(np.float32), 1))  # рамка с экраном целиком, лапа — по ключу
    # Светлый ореол вокруг телефона на рисунке качается вместе с ним, а не остаётся на фоне.
    phone_halo = phone & ~soft & halo
    phone_rgb = np.where(phone_halo[..., None], frame, phone_rgb)
    phone_alpha = np.where(phone_halo, 1.0, phone_alpha)
    bg = np.where(phone_halo[..., None], smooth_bg, bg)

    # Тело: всё ниже подбородка; под головой — полоса, которая откроется при кивке.
    body_known = soft & (yy >= chin - 6) & ~frame_zone
    body = fill(fg, body_known)
    cat_closed = erode(dilate(cat, 10), 10)
    cols = np.clip(np.round(chin[0] + 10).astype(int), 0, H - 1)
    body_cols = cat[cols, np.arange(W)]
    under = erode(cat_closed, 25) & above & (head_alpha > 0.99) & (yy > chin - 120) & body_cols[None, :]
    # Под телефоном тело (рука, лапа) остаётся — только рамка с экраном уходит в слой телефона.
    body_alpha = np.maximum(alpha * (yy >= chin) * ~frame_zone, blur((under | (cat & ~above)).astype(np.float32), 2) * under)

    return {
        "frame": frame,
        "bg": np.clip(bg, 0, 1),
        "head": np.clip(head, 0, 1),
        "head_alpha": np.clip(head_alpha, 0, 1).astype(np.float32),
        "body": np.clip(body, 0, 1),
        "body_alpha": np.clip(body_alpha, 0, 1).astype(np.float32),
        "phone": np.clip(phone_rgb, 0, 1),
        "phone_alpha": np.clip(phone_alpha, 0, 1).astype(np.float32),
        "paint_big": paint_big,
        "screen": screen_in,
    }
