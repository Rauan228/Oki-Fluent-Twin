"""Рот кота Oki: губы, внутренняя сторона губ, полость, зубы, язык (и спинка носа) одной сеткой.

Каждая визема — набор параметров; из них считаются позиции всех вершин при одной топологии,
build_cat.py превращает их в шейп-кеи. Отдельно не запускается: импортируется из build_cat.py.
"""

import math

ZC = -0.36  # центр рта по высоте, голова ~ единичная сфера
N = 80  # сегментов по кругу; кратно 20 → в точках контура MediaPipe есть вершины
BX, BU, BD = 0.40, 0.24, 0.36  # полуоси мордочки: по ширине, вверх, вниз (build_cat.py подгоняет под лицо)
PHILTRUM = True  # полоска от носа к губе

# W — полуширина щели, Hu/Hl — раскрытие верхней/нижней губы, Tu/Tl/Tc — толщина губ (верх/низ/уголки),
# prot — губы вперёд, cz — уголки вверх, cback — уголки назад (улыбка), tuck — нижняя губа под зубы,
# jaw — опускание челюсти, tdy/tdz — кончик языка (назад/вверх), tfat — кончик языка толще и шире.
BASE = dict(W=0.13, Hu=-0.003, Hl=-0.003, Tu=0.016, Tl=0.019, Tc=0.008, prot=0.0, cz=0.008, cback=0.0, tuck=0.0, jaw=0.0, tdy=0.0, tdz=0.0, tfat=0.0)

VISEMES = {
    "rest": {},
    # Открытый «а»: челюсть вниз, видны оба ряда зубов и язык.
    "A": dict(W=0.15, Hu=0.05, Hl=0.17, jaw=0.15, Tu=0.014, Tl=0.016, cz=0.0, tdz=-0.01),
    # Широкий «и/э»: уголки в стороны и назад, щель узкая.
    "E": dict(W=0.20, Hu=0.035, Hl=0.06, jaw=0.045, cback=0.03, cz=0.02, Tu=0.012, Tl=0.014, Tc=0.006, tdz=0.02),
    # Округлый «о».
    "O": dict(W=0.085, Hu=0.06, Hl=0.10, jaw=0.08, prot=0.06, Tu=0.03, Tl=0.032, Tc=0.026, cz=0.0),
    # /w/ и «у»: губы трубочкой вперёд, маленькое круглое отверстие.
    "W": dict(W=0.05, Hu=0.028, Hl=0.032, jaw=0.025, prot=0.12, Tu=0.04, Tl=0.042, Tc=0.036, cz=0.0),
    # /f/ /v/: верхняя губа приподнята, нижняя подвёрнута под верхние зубы.
    "FV": dict(W=0.15, Hu=0.05, Hl=-0.006, jaw=0.02, tuck=1.0, Tu=0.016, Tl=0.007, cz=0.0),
    # /θ/ /ð/: кончик языка между зубами.
    "TH": dict(W=0.14, Hu=0.035, Hl=0.045, jaw=0.035, Tu=0.015, Tl=0.017, tdy=-0.13, tdz=0.06, tfat=1.6),
    # /m/ /b/ /p/: губы сомкнуты и чуть поджаты.
    "MBP": dict(W=0.125, Hu=-0.004, Hl=-0.004, Tu=0.013, Tl=0.015, prot=-0.008, cz=0.006),
    # /l/ /t/ /d/ /n/: рот приоткрыт, кончик языка за верхними зубами.
    "LTDN": dict(W=0.14, Hu=0.03, Hl=0.07, jaw=0.06, cz=0.008, tdy=-0.031, tdz=0.121),
    # /s/ /z/: зубы почти сомкнуты, губы чуть растянуты.
    "SZ": dict(W=0.165, Hu=0.03, Hl=0.032, jaw=0.012, cback=0.015, cz=0.014, Tu=0.013, Tl=0.015, tdz=0.03),
    # /r/: губы слегка округлены, язык собран назад.
    "R": dict(W=0.095, Hu=0.035, Hl=0.06, jaw=0.05, prot=0.05, Tu=0.028, Tl=0.03, Tc=0.022, cz=0.0, tdy=0.02, tdz=0.03),
}
ORDER = list(VISEMES)

# Полость рта — «мешок» от края щели вглубь, сужается: виден только сквозь щель и не протыкает кожу.
# (глубина, сжатие по x, по z вверх, по z вниз)
BAG = [(0.27, 0.22, 0.2, 0.3), (0.2, 0.6, 0.5, 0.85), (0.13, 0.82, 0.75, 0.97), (0.07, 0.93, 0.9, 1.0), (0.035, 0.97, 0.95, 1.0)]
# Кольца от глубины рта наружу: полость, полоса губ (b: 0 — край щели, 1 — внешний контур), кожа мордочки.
RINGS = [("bag", i) for i in range(len(BAG))] + [("lip", b) for b in (0.0, 0.2, 0.45, 0.7, 1.0)] + [
    ("skin", s) for s in (0.07, 0.16, 0.28, 0.42, 0.58, 0.74, 0.88, 1.0)
]
R_INNER = len(BAG)  # кольцо края щели
R_OUTER = R_INNER + 4  # внешний контур губ
MAT = {"sleeve": 0, "lip": 1, "skin": 2, "teeth": 3, "tongue": 4, "cavity": 5}

# sRGB; build_cat.py переводит в линейные.
CREAM = (1.0, 0.78, 0.55)
ORANGE = (0.988, 0.545, 0.078)


def params(name):
    p = dict(BASE)
    p.update(VISEMES[name])
    return p


def _lerp(a, b, t):
    return a + (b - a) * t


def _smooth(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def theta(j):
    return 2 * math.pi * j / N


def inner(p, th):
    c, s = math.cos(th), math.sin(th)
    x = p["W"] * c
    z = ZC + (p["Hu"] * s if s >= 0 else p["Hl"] * s)
    return x, z + p["cz"] * abs(c) ** 3


def outer(p, th):
    c, s = math.cos(th), math.sin(th)
    x, z = inner(p, th)
    t = p["Tu"] if s >= 0 else p["Tl"]
    return x + p["Tc"] * c, z + math.copysign(t * abs(s) ** 0.8, s)


def boundary(th):
    s = math.sin(th)
    return BX * math.cos(th), ZC + (BU if s >= 0 else BD) * s


def bulge(x, z, s):
    """Объём мордочки над поверхностью головы (на покое): подушечки «ω» и подбородок; край уходит внутрь."""
    b = 0.04 * (1 - s * s) ** 2 - 0.014 * s**8
    for sx in (-1, 1):
        b += 0.028 * math.exp(-(((x - sx * 0.095) / 0.085) ** 2 + ((z - (ZC + 0.085)) / 0.06) ** 2))
    b += 0.015 * math.exp(-((x / 0.12) ** 2 + ((z - (ZC - 0.21)) / 0.07) ** 2))
    return b


def ellipsoid(center, radii, seg=24, rings=14, e1=1.0, e2=1.0, phi_max=math.pi):
    """Суперэллипсоид с полюсом вдоль -y (вперёд). Возвращает вершины, грани и локальные координаты."""
    cx, cy, cz = center
    rx, ry, rz = radii
    sp = lambda v, e: math.copysign(abs(v) ** e, v)
    verts, local = [], []
    for i in range(rings + 1):
        phi = phi_max * i / rings
        for j in range(seg):
            lam = 2 * math.pi * j / seg
            lx = sp(math.sin(phi), e1) * sp(math.cos(lam), e2)
            lz = sp(math.sin(phi), e1) * sp(math.sin(lam), e2)
            ly = -sp(math.cos(phi), e1)
            local.append((lx, ly, lz))
            verts.append((cx + rx * lx, cy + ry * ly, cz + rz * lz))
    faces = []
    for i in range(rings):
        for j in range(seg):
            a, b = i * seg + j, i * seg + (j + 1) % seg
            faces.append((a, a + seg, b + seg, b))
    return verts, faces, local


def build(surf):
    """surf(x, z) → y передней поверхности головы. Возвращает позы, грани, материалы, цвета и служебные индексы."""
    rest = params("rest")

    # Покой: опорные точки внешнего контура и кожи — от них считаются объём и спад деформации.
    rest_outer = [outer(rest, theta(j)) for j in range(N)]

    def lips_and_skin(p):
        pts = [[None] * N for _ in RINGS]
        for j in range(N):
            th = theta(j)
            c, s = math.cos(th), math.sin(th)
            ix, iz = inner(p, th)
            ox, oz = outer(p, th)
            rox, roz = rest_outer[j]
            bx, bz = boundary(th)
            b0 = bulge(rox, roz, 0.0)
            t_here = p["Tc"] + ((p["Tu"] if s >= 0 else p["Tl"]) - p["Tc"]) * abs(s)
            prot = p["prot"] * (0.75 + 0.25 * abs(s))
            back = p["cback"] * c**4
            low = max(0.0, -s)
            tuck = p["tuck"] * low**0.5
            for r, (kind, v) in enumerate(RINGS):
                if kind == "lip":
                    x, z = _lerp(ix, ox, v), _lerp(iz, oz, v)
                    fwd = (0.012 + 0.75 * t_here) * math.sin(math.pi * (0.25 + 0.75 * v)) * (1 - 0.6 * tuck)
                    y = surf(x, z) - b0 - fwd - prot + back + tuck * (0.05 * (1 - v) + 0.02 * v)
                elif kind == "skin":
                    # Кожа: покойная сетка + смещение контура губ, затухающее к краю мордочки.
                    e = 2.0 - 0.85 * low
                    fall = (1 - v) ** e
                    rx_, rz_ = _lerp(rox, bx, v), _lerp(roz, bz, v)
                    x, z = rx_ + (ox - rox) * fall, rz_ + (oz - roz) * fall
                    y = surf(x, z) - bulge(rx_, rz_, v) - (prot + tuck * 0.02) * (1 - v) ** 2 + back * (1 - v) ** 2
                else:
                    continue
                pts[r][j] = (x, y, z)
            # Полость повторяет форму щели и уходит вглубь.
            ex, ey, ez = pts[R_INNER][j]
            for r, (kind, v) in enumerate(RINGS):
                if kind == "bag":
                    depth, fx, fu, fl = BAG[v]
                    pts[r][j] = (ex * fx, ey + depth, ZC + (ez - ZC) * (fu if ez >= ZC else fl))
        return pts

    rest_pts = lips_and_skin(rest)
    y0 = rest_pts[R_INNER][N // 4][1]  # край верхней губы по центру на покое

    # Зубы, язык, полость: базовая геометрия + смещение по параметрам виземы.
    parts = []  # (verts, faces, mat, delta(p, v, local))

    def add(verts, faces, mat, delta, local=None):
        parts.append((verts, faces, mat, delta, local or [None] * len(verts)))

    teeth_front, teeth_bottom = y0 + 0.028, ZC - 0.003
    for sx in (-1, 1):
        v, f, _ = ellipsoid((sx * 0.025, teeth_front + 0.015, ZC + 0.038), (0.023, 0.015, 0.041), seg=16, rings=10, e1=0.45, e2=0.45)
        add(v, f, MAT["teeth"], lambda p, v, l: (0, 0, 0))

    tc = (0.0, y0 + 0.2, ZC - 0.05)
    tr = (0.085, 0.11, 0.032)
    v, f, _ = ellipsoid(tc, tr, seg=24, rings=16)

    def tongue(p, v, l):
        k = min(1.0, max(0.0, (tc[1] - v[1]) / tr[1])) ** 1.3
        fat = p["tfat"] * k
        return (v[0] * fat * 0.4, p["tdy"] * k + 0.1 * p["jaw"], p["tdz"] * k - 0.6 * p["jaw"] + (v[2] - tc[2]) * fat)

    add(v, f, MAT["tongue"], tongue)

    def pose(name):
        p = params(name)
        pts = lips_and_skin(p)
        out = [pt for ring in pts for pt in ring]
        deep = pts[0]
        out.append((0.0, sum(q[1] for q in deep) / N + 0.02, sum(q[2] for q in deep) / N))
        # Спинка носа: тёмная полоска по центральному столбцу кожи над губой (если у лица она есть).
        if PHILTRUM:
            col = [pts[R_OUTER][N // 4]] + [pts[r][N // 4] for r in range(R_OUTER + 1, R_OUTER + 6)]
            for x, y, z in col:
                out += [(x - 0.0045, y - 0.004, z), (x + 0.0045, y - 0.004, z)]
        for verts, _, _, delta, local in parts:
            for vv, ll in zip(verts, local):
                d = delta(p, vv, ll)
                out.append((vv[0] + d[0], vv[1] + d[1], vv[2] + d[2]))
        return out

    # Топология.
    faces, mats = [], []
    nr = len(RINGS)
    for r in range(nr - 1):
        kind = RINGS[r + 1][0]
        if RINGS[r][0] == "bag":
            kind = "sleeve" if r >= R_INNER - 2 else "cavity"
        for j in range(N):
            a, b = r * N + j, r * N + (j + 1) % N
            faces.append((a, a + N, b + N, b))
            mats.append(MAT[kind])
    cap = nr * N
    for j in range(N):
        faces.append((cap, (j + 1) % N, j))
        mats.append(MAT["cavity"])
    base = cap + 1
    if PHILTRUM:
        for k in range(5):
            a = base + 2 * k
            faces.append((a, a + 1, a + 3, a + 2))
            mats.append(MAT["lip"])
        base += 12
    for verts, fs, mat, _, _ in parts:
        for face in fs:
            faces.append(tuple(base + i for i in face))
            mats.append(mat)
        base += len(verts)

    # Цвет кожи мордочки: кремовый у рта, к краю — цвет головы (шов не виден).
    colors = []
    for r, (kind, v) in enumerate(RINGS):
        t = _smooth(0.3, 0.92, v) if kind == "skin" else 0.0
        colors += [tuple(_lerp(a, b, t) for a, b in zip(CREAM, ORANGE))] * N
    colors += [ORANGE] * (base - len(colors))

    # Точки контура в порядке MediaPipe: левый уголок кадра → нижняя губа → правый уголок → верхняя губа.
    def contour(ring):
        idx = []
        for k in range(20):
            th = math.pi + k * math.pi / 10 if k <= 10 else (k - 10) * math.pi / 10
            idx.append(ring * N + round(th / (2 * math.pi) * N) % N)
        return idx

    meta = {
        "outer": contour(R_OUTER),
        "inner": contour(R_INNER),
        "inner_top": R_INNER * N + N // 4,
        "inner_bottom": R_INNER * N + 3 * N // 4,
        "inner_left": R_INNER * N + N // 2,
        "inner_right": R_INNER * N,
        "outer_top": R_OUTER * N + N // 4,
        "teeth_front": teeth_front,
        "teeth_bottom": teeth_bottom,
        "zc": ZC,
        # Профиль лица по центру: нужен, чтобы отличить «губа ушла назад под зубы» от «челюсть опустилась».
        "surf": [[round(ZC + 0.08 - 0.01 * k, 3), round(surf(0.0, ZC + 0.08 - 0.01 * k), 4)] for k in range(45)],
    }
    poses = {name: pose(name) for name in ORDER}
    return poses, faces, mats, colors, meta
