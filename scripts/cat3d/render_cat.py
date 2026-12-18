"""Рендер 3D-кота по таймлайну визем + контур губ и blendshapes из геометрии каждого кадра.

Таймлайн (JSON): {"fps": 24, "frames": [{"w": {"A": 0.4, ...}, "head": [rx, ry, rz], "bob": dz, "phone": [rx, ry, rz]}, ...]}.
Сцена лендинга (build_lab.py): веса визем получают оба рта, «phone» качает телефон.
Запуск:
  blender -b <cat.blend> -P scripts/cat3d/render_cat.py -- timeline.json <папка-кадров> [lips.json]
  blender -b <cat.blend> -P scripts/cat3d/render_cat.py -- --stills <папка> [камера-крупно]   # все виземы по отдельности
"""

import json
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
scene = bpy.context.scene
mouth = bpy.data.objects["mouth"]
meta = json.loads(mouth["meta"])
keys = mouth.data.shape_keys.key_blocks
NAMES = [k.name for k in keys][1:]
head_root = bpy.data.objects["head_root"]
base = list(head_root.get("base", head_root.location))
mouths = [o for o in bpy.data.objects if o.name.startswith("mouth") and o.data.shape_keys]
phone_root = bpy.data.objects.get("phone_root")
cam = scene.camera
REST_W = meta.get("rest_w", 0.13)  # полуширина щели на покое (mouth.BASE)


def mixed(i, w):
    """Позиция вершины рта с учётом весов шейп-кеев (без модификаторов) в локальных координатах."""
    base = keys[0].data[i].co
    co = base.copy()
    for name, val in w.items():
        if val:
            co += (keys[name].data[i].co - base) * val
    return co


def surf_y(z):
    tab = meta["surf"]  # z убывает
    for (z0, y0), (z1, y1) in zip(tab, tab[1:]):
        if z1 <= z <= z0:
            return y0 + (y1 - y0) * (z - z0) / (z1 - z0)
    return tab[0][1] if z > tab[0][0] else tab[-1][1]


def measure(w):
    """Blendshapes в духе MediaPipe — из реальной геометрии кадра."""
    top, bot = mixed(meta["inner_top"], w), mixed(meta["inner_bottom"], w)
    left, right = mixed(meta["inner_left"], w), mixed(meta["inner_right"], w)
    otop_rest, otop = keys[0].data[meta["outer_top"]].co, mixed(meta["outer_top"], w)
    gap = max(0.0, top.z - bot.z)
    half_w = (right.x - left.x) / 2
    prot = max(0.0, otop_rest.y - otop.y)
    roundness = min(1.0, max(0.0, (REST_W - half_w) / (REST_W - 0.05)))
    fwd = min(1.0, prot / 0.12)
    # Нижняя губа под верхними зубами: край губы ушёл назад относительно поверхности лица
    # и стоит на высоте кромки зубов.
    bot_rest = keys[0].data[meta["inner_bottom"]].co
    depth = lambda p: p.y - surf_y(p.z)
    behind = min(1.0, max(0.0, (depth(bot) - depth(bot_rest)) / 0.045))
    level = max(0.0, 1 - abs(bot.z - meta["teeth_bottom"]) / 0.06)
    clamp = lambda v: round(min(1.0, max(0.0, v)), 3)
    return {
        "jawOpen": clamp(gap / 0.3),
        "mouthPucker": clamp(0.05 + 0.65 * (0.5 * roundness + 0.5 * fwd)),
        "mouthFunnel": clamp(0.05 + 0.55 * fwd * min(1.0, gap / 0.05)),
        "mouthRollLower": clamp(0.05 + 0.75 * behind * (0.4 + 0.6 * level)),
    }


def project(w):
    mw = mouth.matrix_world
    pts = []
    for idx in meta["outer"] + meta["inner"]:
        p = world_to_camera_view(scene, cam, mw @ mixed(idx, w))
        pts += [round(p.x, 4), round(1 - p.y, 4)]
    return pts


def apply(fr, frame=None):
    w = fr.get("w", {})
    for m in mouths:
        kb = m.data.shape_keys.key_blocks
        for name in NAMES:
            kb[name].value = w.get(name, 0.0)
            if frame is not None:
                kb[name].keyframe_insert("value", frame=frame)
    head_root.rotation_euler = fr.get("head", (0, 0, 0))
    head_root.location = (base[0], base[1], base[2] + fr.get("bob", 0.0))
    if phone_root:
        phone_root.rotation_euler = fr.get("phone", (0, 0, 0))
    if frame is not None:
        head_root.keyframe_insert("rotation_euler", frame=frame)
        head_root.keyframe_insert("location", frame=frame)
        if phone_root:
            phone_root.keyframe_insert("rotation_euler", frame=frame)


if argv[0] == "--stills":
    out = argv[1]
    os.makedirs(out, exist_ok=True)
    if len(argv) > 2:
        # Крупный план рта: ортокамера над центром рта.
        c = mouth.matrix_world @ Vector((0, 0, meta.get("zc", -0.36)))
        cam.data.ortho_scale = 0.9
        cam.location.x, cam.location.z = c.x, c.z - 0.05
    for name in ["rest"] + NAMES:
        apply({"w": {name: 1.0} if name != "rest" else {}})
        scene.render.filepath = os.path.join(out, f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print("bs", name, measure({name: 1.0} if name != "rest" else {}))
    sys.exit(0)

timeline = json.load(open(argv[0]))
out = argv[1]
lips_out = argv[2] if len(argv) > 2 else None
os.makedirs(out, exist_ok=True)
frames = timeline["frames"]
scene.render.fps = timeline.get("fps", 24)
scene.frame_start, scene.frame_end = 0, len(frames) - 1
for n, fr in enumerate(frames):
    apply(fr, n)

if phone_root and "screen" in phone_root:
    # Сцена лендинга: где в кадре экран телефона (контур и четыре угла) — для compose_lab.py.
    rest_inv = Matrix([phone_root["rest_inv"][i * 4 : i * 4 + 4] for i in range(4)])
    py_ = phone_root["plane_y"]
    shots = []
    for n in range(len(frames)):
        scene.frame_set(n)
        m = phone_root.matrix_world @ rest_inv

        def pix(pts):
            out = []
            for x, z in pts:
                p = world_to_camera_view(scene, cam, m @ Vector((x, py_, z)))
                out.append([round(p.x * scene.render.resolution_x, 2), round((1 - p.y) * scene.render.resolution_y, 2)])
            return out

        shots.append({"screen": pix(phone_root["screen"]), "quad": pix(phone_root["quad"])})
    json.dump(shots, open(os.path.join(out, "screen.json"), "w"))
    print("screen", len(shots))

if lips_out:
    data = []
    for n, fr in enumerate(frames):
        scene.frame_set(n)
        w = fr.get("w", {})
        data.append({"t": round(n / scene.render.fps, 3), "bs": measure(w), "lips": project(w)})
    json.dump(data, open(lips_out, "w"))
    print("lips", lips_out, len(data))

scene.render.filepath = os.path.join(out, "f")
bpy.ops.render.render(animation=True)
print("rendered", len(frames))
