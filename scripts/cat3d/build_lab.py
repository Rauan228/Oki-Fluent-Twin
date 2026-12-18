"""2.5D-сцена для лендинга, вкладка «Запись»: Oki снимает себя на телефон (public/img/landing/lab-rec.webp).

Как build_cat.py: слои иллюстрации на рельефе под ортокамерой (на покое кадр = рисунок), всё без света.
Слои (plates_lab.py): фон, тело, голова (кивает), телефон с лапой (покачивается).
Два 3D-рта (mouth.py) с одинаковыми шейп-кеями: у большого кота и у маленького на экране телефона.
Запуск: blender -b --factory-startup -P scripts/cat3d/build_lab.py -- <lab-rec.png> <out.blend> <папка-для-слоёв>
"""

import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True  # не мусорим __pycache__ в репозитории
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mouth as M  # noqa: E402
import plates_lab as P  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :]
SRC, OUT_BLEND = argv[0], argv[1]
PLATES_DIR = argv[2]
os.makedirs(PLATES_DIR, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection
W, H, S = P.W, P.H, P.S

src_img = bpy.data.images.load(SRC)
sw, sh = src_img.size
src = np.array(src_img.pixels[:], np.float32).reshape(sh, sw, 4)[::-1, :, :3]
L = P.build(src)

# Мордочка у этого кота меньше по высоте: до носа ~20 px.
M.BX, M.BU, M.BD = 0.25, 0.07, 0.30
M.PHILTRUM = True
M.PHIL_RINGS = 7
yy, xx = np.mgrid[0:H, 0:W] + 0.5


def hole(center, scale=1.0):
    """Дырка под 3D-рот: сквозь неё видна полость рта (её закрывает кожа рта по краю)."""
    mx, my = center
    ry = np.where(yy < my, M.BU, M.BD) * S * 0.62 * scale
    return ((xx - mx) / (M.BX * S * 0.62 * scale)) ** 2 + ((yy - my) / ry) ** 2 < 1


head_alpha = np.where(hole(P.MOUTH), 0.0, L["head_alpha"])
phone_alpha = np.where(hole(P.MOUTH_SMALL_AT, P.SMALL_SCALE), 0.0, L["phone_alpha"])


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


IMG_BG = image("plate_bg", L["bg"])
IMG_BODY = image("plate_body", L["body"])
IMG_BODY_A = image("plate_body_alpha", L["body_alpha"], "Non-Color")
IMG_HEAD = image("plate_head", L["head"])
IMG_HEAD_A = image("plate_head_alpha", head_alpha.astype(np.float32), "Non-Color")
IMG_PHONE = image("plate_phone", L["phone"])
IMG_PHONE_A = image("plate_phone_alpha", phone_alpha.astype(np.float32), "Non-Color")

grid("bg", lambda x, y: np.full_like(x, 2.0), step=120, mat=mat_texture("bg", IMG_BG))
grid("body", lambda x, y: np.full_like(x, 0.4), step=8, mat=mat_texture("body", IMG_BODY, IMG_BODY_A))


def root(name, px, py, depth):
    ob = bpy.data.objects.new(name, None)
    col.objects.link(ob)
    x, z = P.to_world(px, py)
    ob.location = (x, depth, z)
    bpy.context.view_layer.update()
    ob["base"] = list(ob.location)
    return ob, ob.matrix_world.inverted()


def attach(ob, parent, inv):
    ob.parent = parent
    ob.matrix_parent_inverse = inv
    return ob


head_root, HEAD_INV = root("head_root", *P.NECK, 0.4)  # шея за плоскостью головы
phone_root, PHONE_INV = root("phone_root", *P.WRIST, -0.9)  # запястье
attach(grid("head", lambda x, y: -P.dome_depth(x, y), step=3, mat=mat_texture("head", IMG_HEAD, IMG_HEAD_A)), head_root, HEAD_INV)
attach(grid("phone", lambda x, y: np.full_like(x, -0.9), step=8, mat=mat_texture("phone", IMG_PHONE, IMG_PHONE_A)), phone_root, PHONE_INV)

MOUTH_MATS = lambda skin: (  # noqa: E731
    mat_gradient("lip_inner", "#6a130c", "#8e2016", M.ZC + 0.03, M.ZC - 0.12),
    mat_flat("lip", "#4f1c04"),
    skin,
    mat_flat("teeth", "#fff7ee", shade=0.12),
    mat_flat("tongue", "#ff7d6b", shade=0.3),
    mat_gradient("cavity", "#5e110b", "#a82a22", M.ZC + 0.04, M.ZC - 0.17),
)


def make_mouth(name, surf, matrix, skin_mat, parent, inv):
    """Рот с шейп-кеями визем; UV кожи — по положению на покое в кадре (текстура слоя под ним)."""
    poses, faces, mats, _colors, meta = M.build(surf)
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in poses["rest"]], [], [tuple(f) for f in faces])
    me.validate()
    for m in MOUTH_MATS(skin_mat):
        me.materials.append(m)
    me.polygons.foreach_set("material_index", mats)
    uv = me.uv_layers.new(name="uv")
    for loop in me.loops:
        w = matrix @ Vector(poses["rest"][loop.vertex_index])
        px, py = w.x * S + W / 2, H / 2 - w.z * S
        uv.data[loop.index].uv = (px / W, 1 - py / H)
    me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    ob.matrix_world = matrix
    attach(ob, parent, inv)
    ob.matrix_world = matrix
    sub = ob.modifiers.new("subsurf", "SUBSURF")
    sub.levels = sub.render_levels = 1
    ob.shape_key_add(name="rest", from_mix=False)
    for nm in M.ORDER[1:]:
        sk = ob.shape_key_add(name=nm, from_mix=False)
        sk.value = 0.0
        for i, co in enumerate(poses[nm]):
            sk.data[i].co = co
    ob["meta"] = json.dumps(meta)
    return ob


# Большой рот — на куполе головы.
mwx, mwz = P.to_world(*P.MOUTH)
dz = mwz - M.ZC


def surf_big(x, z):
    px, py = (x + mwx) * S + W / 2, H / 2 - (z + dz) * S
    return float(-P.dome_depth(px, py))


make_mouth("mouth", surf_big, Matrix.Translation((mwx, 0, dz)), mat_texture("muzzle", IMG_HEAD), head_root, HEAD_INV)

# Маленький — на экране телефона: тот же рот, в масштабе и с наклоном телефона.
sx, sz = P.to_world(*P.MOUTH_SMALL_AT)
k = P.SMALL_SCALE
rot = Matrix.Rotation(math.radians(P.SMALL_TILT), 4, "Y")
small = Matrix.Translation((sx, -0.903, sz)) @ rot @ Matrix.Scale(k, 4) @ Matrix.Translation((0, 0, -M.ZC))
make_mouth("mouth_small", lambda x, z: 0.0, small, mat_texture("muzzle_small", IMG_PHONE), phone_root, PHONE_INV)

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
r.filter_size = 0.5
r.dither_intensity = 0.0
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGB"
scene.eevee.taa_render_samples = 64
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"

bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
print("saved", OUT_BLEND)
