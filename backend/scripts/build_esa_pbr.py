"""Blender 后台：把 ESA SciFleet 官方模型（FBX/OBJ + PBR 贴图）重建成完整 PBR 材质并导出 Draco GLB。
（贝皮可伦坡号 = bepi_mcs.fbx + 4 套 PBR 贴图；太阳轨道器 = 低模 OBJ + 面板金属度贴图。贴图缩到 1024，JPEG 84。）
输出尺度已换算成米（第 4 个参数 = 最大外廓），CRAFT_MODELS 里 scale 填 1。
用法：blender -b --python build_esa_pbr.py -- <bepi|solo> <esa 目录> <输出.glb> <目标最大外廓(米)>
"""
import sys
import os
import bpy

kind, root, out, target_size = sys.argv[sys.argv.index("--") + 1:][:4]
target_size = float(target_size)
MAXTEX = 1024

bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path, non_color=False):
    img = bpy.data.images.load(path, check_existing=True)
    if max(img.size) > MAXTEX:
        img.scale(MAXTEX, MAXTEX)
    img.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    return img


def rebuild(mat, base, metallic=None, roughness=None, normal=None, rough_value=0.55):
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

    def tex(path, non_color):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = load(path, non_color)
        return n

    if base:
        nt.links.new(tex(base, False).outputs["Color"], bsdf.inputs["Base Color"])
    if metallic:
        nt.links.new(tex(metallic, True).outputs["Color"], bsdf.inputs["Metallic"])
    else:
        bsdf.inputs["Metallic"].default_value = 0.0
    if roughness:
        nt.links.new(tex(roughness, True).outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = rough_value
    if normal:
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(tex(normal, True).outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])


def sets(folder, prefix, size_dir=""):
    d = os.path.join(root, folder, size_dir) if size_dir else os.path.join(root, folder)
    return {k: os.path.join(d, f"{prefix}_{k}.png") for k in ("BaseColor", "Metallic", "Roughness", "Normal")}


if kind == "bepi":
    bpy.ops.import_scene.fbx(filepath=os.path.join(root, "bepi", "bepi_mcs.fbx"))
    base = os.path.join(root, "bepi", "bepi_mcs_textures")
    texsets = {
        "mmo": sets(os.path.join("bepi", "bepi_mcs_textures", "bepi_mmo_textures"), "T_SM_MMO_02", "2K"),
        "mpo": sets(os.path.join("bepi", "bepi_mcs_textures", "bepi_mpo_textures"), "T_SM_Bepi_MPO", "4K"),
        "mtm": sets(os.path.join("bepi", "bepi_mcs_textures", "bepi_mtm_textures"), "SM_MTM"),
        "shield": sets(os.path.join("bepi", "bepi_mcs_textures", "bepi_shield_textures"), "T_SunShield"),
    }
    for mat in bpy.data.materials:
        name = mat.name.lower()
        key = "mmo" if "mmo" in name else "mpo" if "mpo" in name else "mtm" if "mtm" in name else "shield" if "shield" in name else None
        if key is None:
            continue
        t = texsets[key]
        ok = {k: (v if os.path.exists(v) else None) for k, v in t.items()}
        rebuild(mat, ok["BaseColor"], ok["Metallic"], ok["Roughness"], ok["Normal"])
        print("PBR", mat.name, key, {k: bool(v) for k, v in ok.items()})
else:
    bpy.ops.wm.obj_import(filepath=os.path.join(root, "solo", "solar_orbiter.obj"))
    d = os.path.join(root, "solo", "solar_orbiter_textures")
    metal = {"panels": "panels_metalness.png", "x_z2": "x_z2_metalness.png", "x_y2": "x_y2_metalness.png", "y_x2": "y_x2_metalness.png"}
    for mat in bpy.data.materials:
        # 取原材质里已有的基础色贴图文件名
        base_name = None
        if mat.use_nodes and mat.node_tree:
            for n in mat.node_tree.nodes:
                if n.bl_idname == "ShaderNodeTexImage" and n.image:
                    base_name = os.path.basename(n.image.filepath)
                    break
        base_path = os.path.join(d, base_name) if base_name else None
        stem = os.path.splitext(base_name)[0] if base_name else ""
        m = os.path.join(d, metal[stem]) if stem in metal and os.path.exists(os.path.join(d, metal[stem])) else None
        rebuild(mat, base_path if base_path and os.path.exists(base_path) else None, metallic=m, rough_value=0.45 if m else 0.62)
        print("PBR", mat.name, stem, "metal" if m else "")

# 统一尺度：把整体缩放到目标最大外廓（米），并移到原点
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
from mathutils import Vector
mins = Vector((1e18,) * 3)
maxs = Vector((-1e18,) * 3)
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        mins = Vector((min(mins[i], w[i]) for i in range(3)))
        maxs = Vector((max(maxs[i], w[i]) for i in range(3)))
span = max(maxs[i] - mins[i] for i in range(3))
k = target_size / span
print("SPAN", span, "scale", k)
for o in list(bpy.data.objects):
    if o.type not in {"MESH", "EMPTY"}:
        bpy.data.objects.remove(o, do_unlink=True)
for o in bpy.data.objects:
    if o.parent is None:
        o.scale = o.scale * k
        o.location = o.location * k
bpy.context.view_layer.update()

bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_apply=True, export_yup=True,
                          export_image_format="JPEG", export_jpeg_quality=84,
                          export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6)
print("EXPORTED", out, os.path.getsize(out))
