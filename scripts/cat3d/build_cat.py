"""2.5D-кот Oki для демо без камеры: наша иллюстрация, спроецированная камерой на рельеф, и 3D-рот с шейп-кеями визем.

Слои (plates.py): фон, тело с лапками, голова. Ортокамера стоит так, что на покое кадр совпадает с иллюстрацией
пиксель в пиксель; голова — купол-рельеф, поэтому лёгкий поворот даёт объём без разрывов на краях.
Все материалы — излучение текстуры без света: цвета иллюстрации не меняются. Рот — mouth.py, в цветах рисунка.
Запуск: blender -b --factory-startup -P scripts/cat3d/build_cat.py -- <иллюстрация.png> <out.blend> <папка-для-слоёв>
"""

import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix

sys.dont_write_bytecode = True  # не мусорим __pycache__ в репозитории
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mouth as M  # noqa: E402
import plates as P  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :]
SRC, OUT_BLEND = argv[0], argv[1]
PLATES_DIR = argv[2]
os.makedirs(PLATES_DIR, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection
W, H, S = P.W, P.H, P.S

# --- Слои из иллюстрации ---

src_img = bpy.data.images.load(SRC)
sw, sh = src_img.size
src = np.array(src_img.pixels[:], np.float32).reshape(sh, sw, 4)[::-1, :, :3]  # байты как есть (sRGB)
L = P.build(src)

# Дырка в голове под 3D-рот: сквозь неё видна полость рта.
M.BX, M.BU, M.BD = 0.30, 0.10, 0.30
M.PHILTRUM = True  # тонкая полоска от носа к «ω», как у Oki на лендинге
M.PHIL_RINGS = 7
yy, xx = np.mgrid[0:H, 0:W] + 0.5
mx, my = P.MOUTH
ry = np.where(yy < my, M.BU, M.BD) * S * 0.62
hole = ((xx - mx) / (M.BX * S * 0.62)) ** 2 + ((yy - my) / ry) ** 2 < 1
head_alpha = np.where(hole, 0.0, L["head_alpha"])


def image(name, rgb, colorspace="sRGB"):
    """Слой → PNG в папке слоёв → загружаем обратно и упаковываем в .blend.
    Цвет и прозрачность — отдельные картинки: иначе под нулевой альфой цвет обнуляется."""
    if rgb.ndim == 2:
        rgb = np.repeat(rgb[..., None], 3, -1)
    tmp = bpy.data.images.new(name + "_tmp", W, H, alpha=False)
    tmp.pixels[:] = np.concatenate([rgb, np.ones((H, W, 1), np.float32)], -1)[::-1].ravel()
    path = os.path.join(PLATES_DIR, f"{name}.png")
    tmp.filepath_raw = path
    tmp.file_format = "PNG"
    tmp.save()
    bpy.data.images.remove(tmp)
    img = bpy.data.images.load(path)
    img.name = name
    img.colorspace_settings.name = colorspace
    img.pack()
    return img


IMG_BG = image("plate_bg", L["bg"])
IMG_BODY = image("plate_body", L["body"])
IMG_BODY_A = image("plate_body_alpha", L["body_alpha"], "Non-Color")
IMG_PAW_A = image("plate_paw_alpha", L["paw_alpha"], "Non-Color")
IMG_HEAD = image("plate_head", L["head"])
IMG_HEAD_A = image("plate_head_alpha", head_alpha.astype(np.float32), "Non-Color")

# --- Материалы: только излучение ---


def mat_texture(name, img, alpha_img=None):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Linear"
    tex.extension = "EXTEND"
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(tex.outputs["Color"], em.inputs["Color"])
    if alpha_img:
        ta = nt.nodes.new("ShaderNodeTexImage")
        ta.image = alpha_img
        ta.interpolation = "Linear"
        ta.extension = "EXTEND"
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(ta.outputs["Color"], mix.inputs["Fac"])
        nt.links.new(tr.outputs[0], mix.inputs[1])
        nt.links.new(em.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs["Surface"])
        m.surface_render_method = "DITHERED"  # глубина по пикселям: лапки перед головой
    else:
        nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def lin(h):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def mat_gradient(name, top_hex, bottom_hex, z_top, z_bottom):
    """Полость рта: сверху темнее, к низу теплее — как на иллюстрации (по высоте в координатах рта)."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = z_top
    mr.inputs["From Max"].default_value = z_bottom
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = (*lin(top_hex), 1)
    mix.inputs["B"].default_value = (*lin(bottom_hex), 1)
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def mat_flat(name, hexcol, shade=0.0):
    """Плоский цвет как на рисунке; shade — лёгкое затемнение к краям (объём языка и зубов)."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*lin(hexcol), 1)
    if shade:
        lw = nt.nodes.new("ShaderNodeLayerWeight")
        lw.inputs["Blend"].default_value = 0.5
        ramp = nt.nodes.new("ShaderNodeMix")
        ramp.data_type = "RGBA"
        ramp.inputs["A"].default_value = (*lin(hexcol), 1)
        ramp.inputs["B"].default_value = (*[v * (1 - shade) for v in lin(hexcol)], 1)
        nt.links.new(lw.outputs["Facing"], ramp.inputs["Factor"])
        nt.links.new(ramp.outputs["Result"], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


# --- Меши ---


def grid(name, depth, step=4, mat=None):
    """Сетка на весь кадр: вершины в узлах пикселей, глубина depth(px, py) → y (к камере — минус)."""
    xs = np.arange(0, W + 1, step, dtype=np.float32)
    ys = np.arange(0, H + 1, step, dtype=np.float32)
    gx, gy = np.meshgrid(xs, ys)
    wx, wz = P.to_world(gx, gy)
    wy = depth(gx, gy)
    verts = np.stack([wx, wy, wz], -1).reshape(-1, 3)
    nx = len(xs)
    faces = []
    for j in range(len(ys) - 1):
        for i in range(nx - 1):
            a = j * nx + i
            faces.append((a, a + nx, a + nx + 1, a + 1))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts.tolist(), [], faces)
    uv = me.uv_layers.new(name="uv")
    loops = np.zeros(len(me.loops), np.int64)
    me.loops.foreach_get("vertex_index", loops)
    u = (gx.ravel() / W)[loops]
    v = (1 - gy.ravel() / H)[loops]
    uv.data.foreach_set("uv", np.stack([u, v], -1).ravel())
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


grid("bg", lambda x, y: np.full_like(x, 2.0), step=120, mat=mat_texture("bg", IMG_BG))

# Тело за головой, лапки — отдельным слоем перед ней (без ступенек глубины в одной сетке).
grid("body", lambda x, y: np.full_like(x, 0.25), step=8, mat=mat_texture("body", IMG_BODY, IMG_BODY_A))
grid("paws", lambda x, y: np.full_like(x, -0.8), step=8, mat=mat_texture("paws", IMG_BODY, IMG_PAW_A))

head_root = bpy.data.objects.new("head_root", None)
col.objects.link(head_root)
pivot_x, pivot_z = P.to_world(320, 640)
head_root.location = (pivot_x, 0.4, pivot_z)  # шея за плоскостью головы
bpy.context.view_layer.update()
head_root["base"] = list(head_root.location)
ROOT_INV = head_root.matrix_world.inverted()

head = grid("head", lambda x, y: -P.dome_depth(x, y), step=3, mat=mat_texture("head", IMG_HEAD, IMG_HEAD_A))
head.parent = head_root
head.matrix_parent_inverse = ROOT_INV

# --- Рот ---

mwx, mwz = P.to_world(*P.MOUTH)
dz = mwz - M.ZC


def surf(x, z):
    px, py = (x + mwx) * S + W / 2, H / 2 - (z + dz) * S
    return float(-P.dome_depth(px, py))


poses, faces, mats, _colors, meta = M.build(surf)
me = bpy.data.meshes.new("mouth")
me.from_pydata([tuple(v) for v in poses["rest"]], [], [tuple(f) for f in faces])
me.validate()
for m in (
    mat_gradient("lip_inner", "#6a130c", "#8e2016", M.ZC + 0.03, M.ZC - 0.12),
    mat_flat("lip", "#4f1c04"),  # контур как у глаз на иллюстрации
    mat_texture("muzzle", IMG_HEAD),
    mat_flat("teeth", "#fff7ee", shade=0.12),
    mat_flat("tongue", "#ff7d6b", shade=0.3),
    mat_gradient("cavity", "#5e110b", "#a82a22", M.ZC + 0.04, M.ZC - 0.17),
):
    me.materials.append(m)
me.polygons.foreach_set("material_index", mats)
uv = me.uv_layers.new(name="uv")
for loop in me.loops:
    x, _, z = poses["rest"][loop.vertex_index]
    px, py = (x + mwx) * S + W / 2, H / 2 - (z + dz) * S
    uv.data[loop.index].uv = (px / W, 1 - py / H)
me.shade_smooth()
mouth = bpy.data.objects.new("mouth", me)
col.objects.link(mouth)
mouth.location = (mwx, 0, dz)
mouth.parent = head_root
mouth.matrix_parent_inverse = ROOT_INV
sub = mouth.modifiers.new("subsurf", "SUBSURF")
sub.levels = sub.render_levels = 1
mouth.shape_key_add(name="rest", from_mix=False)
for name in M.ORDER[1:]:
    sk = mouth.shape_key_add(name=name, from_mix=False)
    sk.value = 0.0
    for i, co in enumerate(poses[name]):
        sk.data[i].co = co
mouth["meta"] = json.dumps(meta)

# --- Камера и рендер ---

cam_data = bpy.data.cameras.new("cam")
cam_data.type = "ORTHO"
cam_data.sensor_fit = "VERTICAL"
cam_data.ortho_scale = H / S
cam_data.clip_end = 100
cam = bpy.data.objects.new("cam", cam_data)
col.objects.link(cam)
cam.location = (0, -20, 0)
cam.matrix_world = Matrix.Translation((0, -20, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X")
scene.camera = cam

world = bpy.data.worlds.new("world")
scene.world = world
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.0

r = scene.render
r.engine = "BLENDER_EEVEE"
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.fps = 24
r.film_transparent = False
r.filter_size = 0.5  # почти без размытия текстуры, но с мягким краем губ
r.dither_intensity = 0.0
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGB"
scene.eevee.taa_render_samples = 64
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"

bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
print("saved", OUT_BLEND)
