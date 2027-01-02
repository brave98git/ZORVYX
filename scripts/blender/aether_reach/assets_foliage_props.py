"""Procedural foliage & prop builders for Aether Reach (zero cone-tree primitives).

Builds multi-whorl branching conifers with flared root buttresses and drooping
curved UV-mapped needle cards, sculpted fractured boulders, fallen mossy logs,
and chamfered sci-fi supply crates.
"""

from __future__ import annotations

import math
import random
from typing import Any

import bpy
import bmesh
from mathutils import Matrix, Vector

from scene_utils import (
    add_lofted_tube,
    create_beveled_box_object,
    create_empty,
    finalize_bmesh,
    parent_objects,
)


# ---------------------------------------------------------------------------
# 1. Realistic multi-whorl branching conifer
# ---------------------------------------------------------------------------

def _append_curved_needle_card(
    bm: bmesh.types.BMesh,
    uv_layer,
    origin: Vector,
    forward: Vector,
    right: Vector,
    up: Vector,
    length: float,
    width: float,
    droop: float,
    roll_rad: float = 0.0,
) -> None:
    """Append a curved V-folded drooping needle-bough card mapped to [0,1]x[0,1] UVs."""
    rot = Matrix.Rotation(roll_rad, 3, forward)
    r_vec = (rot @ right).normalized()
    u_vec = (rot @ up).normalized()

    segs = 4
    rows = []
    for i in range(segs + 1):
        t = i / float(segs)
        arch = math.sin(t * math.pi) * length * 0.06 - (t ** 1.8) * droop
        center = origin + forward * (t * length) + u_vec * arch
        w = width * (0.62 + 0.55 * math.sin(t * math.pi * 0.85)) * (1.0 - 0.35 * (t ** 2))
        v_fold = w * 0.24
        left_pt = center - r_vec * w - u_vec * v_fold
        mid_pt = center
        right_pt = center + r_vec * w - u_vec * v_fold
        rows.append((
            bm.verts.new(left_pt),
            bm.verts.new(mid_pt),
            bm.verts.new(right_pt),
            t,
        ))

    for i in range(segs):
        l0, m0, r0, v0 = rows[i]
        l1, m1, r1, v1 = rows[i + 1]
        for (a, b, c, d, u0, u1) in (
            (l0, m0, m1, l1, 0.0, 0.5),
            (m0, r0, r1, m1, 0.5, 1.0),
        ):
            face = bm.faces.new((a, b, c, d))
            uvs = ((u0, v0), (u1, v0), (u1, v1), (u0, v1))
            for loop, uv in zip(face.loops, uvs):
                loop[uv_layer].uv = uv


def build_conifer_tree(
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    name: str = "Conifer_Tall",
    height: float = 13.5,
    trunk_radius: float = 0.42,
    whorls: int = 7,
    seed: int = 101,
    location=(0.0, 0.0, 0.0),
) -> dict[str, Any]:
    """Build a multi-whorl conifer with flared roots, curved branches, and needle cards."""
    rng = random.Random(seed)
    root = create_empty(name, location=location, collection=collection)
    children: list[bpy.types.Object] = []

    trunk_bm = bmesh.new()
    trunk_rings = []
    ring_steps = 12
    sides = 10
    lean_x = rng.uniform(-0.35, 0.35)
    lean_y = rng.uniform(-0.35, 0.35)

    for s in range(ring_steps + 1):
        t = s / float(ring_steps)
        z = -0.35 + t * (height + 0.35)
        cx = lean_x * math.sin(t * math.pi * 0.9) + rng.uniform(-0.04, 0.04) * t
        cy = lean_y * math.sin(t * math.pi * 0.9) + rng.uniform(-0.04, 0.04) * t
        # Strong root flare at base tapering cleanly into slender crown leader
        flare = 1.85 * ((1.0 - min(t / 0.16, 1.0)) ** 2.2)
        base_r = trunk_radius * ((1.0 - t * 0.90) ** 1.1)
        ring = []
        for k in range(sides):
            ang = (k / sides) * 2.0 * math.pi
            buttress = 1.0 + flare * (0.45 + 0.55 * max(0.0, math.cos(ang * 5.0 + seed * 0.1)))
            furrow = 1.0 + 0.05 * math.sin(ang * 7.0 + t * 9.0)
            rr = base_r * buttress * furrow
            ring.append(Vector((cx + math.cos(ang) * rr, cy + math.sin(ang) * rr, z)))
        trunk_rings.append(ring)

    add_lofted_tube(trunk_bm, trunk_rings, cap_start=True, cap_end=True)

    # Secondary woody branches + curved UV-mapped conifer needle cards
    needle_bm = bmesh.new()
    uv_layer = needle_bm.loops.layers.uv.verify()

    for w_idx in range(whorls):
        wt = w_idx / max(1.0, float(whorls - 1))
        whorl_z = height * (0.24 + wt * 0.68)
        branch_count = 6 if wt < 0.55 else (5 if wt < 0.85 else 4)
        reach = height * (0.20 * (1.0 - wt * 0.72) + 0.035)
        cx = lean_x * math.sin((whorl_z / height) * math.pi * 0.9)
        cy = lean_y * math.sin((whorl_z / height) * math.pi * 0.9)

        for b_idx in range(branch_count):
            az = (b_idx / branch_count) * 2.0 * math.pi + w_idx * 0.62 + rng.uniform(-0.22, 0.22)
            b_len = reach * rng.uniform(0.86, 1.14)
            pitch_up = -0.22 + wt * 0.52 + rng.uniform(-0.06, 0.06)
            fwd = Vector((math.cos(az) * math.cos(pitch_up), math.sin(az) * math.cos(pitch_up), math.sin(pitch_up))).normalized()
            side = Vector((-math.sin(az), math.cos(az), 0.0)).normalized()
            up_v = side.cross(fwd).normalized()

            b_start = Vector((cx, cy, whorl_z))
            b_rings = []
            b_segs = 4
            b_r0 = max(0.035, trunk_radius * 0.26 * (1.0 - wt * 0.65))
            for bs in range(b_segs + 1):
                bt = bs / float(b_segs)
                droop_z = -math.sin(bt * math.pi) * b_len * (0.14 * (1.0 - wt * 0.65))
                center = b_start + fwd * (bt * b_len) + Vector((0.0, 0.0, droop_z))
                br = b_r0 * (1.0 - bt * 0.78)
                b_rings.append([
                    center + (side * math.cos(2 * math.pi * j / 5) + up_v * math.sin(2 * math.pi * j / 5)) * br
                    for j in range(5)
                ])
            add_lofted_tube(trunk_bm, b_rings, cap_start=True, cap_end=True)

            # Layer 4-5 drooping feathered needle bough cards along each branch
            cards_on_branch = 5 if wt < 0.65 else 3
            for c_idx in range(cards_on_branch):
                ct = 0.18 + (c_idx / max(1.0, cards_on_branch - 1)) * 0.64
                droop_z = -math.sin(ct * math.pi) * b_len * (0.14 * (1.0 - wt * 0.65))
                c_origin = b_start + fwd * (ct * b_len) + Vector((0.0, 0.0, droop_z))
                yaw_fan = (c_idx % 2 * 2 - 1) * rng.uniform(0.34, 0.70) if c_idx < cards_on_branch - 1 else 0.0
                c_fwd = (Matrix.Rotation(yaw_fan, 3, Vector((0, 0, 1))) @ fwd).normalized()
                c_side = Vector((-c_fwd.y, c_fwd.x, 0.0)).normalized()
                c_up = c_side.cross(c_fwd).normalized()
                card_len = b_len * rng.uniform(0.46, 0.64)
                card_w = card_len * rng.uniform(0.42, 0.56)
                card_droop = card_len * (0.28 * (1.0 - wt * 0.55) + 0.08)
                _append_curved_needle_card(
                    needle_bm, uv_layer, c_origin, c_fwd, c_side, c_up,
                    length=card_len, width=card_w, droop=card_droop,
                    roll_rad=rng.uniform(-0.28, 0.28),
                )

    # Crown leader tufts at apex
    apex = Vector((lean_x * math.sin(0.9 * math.pi), lean_y * math.sin(0.9 * math.pi), height * 0.90))
    for k in range(5):
        az = k * (2.0 * math.pi / 5.0)
        cf = Vector((math.cos(az) * 0.45, math.sin(az) * 0.45, 0.89)).normalized()
        cs = Vector((-math.sin(az), math.cos(az), 0.0))
        cu = cs.cross(cf).normalized()
        _append_curved_needle_card(
            needle_bm, uv_layer, apex, cf, cs, cu,
            length=height * 0.14, width=height * 0.075, droop=0.14, roll_rad=0.12,
        )

    trunk_obj = finalize_bmesh(
        trunk_bm,
        name=f"{name}_Trunk",
        collection=collection,
        material=mats["bark"],
        uv_scale=0.55,
        smooth=True,
    )
    needles_obj = finalize_bmesh(
        needle_bm,
        name=f"{name}_Needles",
        collection=collection,
        material=mats["conifer_needles"],
        uv_scale=None,  # Preserve exact card UVs for needle alpha cutout!
        smooth=True,
    )
    children.extend([trunk_obj, needles_obj])
    parent_objects(children, root)
    return {"name": name.lower(), "root": root, "anim_targets": {}}


# ---------------------------------------------------------------------------
# 2. Sculpted fractured boulders
# ---------------------------------------------------------------------------

def build_fractured_boulder(
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    name: str = "Basalt_Boulder",
    radius: float = 2.1,
    mat_key: str = "weathered_basalt",
    seed: int = 202,
    location=(0.0, 0.0, 0.0),
) -> dict[str, Any]:
    """Build an angular cleaved boulder with strata ridges and flat grounded base."""
    rng = random.Random(seed)
    root = create_empty(name, location=location, collection=collection)

    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=radius)

    # Deterministic cleavage plane normals to carve sharp geological facets
    planes = [
        (Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.2, 0.9))).normalized(), rng.uniform(0.68, 0.88) * radius)
        for _ in range(7)
    ]

    for v in bm.verts:
        p = v.co.copy()
        # Stratified horizontal step ridges + organic wobble
        strata = 0.08 * math.sin(p.z * 3.1 + seed) + 0.06 * math.cos(p.x * 2.2 - p.y * 1.9)
        p *= 1.0 + strata
        # Clip gently against cleavage planes
        for normal, dist in planes:
            proj = p.dot(normal)
            if proj > dist:
                p -= normal * (proj - dist) * 0.72
        # Grounded base slightly sunk (-0.18m) so it seats naturally into slopes
        if p.z < -radius * 0.36:
            p.z = -radius * 0.36 + (p.z + radius * 0.36) * 0.22
        p.x *= 1.18
        p.y *= 0.92
        v.co = p + Vector((0.0, 0.0, radius * 0.26))

    boulder = finalize_bmesh(
        bm,
        name=f"{name}_Mesh",
        collection=collection,
        material=mats[mat_key],
        bevel_width=0.0,
        uv_scale=0.35,
        smooth=False,
    )
    parent_objects([boulder], root)
    return {"name": name.lower(), "root": root, "anim_targets": {}}


# ---------------------------------------------------------------------------
# 3. Fallen mossy log
# ---------------------------------------------------------------------------

def build_fallen_mossy_log(
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    name: str = "Fallen_Mossy_Log",
    length: float = 6.2,
    radius: float = 0.56,
    seed: int = 303,
    location=(0.0, 0.0, 0.0),
) -> dict[str, Any]:
    """Build a snapped curved bark log with branch stubs and sculpted moss cushions."""
    rng = random.Random(seed)
    root = create_empty(name, location=location, collection=collection)
    children: list[bpy.types.Object] = []

    bm = bmesh.new()
    steps = 12
    sides = 12
    rings = []
    for s in range(steps + 1):
        t = s / float(steps)
        x = (t - 0.5) * length
        y = math.sin(t * math.pi) * 0.32
        z = radius * 0.76 + math.sin(t * math.pi) * 0.14
        r = radius * (1.16 * (1.0 - t * 0.30))
        ring = []
        for k in range(sides):
            ang = (k / sides) * 2.0 * math.pi
            furrow = 1.0 + 0.07 * math.sin(ang * 6.0 + t * 8.0)
            splinter = rng.uniform(-0.22, 0.26) if s == steps else 0.0
            ring.append(Vector((x + splinter, y + math.cos(ang) * r * furrow, z + math.sin(ang) * r * furrow)))
        rings.append(ring)
    add_lofted_tube(bm, rings, cap_start=True, cap_end=True)

    # 3 stubby broken branch snags protruding from sides/top
    for b_idx, (t, az, tilt, stub_len) in enumerate(((0.28, 0.9, 0.55, 0.95), (0.58, -1.1, 0.42, 0.72), (0.76, 1.4, 0.65, 0.62))):
        origin = Vector(((t - 0.5) * length, math.sin(t * math.pi) * 0.32, radius * 0.95))
        dir_v = Vector((0.32, math.cos(az) * math.cos(tilt), abs(math.sin(tilt)) + 0.18)).normalized()
        side = Vector((0.0, 0.0, 1.0)).cross(dir_v).normalized()
        up_v = dir_v.cross(side).normalized()
        stub_rings = []
        for st in (0.0, 0.55, 1.0):
            c = origin + dir_v * (st * stub_len)
            sr = radius * 0.26 * (1.0 - st * 0.55)
            stub_rings.append([
                c + (side * math.cos(2 * math.pi * k / 6) + up_v * math.sin(2 * math.pi * k / 6)) * sr
                for k in range(6)
            ])
        add_lofted_tube(bm, stub_rings, cap_start=True, cap_end=True)

    log_obj = finalize_bmesh(
        bm,
        name=f"{name}_Bark",
        collection=collection,
        material=mats["bark"],
        uv_scale=0.65,
        smooth=True,
    )
    children.append(log_obj)

    # Cushioning moss patches draped over the top ridge (+Z)
    moss_bm = bmesh.new()
    for m_idx, (t, mx_scale, my_scale) in enumerate(((0.22, 1.05, 0.48), (0.48, 1.35, 0.52), (0.72, 0.92, 0.44))):
        sub_bm = bmesh.new()
        bmesh.ops.create_icosphere(sub_bm, subdivisions=2, radius=1.0)
        cx = (t - 0.5) * length
        cy = math.sin(t * math.pi) * 0.32 + rng.uniform(-0.06, 0.06)
        cz = radius * 1.48 - t * 0.12
        for v in sub_bm.verts:
            v.co.x = cx + v.co.x * mx_scale * 0.65
            v.co.y = cy + v.co.y * my_scale
            v.co.z = cz + v.co.z * 0.18 + 0.04 * math.sin(v.co.x * 4.5 + m_idx)
        me_tmp = bpy.data.meshes.new("_tmp_moss")
        sub_bm.to_mesh(me_tmp)
        sub_bm.free()
        moss_bm.from_mesh(me_tmp)
        bpy.data.meshes.remove(me_tmp)

    moss_obj = finalize_bmesh(
        moss_bm,
        name=f"{name}_Moss",
        collection=collection,
        material=mats["moss"],
        uv_scale=0.8,
        smooth=True,
    )
    children.append(moss_obj)

    parent_objects(children, root)
    return {"name": name.lower(), "root": root, "anim_targets": {}}


# ---------------------------------------------------------------------------
# 4. Beveled sci-fi supply crate
# ---------------------------------------------------------------------------

def build_supply_crate(
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    name: str = "Supply_Crate",
    size=(1.85, 1.28, 1.06),
    location=(0.0, 0.0, 0.0),
) -> dict[str, Any]:
    """Build a beveled titanium supply crate with corner gussets, ribs, latches, and LEDs."""
    sx, sy, sz = size
    root = create_empty(name, location=location, collection=collection)
    children: list[bpy.types.Object] = []

    # Main chamfered hull body
    body = create_beveled_box_object(
        f"{name}_Body",
        (sx, sy, sz - 0.10),
        collection=collection,
        material=mats["brushed_titanium"],
        bevel_width=0.075,
        bevel_segments=2,
        location=(0.0, 0.0, (sz - 0.10) * 0.5 + 0.10),
    )
    children.append(body)

    # Raised beveled armored lid
    lid = create_beveled_box_object(
        f"{name}_Lid",
        (sx * 1.02, sy * 1.02, 0.19),
        collection=collection,
        material=mats["dark_trim"],
        bevel_width=0.045,
        location=(0.0, 0.0, sz - 0.04),
    )
    children.append(lid)

    # Twin bottom skid rails
    for ry in (-sy * 0.34, sy * 0.34):
        skid = create_beveled_box_object(
            f"{name}_Skid_{ry:+.1f}",
            (sx * 0.94, 0.18, 0.12),
            collection=collection,
            material=mats["dark_trim"],
            bevel_width=0.025,
            location=(0.0, ry, 0.06),
        )
        children.append(skid)

    # Hazard armor belt band around lower mid-section
    belt = create_beveled_box_object(
        f"{name}_Hazard_Belt",
        (sx + 0.03, sy + 0.03, 0.18),
        collection=collection,
        material=mats["hazard_plate"],
        bevel_width=0.02,
        location=(0.0, 0.0, 0.32),
    )
    children.append(belt)

    # 8 heavy corner bumper gussets
    for cx in (-1.0, 1.0):
        for cy in (-1.0, 1.0):
            for cz_val in (0.20, sz - 0.12):
                bumper = create_beveled_box_object(
                    f"{name}_Corner_{int(cx > 0)}{int(cy > 0)}{int(cz_val > 0.5)}",
                    (0.24, 0.24, 0.22),
                    collection=collection,
                    material=mats["dark_trim"],
                    bevel_width=0.03,
                    location=(cx * (sx * 0.46), cy * (sy * 0.46), cz_val),
                )
                children.append(bumper)

    # Twin front & back locking latch clamps + side carry bars
    for side in (-1.0, 1.0):
        for lx in (-sx * 0.28, sx * 0.28):
            latch = create_beveled_box_object(
                f"{name}_Latch_{int(side > 0)}_{int(lx > 0)}",
                (0.14, 0.09, 0.32),
                collection=collection,
                material=mats["dark_trim"],
                bevel_width=0.015,
                location=(lx, side * (sy * 0.51), sz - 0.22),
            )
            children.append(latch)
        handle = create_beveled_box_object(
            f"{name}_Handle_{int(side > 0)}",
            (0.10, 0.54, 0.08),
            collection=collection,
            material=mats["brushed_titanium"],
            bevel_width=0.015,
            location=(side * (sx * 0.53), 0.0, sz * 0.62),
        )
        children.append(handle)

    # Emissive Aether telemetry status strip along the front edge
    status_strip = create_beveled_box_object(
        f"{name}_Status_LED",
        (sx * 0.38, 0.04, 0.065),
        collection=collection,
        material=mats["aether_crystal"],
        bevel_width=0.01,
        bevel_segments=1,
        location=(0.0, -sy * 0.515, sz * 0.72),
    )
    children.append(status_strip)

    parent_objects(children, root)
    return {"name": name.lower(), "root": root, "anim_targets": {}}


def build_all_foliage_props(
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    arranged: bool = False,
) -> list[dict[str, Any]]:
    """Build conifer variants, fractured boulders, fallen mossy log, and supply crate."""
    return [
        build_conifer_tree(
            mats, collection, name="Conifer_Tall", height=14.2, trunk_radius=0.44, whorls=7, seed=101,
            location=(-12.0, 0.0, 0.0) if arranged else (0.0, 0.0, 0.0),
        ),
        build_conifer_tree(
            mats, collection, name="Conifer_Mid", height=9.6, trunk_radius=0.31, whorls=6, seed=157,
            location=(-4.0, -4.0, 0.0) if arranged else (0.0, 0.0, 0.0),
        ),
        build_fractured_boulder(
            mats, collection, name="Basalt_Boulder", radius=2.1, mat_key="weathered_basalt", seed=202,
            location=(4.0, -2.0, 0.0) if arranged else (0.0, 0.0, 0.0),
        ),
        build_fractured_boulder(
            mats, collection, name="Obsidian_Outcrop", radius=2.8, mat_key="obsidian", seed=271,
            location=(11.0, -1.0, 0.0) if arranged else (0.0, 0.0, 0.0),
        ),
        build_fallen_mossy_log(
            mats, collection, name="Fallen_Mossy_Log", length=6.4, radius=0.56, seed=303,
            location=(2.0, 6.0, 0.0) if arranged else (0.0, 0.0, 0.0),
        ),
        build_supply_crate(
            mats, collection, name="Supply_Crate", size=(1.85, 1.28, 1.06),
            location=(-3.5, 6.0, 0.0) if arranged else (0.0, 0.0, 0.0),
        ),
    ]
