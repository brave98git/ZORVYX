"""Shared Blender scene, bmesh, UV, PBR material, LOD, and GLB export helpers.

Designed for headless Blender 3.6 through 5.3+ execution with zero GUI
dependencies and clean Z-up (Blender) to Y-up (glTF/Three.js) export.
"""

from __future__ import annotations

import math
import os
from pathlib import Path
from typing import Iterable, Optional, Sequence

import bpy
import bmesh
from mathutils import Vector

try:
    import numpy as np  # Bundled with Blender 2.8+
except ImportError:  # pragma: no cover - fallback for stripped Python envs
    np = None  # type: ignore[assignment]


# ---------------------------------------------------------------------------
# Scene lifecycle & collections
# ---------------------------------------------------------------------------

def clear_scene() -> None:
    """Reset the current Blender scene and purge orphan datablocks."""
    # Ensure we are in object mode before deleting objects if an active object exists.
    active = bpy.context.view_layer.objects.active
    if active and getattr(active, "mode", "OBJECT") != "OBJECT":
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except RuntimeError:
            pass

    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    for collection in list(bpy.data.collections):
        bpy.data.collections.remove(collection, do_unlink=True)

    for datablocks in (
        bpy.data.meshes,
        bpy.data.curves,
        bpy.data.materials,
        bpy.data.images,
        bpy.data.actions,
        bpy.data.lights,
        bpy.data.cameras,
        bpy.data.node_groups,
    ):
        for block in list(datablocks):
            if block.users == 0:
                datablocks.remove(block)


def setup_metric_scene(
    fps: int = 30,
    frame_start: int = 1,
    frame_end: int = 120,
) -> bpy.types.Scene:
    """Configure metric meters (1 BU = 1 m) and animation timeline settings."""
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.unit_settings.length_unit = "METERS"
    scene.render.fps = fps
    scene.render.fps_base = 1.0
    scene.frame_start = frame_start
    scene.frame_end = frame_end
    scene.frame_set(frame_start)

    # Neutral twilight-blue world lighting for headless lookdev/renders
    if scene.world is None:
        scene.world = bpy.data.worlds.new("AetherReachWorld")
    world = scene.world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.04, 0.08, 0.14, 1.0)
        bg.inputs[1].default_value = 0.85

    return scene


def get_or_create_collection(
    name: str,
    parent: Optional[bpy.types.Collection] = None,
) -> bpy.types.Collection:
    """Fetch or create a collection linked under `parent` (or scene root)."""
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        target_parent = parent if parent is not None else bpy.context.scene.collection
        target_parent.children.link(col)
    return col


def link_object(obj: bpy.types.Object, collection: Optional[bpy.types.Collection] = None) -> bpy.types.Object:
    """Link an object exclusively into `collection` (or active scene collection)."""
    target = collection if collection is not None else bpy.context.scene.collection
    if obj.name not in target.objects:
        target.objects.link(obj)
    return obj


def create_empty(
    name: str,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    collection: Optional[bpy.types.Collection] = None,
) -> bpy.types.Object:
    """Create a root Empty transform node for modular asset hierarchies."""
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = 1.0
    empty.location = tuple(location)
    return link_object(empty, collection)


def parent_objects(children: Iterable[bpy.types.Object], parent: bpy.types.Object) -> None:
    """Parent objects directly to `parent` preserving their local coordinates."""
    for child in children:
        if child is parent:
            continue
        child.parent = parent
        child.matrix_parent_inverse.identity()


# ---------------------------------------------------------------------------
# BMesh modeling, beveling, UVs, and shading helpers
# ---------------------------------------------------------------------------

def create_box_uvs(bm: bmesh.types.BMesh, scale: float = 0.5) -> None:
    """Write distortion-free triplanar box-projected UVs directly onto a BMesh."""
    uv_layer = bm.loops.layers.uv.verify()
    bm.faces.ensure_lookup_table()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)


def bevel_bmesh_sharp_edges(
    bm: bmesh.types.BMesh,
    width: float = 0.06,
    segments: int = 2,
    angle_limit_deg: float = 30.0,
) -> int:
    """Bevel manifold edges whose dihedral angle exceeds `angle_limit_deg`."""
    if width <= 0.0 or segments <= 0:
        return 0
    threshold = math.radians(angle_limit_deg)
    edges = []
    for edge in bm.edges:
        if len(edge.link_faces) == 2:
            if edge.calc_face_angle(0.0) >= threshold:
                edges.append(edge)
    if not edges:
        return 0
    bmesh.ops.bevel(
        bm,
        geom=edges,
        offset=width,
        offset_type="OFFSET",
        segments=segments,
        profile=0.5,
        affect="EDGES",
        clamp_overlap=True,
        loop_slide=True,
    )
    return len(edges)


def set_smooth_shading(obj: bpy.types.Object, smooth: bool = True) -> None:
    """Set polygon shading directly on mesh datablock (version-safe, no ops)."""
    if obj.type != "MESH" or not obj.data.polygons:
        return
    values = [smooth] * len(obj.data.polygons)
    obj.data.polygons.foreach_set("use_smooth", values)
    obj.data.update()


def add_weighted_normal(obj: bpy.types.Object, keep_sharp: bool = False) -> None:
    """Attach Weighted Normal modifier so beveled hard-surface panels stay crisp."""
    if obj.type != "MESH":
        return
    mod = obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
    mod.keep_sharp = keep_sharp
    mod.weight = 50


def ensure_single_user_mesh(obj: bpy.types.Object) -> None:
    if obj.type == "MESH" and obj.data.users > 1:
        obj.data = obj.data.copy()


def apply_modifiers(obj: bpy.types.Object) -> None:
    """Apply all modifiers on `obj` cleanly in headless mode."""
    if obj.type != "MESH" or not obj.modifiers:
        return
    ensure_single_user_mesh(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for mod_name in [m.name for m in obj.modifiers]:
        try:
            bpy.ops.object.modifier_apply(modifier=mod_name)
        except RuntimeError as exc:
            print(f"[warn] Could not apply modifier {mod_name} on {obj.name}: {exc}")


def finalize_bmesh(
    bm: bmesh.types.BMesh,
    name: str,
    collection: Optional[bpy.types.Collection] = None,
    material: Optional[bpy.types.Material] = None,
    bevel_width: float = 0.0,
    bevel_segments: int = 2,
    bevel_angle_deg: float = 30.0,
    uv_scale: Optional[float] = 0.5,
    smooth: bool = True,
    weighted_normals: bool = False,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    """Convert a BMesh into a UV-mapped, normal-recalculated, shaded mesh object."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if bevel_width > 0.0:
        bevel_bmesh_sharp_edges(bm, width=bevel_width, segments=bevel_segments, angle_limit_deg=bevel_angle_deg)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if uv_scale is not None:
        create_box_uvs(bm, scale=uv_scale)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(location)
    obj.rotation_euler = tuple(rotation)
    link_object(obj, collection)

    if material is not None:
        obj.data.materials.append(material)

    set_smooth_shading(obj, smooth=smooth)
    if weighted_normals and smooth:
        add_weighted_normal(obj)
        apply_modifiers(obj)

    return obj


def add_lofted_tube(
    bm: bmesh.types.BMesh,
    rings: Sequence[Sequence[Vector]],
    cap_start: bool = True,
    cap_end: bool = True,
    flip_winding: bool = False,
) -> list[bmesh.types.BMVert]:
    """Connect ordered vertex rings into a closed watertight quad loft."""
    if len(rings) < 2:
        return []
    n = len(rings[0])
    bm_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    for i in range(len(bm_rings) - 1):
        r0, r1 = bm_rings[i], bm_rings[i + 1]
        for j in range(n):
            jn = (j + 1) % n
            quad = (r0[j], r1[j], r1[jn], r0[jn]) if flip_winding else (r0[j], r0[jn], r1[jn], r1[j])
            try:
                bm.faces.new(quad)
            except ValueError:
                pass
    if cap_start:
        try:
            bm.faces.new(bm_rings[0] if flip_winding else list(reversed(bm_rings[0])))
        except ValueError:
            pass
    if cap_end:
        try:
            bm.faces.new(list(reversed(bm_rings[-1])) if flip_winding else bm_rings[-1])
        except ValueError:
            pass
    return [v for ring in bm_rings for v in ring]


def create_beveled_box_object(
    name: str,
    size: Sequence[float],
    collection: Optional[bpy.types.Collection] = None,
    material: Optional[bpy.types.Material] = None,
    bevel_width: float = 0.08,
    bevel_segments: int = 2,
    uv_scale: float = 0.5,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    smooth: bool = True,
) -> bpy.types.Object:
    """Create a chamfered box with box-projected UVs via BMesh."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    return finalize_bmesh(
        bm,
        name=name,
        collection=collection,
        material=material,
        bevel_width=bevel_width,
        bevel_segments=bevel_segments,
        uv_scale=uv_scale,
        smooth=smooth,
        weighted_normals=bevel_width > 0.0,
        location=location,
        rotation=rotation,
    )


# ---------------------------------------------------------------------------
# Procedural texture synthesis (numpy -> packed Blender Image for glTF PBR)
# ---------------------------------------------------------------------------

def _tileable_fbm(res: int, octaves: int = 4, base_freq: int = 4, seed: int = 17):
    """Generate a seamless periodic 2D FBM array in [0, 1] using numpy."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:res, 0:res] / float(res)
    total = np.zeros((res, res), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    freq = base_freq
    for _ in range(octaves):
        grid = rng.random((freq, freq), dtype=np.float32)
        gx = xx * freq
        gy = yy * freq
        x0 = np.floor(gx).astype(np.int32) % freq
        y0 = np.floor(gy).astype(np.int32) % freq
        x1 = (x0 + 1) % freq
        y1 = (y0 + 1) % freq
        tx = gx - np.floor(gx)
        ty = gy - np.floor(gy)
        sx = tx * tx * (3.0 - 2.0 * tx)
        sy = ty * ty * (3.0 - 2.0 * ty)
        v00 = grid[y0, x0]
        v10 = grid[y0, x1]
        v01 = grid[y1, x0]
        v11 = grid[y1, x1]
        interp = (v00 * (1 - sx) + v10 * sx) * (1 - sy) + (v01 * (1 - sx) + v11 * sx) * sy
        total += interp * amp
        norm += amp
        amp *= 0.5
        freq *= 2
    return total / max(norm, 1e-6)


def _make_packed_image(name: str, rgba) -> bpy.types.Image:
    """Create and pack a float32 RGBA numpy array (H, W, 4) into bpy.data.images."""
    h, w, _ = rgba.shape
    existing = bpy.data.images.get(name)
    if existing is not None:
        bpy.data.images.remove(existing)
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.update()
    try:
        img.pack()
    except RuntimeError:
        pass
    return img


def _build_conifer_needle_image(res: int = 256) -> Optional[bpy.types.Image]:
    """Generate a feathered conifer pine-bough RGBA cutout texture."""
    if np is None:
        return None
    yy, xx = np.mgrid[0:res, 0:res] / float(res - 1)
    # Centerline runs vertically from stem (v=0) to tip (v=1).
    dx = xx - 0.5
    alpha = np.zeros((res, res), dtype=np.float32)
    shade = np.zeros((res, res), dtype=np.float32)
    rng = np.random.default_rng(404)

    # Central woody twig tapering to tip
    twig_w = 0.022 * (1.0 - yy * 0.85) + 0.004
    twig_mask = (np.abs(dx) < twig_w) & (yy < 0.96)
    alpha = np.where(twig_mask, 1.0, alpha)

    # Dense layered radiating needle sprays along the bough
    for i in range(44):
        base_v = 0.05 + (i / 43.0) * 0.88
        spread = (1.0 - base_v * 0.72) * 0.43 * (0.75 + 0.25 * math.sin(base_v * 3.1))
        for side in (-1.0, 1.0):
            angle = side * (0.58 + rng.uniform(-0.18, 0.22) - base_v * 0.28)
            dir_x = math.sin(angle)
            dir_y = math.cos(angle)
            # Project each pixel onto this needle fan segment
            rx = xx - 0.5
            ry = yy - base_v
            proj = rx * dir_x + ry * dir_y
            perp = np.abs(-rx * dir_y + ry * dir_x)
            length = spread * rng.uniform(0.76, 1.08)
            width = 0.020 * (1.0 - np.clip(proj / max(length, 1e-4), 0.0, 1.0) * 0.78)
            mask = (proj >= 0.0) & (proj <= length) & (perp <= width)
            tip_t = np.clip(proj / max(length, 1e-4), 0.0, 1.0)
            layer_val = np.clip(0.28 + tip_t * 0.58 + base_v * 0.16 + rng.uniform(-0.08, 0.08), 0.15, 1.0)
            alpha = np.maximum(alpha, np.where(mask, 1.0, 0.0))
            shade = np.where(mask, np.maximum(shade, layer_val), shade)

    # Crisp dark-pine to vibrant emerald needle ramp with brown twig stem
    r = np.where(twig_mask & (shade < 0.1), 0.20, 0.045 + shade * 0.11)
    g = np.where(twig_mask & (shade < 0.1), 0.13, 0.135 + shade * 0.29)
    b = np.where(twig_mask & (shade < 0.1), 0.08, 0.075 + shade * 0.14)
    rgba = np.stack([r, g, b, alpha], axis=-1)
    return _make_packed_image("Tex_ConiferNeedles", rgba)


def _build_procedural_albedo_image(
    name: str,
    color_a: Sequence[float],
    color_b: Sequence[float],
    res: int = 256,
    base_freq: int = 4,
    seed: int = 17,
    stretch_x: float = 1.0,
    stripe_mode: Optional[str] = None,
) -> Optional[bpy.types.Image]:
    """Build a packed seamless RGBA texture for rich glTF-embedded PBR shading."""
    if np is None:
        return None
    f = _tileable_fbm(res, octaves=4, base_freq=base_freq, seed=seed)
    if stretch_x != 1.0:
        # Blend with longitudinally stretched frequency for bark/brushed-metal grain
        yy, xx = np.mgrid[0:res, 0:res] / float(res)
        grain = 0.5 + 0.5 * np.sin((xx * base_freq * stretch_x + f * 0.55) * 2.0 * math.pi)
        f = np.clip(f * 0.55 + grain * 0.45, 0.0, 1.0)

    if stripe_mode == "hazard":
        yy, xx = np.mgrid[0:res, 0:res] / float(res)
        diag = ((xx * 6.0 + yy * 6.0) % 1.0) < 0.46
        border = (yy < 0.14) | (yy > 0.86)
        mask = np.where(diag & border, 1.0, 0.0).astype(np.float32)
        f = np.clip(mask * (0.75 + 0.25 * f) + (1.0 - mask) * f * 0.28, 0.0, 1.0)
    elif stripe_mode == "ashlar":
        yy, xx = np.mgrid[0:res, 0:res] / float(res)
        row = np.floor(yy * 4.0)
        ux = (xx * 2.0 + (row % 2.0) * 0.5) % 1.0
        uy = (yy * 4.0) % 1.0
        mortar = (ux < 0.04) | (uy < 0.06)
        f = np.where(mortar, f * 0.25, 0.42 + f * 0.58)

    ca = np.array(color_a, dtype=np.float32)
    cb = np.array(color_b, dtype=np.float32)
    rgb = ca[None, None, :] * (1.0 - f[:, :, None]) + cb[None, None, :] * f[:, :, None]
    alpha = np.ones((res, res, 1), dtype=np.float32)
    return _make_packed_image(name, np.concatenate([rgb, alpha], axis=-1))


# ---------------------------------------------------------------------------
# Principled BSDF Material Library (procedural nodes + glTF-safe PBR maps)
# ---------------------------------------------------------------------------

def _set_bsdf_input(bsdf: bpy.types.Node, names: Sequence[str], value) -> Optional[bpy.types.NodeSocket]:
    for n in names:
        sock = bsdf.inputs.get(n)
        if sock is not None:
            sock.default_value = value
            return sock
    return None


def _get_bsdf_input(bsdf: bpy.types.Node, names: Sequence[str]) -> Optional[bpy.types.NodeSocket]:
    for n in names:
        sock = bsdf.inputs.get(n)
        if sock is not None:
            return sock
    return None


def _create_procedural_pbr_material(
    name: str,
    color_a: Sequence[float],
    color_b: Sequence[float],
    metallic: float = 0.0,
    roughness: float = 0.72,
    noise_scale: float = 8.0,
    bump_strength: float = 0.22,
    coat_weight: float = 0.0,
    specular: float = 0.5,
    subsurface: float = 0.0,
    emission_color: Optional[Sequence[float]] = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
    image: Optional[bpy.types.Image] = None,
    use_alpha_clip: bool = False,
    wave_grain: bool = False,
) -> bpy.types.Material:
    """Create a dual-purpose procedural Principled BSDF material.

    Uses packed seamless textures on Base Color so glTF 2.0 embeds crisp PBR
    albedo (and needle cutout alpha), while keeping procedural Noise/Wave/Bump
    nodes wired for Blender Cycles/EEVEE lookdev renders.
    """
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mid = tuple((color_a[i] + color_b[i]) * 0.5 for i in range(3))
    mat.diffuse_color = (*mid, alpha)
    mat.metallic = metallic
    mat.roughness = roughness
    mat["zorvyx_material"] = name

    nt = mat.node_tree
    nt.nodes.clear()

    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    out_node.location = (620, 0)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (280, 0)
    nt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-860, 0)

    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.location = (-660, 0)
    nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

    # Procedural relief source (Noise or Wave for bark/brushed titanium)
    if wave_grain:
        relief = nt.nodes.new("ShaderNodeTexWave")
        relief.location = (-400, -180)
        relief.wave_type = "BANDS"
        relief.bands_direction = "Z"
        relief.inputs["Scale"].default_value = noise_scale
        relief.inputs["Distortion"].default_value = 4.2
        relief.inputs["Detail"].default_value = 5.0
        nt.links.new(mapping.outputs["Vector"], relief.inputs["Vector"])
        relief_out = relief.outputs["Fac"]
    else:
        relief = nt.nodes.new("ShaderNodeTexNoise")
        relief.location = (-400, -180)
        relief.inputs["Scale"].default_value = noise_scale
        relief.inputs["Detail"].default_value = 6.0
        relief.inputs["Roughness"].default_value = 0.62
        nt.links.new(mapping.outputs["Vector"], relief.inputs["Vector"])
        relief_out = relief.outputs["Fac"]

    if image is not None:
        tex_img = nt.nodes.new("ShaderNodeTexImage")
        tex_img.location = (-220, 180)
        tex_img.image = image
        tex_img.extension = "CLIP" if use_alpha_clip else "REPEAT"
        nt.links.new(mapping.outputs["Vector"], tex_img.inputs["Vector"])
        nt.links.new(tex_img.outputs["Color"], bsdf.inputs["Base Color"])
        if use_alpha_clip:
            # Blender 4.2+/5.x glTF exporter emits alphaMode="MASK" when Alpha is
            # driven by a GREATER_THAN Math node (or legacy CLIP blend_method).
            math_clip = nt.nodes.new("ShaderNodeMath")
            math_clip.location = (30, 110)
            math_clip.operation = "GREATER_THAN"
            math_clip.inputs[1].default_value = 0.35
            nt.links.new(tex_img.outputs["Alpha"], math_clip.inputs[0])
            nt.links.new(math_clip.outputs["Value"], bsdf.inputs["Alpha"])
            if hasattr(mat, "blend_method"):
                mat.blend_method = "CLIP"
            if hasattr(mat, "alpha_threshold"):
                mat.alpha_threshold = 0.35
            if hasattr(mat, "surface_render_method"):
                mat.surface_render_method = "DITHERED"
            mat.use_backface_culling = False
    else:
        # Pure procedural ramp for Cycles/EEVEE plus explicit default value for glTF fallback
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.location = (-120, 180)
        ramp.color_ramp.elements[0].position = 0.25
        ramp.color_ramp.elements[0].color = (*color_a, 1.0)
        ramp.color_ramp.elements[1].position = 0.78
        ramp.color_ramp.elements[1].color = (*color_b, 1.0)
        nt.links.new(relief_out, ramp.inputs["Fac"])
        bsdf.inputs["Base Color"].default_value = (*mid, 1.0)
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    if not use_alpha_clip and alpha < 0.999:
        _set_bsdf_input(bsdf, ("Alpha",), alpha)
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        mat.use_backface_culling = False

    _set_bsdf_input(bsdf, ("Metallic",), metallic)
    _set_bsdf_input(bsdf, ("Roughness",), roughness)
    _set_bsdf_input(bsdf, ("Specular IOR Level", "Specular"), specular)
    if coat_weight > 0.0:
        _set_bsdf_input(bsdf, ("Coat Weight", "Clearcoat"), coat_weight)
    if subsurface > 0.0:
        _set_bsdf_input(bsdf, ("Subsurface Weight", "Subsurface"), subsurface)

    if emission_color is not None and emission_strength > 0.0:
        _set_bsdf_input(bsdf, ("Emission Color", "Emission"), (*emission_color, 1.0))
        _set_bsdf_input(bsdf, ("Emission Strength",), emission_strength)

    if bump_strength > 0.0:
        bump = nt.nodes.new("ShaderNodeBump")
        bump.location = (30, -220)
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.08
        nt.links.new(relief_out, bump.inputs["Height"])
        normal_in = _get_bsdf_input(bsdf, ("Normal",))
        if normal_in is not None:
            nt.links.new(bump.outputs["Normal"], normal_in)

    return mat


def build_material_library() -> dict[str, bpy.types.Material]:
    """Build the Aether Reach PBR material pack (procedural + packed glTF textures)."""
    needle_img = _build_conifer_needle_image(256)
    bark_img = _build_procedural_albedo_image(
        "Tex_Bark", (0.11, 0.075, 0.052), (0.24, 0.165, 0.11),
        base_freq=6, seed=11, stretch_x=2.6,
    )
    moss_img = _build_procedural_albedo_image(
        "Tex_Moss", (0.06, 0.17, 0.075), (0.18, 0.36, 0.14),
        base_freq=8, seed=23,
    )
    basalt_img = _build_procedural_albedo_image(
        "Tex_WeatheredBasalt", (0.11, 0.13, 0.16), (0.26, 0.29, 0.33),
        base_freq=5, seed=37,
    )
    ashlar_img = _build_procedural_albedo_image(
        "Tex_AshlarStone", (0.19, 0.21, 0.20), (0.43, 0.44, 0.39),
        base_freq=6, seed=53, stripe_mode="ashlar",
    )
    titanium_img = _build_procedural_albedo_image(
        "Tex_BrushedTitanium", (0.24, 0.29, 0.36), (0.48, 0.54, 0.62),
        base_freq=8, seed=71, stretch_x=4.0,
    )
    trim_img = _build_procedural_albedo_image(
        "Tex_DarkTrim", (0.08, 0.10, 0.14), (0.18, 0.22, 0.28),
        base_freq=8, seed=83, stretch_x=3.0,
    )
    rust_img = _build_procedural_albedo_image(
        "Tex_RustedIron", (0.18, 0.11, 0.08), (0.48, 0.22, 0.10),
        base_freq=6, seed=97,
    )
    hazard_img = _build_procedural_albedo_image(
        "Tex_HazardPlate", (0.11, 0.13, 0.16), (0.86, 0.60, 0.12),
        base_freq=6, seed=113, stripe_mode="hazard",
    )
    obsidian_img = _build_procedural_albedo_image(
        "Tex_Obsidian", (0.03, 0.035, 0.06), (0.10, 0.115, 0.175),
        base_freq=5, seed=131,
    )

    return {
        "bark": _create_procedural_pbr_material(
            "Mat_Bark", (0.11, 0.075, 0.052), (0.24, 0.165, 0.11),
            metallic=0.0, roughness=0.90, noise_scale=12.0, bump_strength=0.42,
            image=bark_img, wave_grain=True,
        ),
        "conifer_needles": _create_procedural_pbr_material(
            "Mat_ConiferNeedles", (0.045, 0.14, 0.075), (0.15, 0.39, 0.20),
            metallic=0.0, roughness=0.62, noise_scale=16.0, bump_strength=0.14,
            subsurface=0.18, image=needle_img, use_alpha_clip=True,
        ),
        "moss": _create_procedural_pbr_material(
            "Mat_Moss", (0.06, 0.17, 0.075), (0.18, 0.36, 0.14),
            metallic=0.0, roughness=0.92, noise_scale=18.0, bump_strength=0.35,
            image=moss_img,
        ),
        "weathered_basalt": _create_procedural_pbr_material(
            "Mat_WeatheredBasalt", (0.11, 0.13, 0.16), (0.26, 0.29, 0.33),
            metallic=0.04, roughness=0.82, noise_scale=9.0, bump_strength=0.36,
            image=basalt_img,
        ),
        "ashlar_stone": _create_procedural_pbr_material(
            "Mat_AshlarStone", (0.19, 0.21, 0.20), (0.43, 0.44, 0.39),
            metallic=0.0, roughness=0.80, noise_scale=7.5, bump_strength=0.32,
            image=ashlar_img,
        ),
        "brushed_titanium": _create_procedural_pbr_material(
            "Mat_BrushedTitanium", (0.24, 0.29, 0.36), (0.48, 0.54, 0.62),
            metallic=0.86, roughness=0.34, noise_scale=22.0, bump_strength=0.12,
            coat_weight=0.15, image=titanium_img, wave_grain=True,
        ),
        "dark_trim": _create_procedural_pbr_material(
            "Mat_DarkTrim", (0.08, 0.10, 0.14), (0.18, 0.22, 0.28),
            metallic=0.78, roughness=0.40, noise_scale=20.0, bump_strength=0.15,
            image=trim_img, wave_grain=True,
        ),
        "rusted_iron": _create_procedural_pbr_material(
            "Mat_RustedIron", (0.18, 0.11, 0.08), (0.48, 0.22, 0.10),
            metallic=0.55, roughness=0.68, noise_scale=11.0, bump_strength=0.34,
            image=rust_img,
        ),
        "hazard_plate": _create_procedural_pbr_material(
            "Mat_HazardPlate", (0.11, 0.13, 0.16), (0.86, 0.60, 0.12),
            metallic=0.35, roughness=0.60, noise_scale=10.0, bump_strength=0.18,
            image=hazard_img,
        ),
        "obsidian": _create_procedural_pbr_material(
            "Mat_Obsidian", (0.03, 0.035, 0.06), (0.10, 0.115, 0.175),
            metallic=0.18, roughness=0.24, noise_scale=12.0, bump_strength=0.20,
            coat_weight=0.38, specular=0.75, image=obsidian_img,
        ),
        "aether_crystal": _create_procedural_pbr_material(
            "Mat_AetherCrystal", (0.14, 0.85, 1.0), (0.35, 0.96, 1.0),
            metallic=0.10, roughness=0.14, noise_scale=8.0, bump_strength=0.05,
            coat_weight=0.5, emission_color=(0.27, 0.94, 1.0), emission_strength=4.2,
        ),
        "emissive_violet": _create_procedural_pbr_material(
            "Mat_EmissiveViolet", (0.58, 0.34, 1.0), (0.78, 0.56, 1.0),
            metallic=0.08, roughness=0.18, noise_scale=8.0, bump_strength=0.04,
            emission_color=(0.72, 0.49, 1.0), emission_strength=3.8,
        ),
        "emissive_mint": _create_procedural_pbr_material(
            "Mat_EmissiveMint", (0.12, 0.88, 0.64), (0.34, 0.98, 0.78),
            metallic=0.05, roughness=0.16, noise_scale=8.0, bump_strength=0.04,
            emission_color=(0.22, 0.96, 0.67), emission_strength=3.6,
        ),
        "emissive_amber": _create_procedural_pbr_material(
            "Mat_EmissiveAmber", (0.98, 0.56, 0.12), (1.0, 0.78, 0.32),
            metallic=0.12, roughness=0.22, noise_scale=10.0, bump_strength=0.05,
            emission_color=(1.0, 0.70, 0.28), emission_strength=3.8,
        ),
        "emissive_magma": _create_procedural_pbr_material(
            "Mat_EmissiveMagma", (0.92, 0.14, 0.04), (1.0, 0.44, 0.10),
            metallic=0.0, roughness=0.35, noise_scale=7.0, bump_strength=0.25,
            emission_color=(1.0, 0.27, 0.13), emission_strength=4.8,
        ),
        "portal_disc": _create_procedural_pbr_material(
            "Mat_PortalDisc", (0.08, 0.85, 0.68), (0.24, 0.96, 0.78),
            metallic=0.0, roughness=0.12, noise_scale=6.0, bump_strength=0.02,
            emission_color=(0.12, 0.91, 0.71), emission_strength=2.2, alpha=0.36,
        ),
    }


# ---------------------------------------------------------------------------
# Hierarchy, LOD generation, stats, and glTF 2.0 (GLB) Y-up export
# ---------------------------------------------------------------------------

def collect_hierarchy(root_obj: bpy.types.Object) -> list[bpy.types.Object]:
    """Return `root_obj` and all descendant objects in pre-order."""
    result: list[bpy.types.Object] = []
    stack = [root_obj]
    while stack:
        current = stack.pop()
        result.append(current)
        stack.extend(reversed(list(current.children)))
    return result


def select_hierarchy(root_obj: bpy.types.Object) -> list[bpy.types.Object]:
    """Select `root_obj` and all descendants, making `root_obj` active."""
    bpy.ops.object.select_all(action="DESELECT")
    objs = collect_hierarchy(root_obj)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = root_obj
    return objs


def create_lod_copy(
    root_obj: bpy.types.Object,
    lod_index: int,
    ratio: float,
    collection: Optional[bpy.types.Collection] = None,
    min_faces_to_decimate: int = 48,
) -> bpy.types.Object:
    """Duplicate a hierarchy into `<Name>_LOD<lod_index>` using DECIMATE collapse."""
    target_col = collection if collection is not None else bpy.context.scene.collection
    clone_map: dict[bpy.types.Object, bpy.types.Object] = {}
    originals = collect_hierarchy(root_obj)

    for src in originals:
        new_data = src.data.copy() if src.data is not None else None
        dst = bpy.data.objects.new(f"{src.name}_LOD{lod_index}", new_data)
        dst.location = src.location.copy()
        dst.rotation_euler = src.rotation_euler.copy()
        dst.scale = src.scale.copy()
        dst["lod_level"] = lod_index
        dst["source_asset"] = root_obj.name
        link_object(dst, target_col)
        clone_map[src] = dst

    for src, dst in clone_map.items():
        if src.parent is not None and src.parent in clone_map:
            dst.parent = clone_map[src.parent]
            dst.matrix_parent_inverse.identity()

    for dst in clone_map.values():
        if dst.type != "MESH" or len(dst.data.polygons) < min_faces_to_decimate:
            continue
        mod = dst.modifiers.new(name=f"LOD{lod_index}_Decimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = max(0.1, min(0.95, ratio))
        mod.use_collapse_triangulate = True
        apply_modifiers(dst)

    return clone_map[root_obj]


def compute_hierarchy_stats(root_obj: bpy.types.Object) -> dict:
    """Compute mesh counts, vertices, triangles, and approximate world bounds."""
    objs = [o for o in collect_hierarchy(root_obj) if o.type == "MESH"]
    verts = 0
    tris = 0
    min_pt = [float("inf")] * 3
    max_pt = [float("-inf")] * 3
    bpy.context.view_layer.update()

    for obj in objs:
        mesh = obj.data
        mesh.calc_loop_triangles()
        verts += len(mesh.vertices)
        tris += len(mesh.loop_triangles)
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            for i in range(3):
                min_pt[i] = min(min_pt[i], wc[i])
                max_pt[i] = max(max_pt[i], wc[i])

    if not objs:
        min_pt = [0.0, 0.0, 0.0]
        max_pt = [0.0, 0.0, 0.0]

    # Convert Z-up Blender bounds -> Y-up glTF extents (X, Z, -Y)
    dims_yup = [
        round(max_pt[0] - min_pt[0], 3),
        round(max_pt[2] - min_pt[2], 3),
        round(max_pt[1] - min_pt[1], 3),
    ]
    return {
        "meshes": len(objs),
        "vertices": verts,
        "triangles": tris,
        "dimensions_yup_m": dims_yup,
    }


def export_glb(
    filepath: str | os.PathLike[str],
    objects: Optional[Sequence[bpy.types.Object]] = None,
    export_animations: bool = True,
    export_apply: bool = True,
    export_yup: bool = True,
) -> dict:
    """Export target objects (or full scene) to binary glTF 2.0 (.glb), Y-up."""
    out_path = Path(filepath).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)

    bpy.ops.object.select_all(action="DESELECT")
    use_selection = objects is not None
    if objects is not None:
        for obj in objects:
            obj.select_set(True)
        if objects:
            bpy.context.view_layer.objects.active = objects[0]

    supported = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    kwargs = {
        "filepath": str(out_path),
        "export_format": "GLB",
        "use_selection": use_selection,
        "export_yup": export_yup,
        "export_texcoords": True,
        "export_normals": True,
        "export_materials": "EXPORT",
        "export_apply": export_apply,
        "export_animations": export_animations,
    }
    if export_animations:
        if "export_nla_strips" in supported:
            kwargs["export_nla_strips"] = True
        if "export_force_sampling" in supported:
            kwargs["export_force_sampling"] = True
        if "export_animation_mode" in supported:
            kwargs["export_animation_mode"] = "ACTIONS"
    if "export_image_format" in supported:
        kwargs["export_image_format"] = "AUTO"

    filtered_kwargs = {k: v for k, v in kwargs.items() if k in supported}
    bpy.ops.export_scene.gltf(**filtered_kwargs)

    size_bytes = out_path.stat().st_size if out_path.exists() else 0
    return {"path": str(out_path), "bytes": size_bytes}
