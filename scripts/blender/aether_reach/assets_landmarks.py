"""Procedural bmesh + modifier builders for Aether Reach biome landmarks.

Landmarks match ZORVYX's Aether Reach silhouettes, dimensions, and palette
(authoring coordinates are Blender Z-up meters, exported as Y-up glTF).
"""

from __future__ import annotations

import math
import random
from typing import Any, Optional

import bpy
import bmesh
from mathutils import Matrix, Vector

from scene_utils import (
    add_lofted_tube,
    apply_modifiers,
    create_beveled_box_object,
    create_empty,
    finalize_bmesh,
    parent_objects,
)


def _create_chamfered_cylinder(
    name: str,
    radius_bottom: float,
    radius_top: float,
    height: float,
    segments: int,
    collection: bpy.types.Collection,
    material: bpy.types.Material,
    z_base: float = 0.0,
    bevel_width: float = 0.12,
    location=(0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bm = bmesh.new()
    rings = []
    for t, r in ((0.0, radius_bottom), (1.0, radius_top)):
        z = z_base + t * height
        rings.append([
            Vector((math.cos(2 * math.pi * i / segments) * r, math.sin(2 * math.pi * i / segments) * r, z))
            for i in range(segments)
        ])
    add_lofted_tube(bm, rings, cap_start=True, cap_end=True)
    return finalize_bmesh(
        bm,
        name=name,
        collection=collection,
        material=material,
        bevel_width=bevel_width,
        bevel_segments=2,
        bevel_angle_deg=26.0,
        uv_scale=0.18,
        smooth=True,
        weighted_normals=True,
        location=location,
    )


def _create_faceted_torus(
    name: str,
    major_radius: float,
    minor_radius: float,
    major_seg: int,
    minor_seg: int,
    collection: bpy.types.Collection,
    material: bpy.types.Material,
    arc_radians: float = 2.0 * math.pi,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    flatten_z: float = 1.0,
) -> bpy.types.Object:
    """Build a beveled torus or open arch ring cleanly via BMesh."""
    bm = bmesh.new()
    closed = abs(arc_radians - 2.0 * math.pi) < 1e-4
    ring_count = major_seg if closed else major_seg + 1
    rings: list[list[bmesh.types.BMVert]] = []

    for i in range(ring_count):
        u = (i / major_seg) * arc_radians
        cu, su = math.cos(u), math.sin(u)
        ring = []
        for j in range(minor_seg):
            v = (j / minor_seg) * 2.0 * math.pi
            cv, sv = math.cos(v), math.sin(v)
            r = major_radius + minor_radius * cv
            x = cu * r
            y = su * r
            z = minor_radius * sv * flatten_z
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    limit = major_seg if closed else major_seg
    for i in range(limit):
        r0 = rings[i]
        r1 = rings[(i + 1) % len(rings)]
        for j in range(minor_seg):
            jn = (j + 1) % minor_seg
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))

    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])

    return finalize_bmesh(
        bm,
        name=name,
        collection=collection,
        material=material,
        bevel_width=0.0,
        uv_scale=0.35,
        smooth=True,
        location=location,
        rotation=rotation,
    )


def _create_double_crystal(
    name: str,
    radius: float,
    half_height: float,
    sides: int,
    collection: bpy.types.Collection,
    material: bpy.types.Material,
    location=(0.0, 0.0, 0.0),
) -> bpy.types.Object:
    """Create a faceted double-terminated Aether crystal with waist bevel."""
    bm = bmesh.new()
    waist = half_height * 0.22
    rings = [
        [Vector((math.cos(2 * math.pi * i / sides) * radius * 0.10, math.sin(2 * math.pi * i / sides) * radius * 0.10, -half_height)) for i in range(sides)],
        [Vector((math.cos(2 * math.pi * i / sides) * radius * 0.92, math.sin(2 * math.pi * i / sides) * radius * 0.92, -waist)) for i in range(sides)],
        [Vector((math.cos(2 * math.pi * i / sides + 0.18 / sides) * radius, math.sin(2 * math.pi * i / sides + 0.18 / sides) * radius, 0.0)) for i in range(sides)],
        [Vector((math.cos(2 * math.pi * i / sides) * radius * 0.92, math.sin(2 * math.pi * i / sides) * radius * 0.92, waist)) for i in range(sides)],
        [Vector((math.cos(2 * math.pi * i / sides) * radius * 0.10, math.sin(2 * math.pi * i / sides) * radius * 0.10, half_height)) for i in range(sides)],
    ]
    add_lofted_tube(bm, rings, cap_start=True, cap_end=True)
    return finalize_bmesh(
        bm,
        name=name,
        collection=collection,
        material=material,
        bevel_width=0.05,
        bevel_segments=1,
        bevel_angle_deg=24.0,
        uv_scale=0.35,
        smooth=False,
        location=location,
    )


# ---------------------------------------------------------------------------
# 1. Aether Nexus Spire (0, 0)
# ---------------------------------------------------------------------------

def build_aether_nexus_spire(
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    location=(0.0, 0.0, 0.0),
) -> dict[str, Any]:
    """Build tiered dais, 4 fluted pylon fins, central spire, crystal core, and 3 energy rings."""
    root = create_empty("Aether_Nexus_Spire", location=location, collection=collection)
    children: list[bpy.types.Object] = []

    # Tiered 12-sided stone & brushed titanium dais
    dais1 = _create_chamfered_cylinder(
        "Nexus_Dais_Base", 14.5, 11.4, 1.4, 12, collection, mats["weathered_basalt"], z_base=0.0, bevel_width=0.18
    )
    dais2 = _create_chamfered_cylinder(
        "Nexus_Dais_Upper", 9.8, 8.2, 1.0, 12, collection, mats["brushed_titanium"], z_base=1.15, bevel_width=0.14
    )
    dais_rim = _create_faceted_torus(
        "Nexus_Dais_Rim", 11.6, 0.24, 36, 10, collection, mats["aether_crystal"], location=(0.0, 0.0, 1.35)
    )
    children.extend([dais1, dais2, dais_rim])

    # Radial access step slabs around the dais
    for i in range(4):
        ang = i * (math.pi / 2.0) + math.pi / 4.0
        step = create_beveled_box_object(
            f"Nexus_Step_{i}",
            (3.6, 3.0, 0.55),
            collection=collection,
            material=mats["ashlar_stone"],
            bevel_width=0.08,
            location=(math.cos(ang) * 12.6, math.sin(ang) * 12.6, 0.28),
            rotation=(0.0, 0.0, ang),
        )
        children.append(step)

    # 4 sweeping fluted pylon fins framing the central spire
    for i in range(4):
        ang = i * (math.pi / 2.0)
        bm = bmesh.new()
        sections = [
            (0.0, 1.45, 2.25, 0.0),
            (3.8, 1.28, 1.95, -0.35),
            (8.6, 0.92, 1.42, -0.85),
            (13.8, 0.42, 0.68, -1.55),
        ]
        rings = []
        # 12-point fluted cross-section (concave channels on +/-X faces)
        profile = [
            (-0.5, -1.0), (0.0, -1.08), (0.5, -1.0),
            (0.56, -0.45), (0.34, -0.2), (0.34, 0.2), (0.56, 0.45),
            (0.5, 1.0), (0.0, 1.08), (-0.5, 1.0),
            (-0.56, 0.45), (-0.34, 0.2), (-0.34, -0.2), (-0.56, -0.45),
        ]
        for z, wx, dy, radial_shift in sections:
            rings.append([Vector((px * wx, py * dy + radial_shift, z)) for px, py in profile])
        add_lofted_tube(bm, rings, cap_start=True, cap_end=True)

        fin = finalize_bmesh(
            bm,
            name=f"Nexus_Fluted_Fin_{i}",
            collection=collection,
            material=mats["dark_trim"],
            bevel_width=0.05,
            bevel_segments=1,
            bevel_angle_deg=32.0,
            uv_scale=0.22,
            smooth=True,
            weighted_normals=True,
            location=(math.cos(ang) * 7.2, math.sin(ang) * 7.2, 1.3),
            rotation=(0.0, 0.0, ang - math.pi / 2.0),
        )
        children.append(fin)

        # Glowing inner Aether conduit strip along each fluted fin
        strip = create_beveled_box_object(
            f"Nexus_Fin_Conduit_{i}",
            (0.24, 0.34, 11.4),
            collection=collection,
            material=mats["aether_crystal"],
            bevel_width=0.03,
            bevel_segments=1,
            location=(math.cos(ang) * 5.85, math.sin(ang) * 5.85, 7.6),
            rotation=(-0.10, 0.0, ang - math.pi / 2.0),
        )
        children.append(strip)

        # Collar clamp footing securing the fin
        clamp = create_beveled_box_object(
            f"Nexus_Fin_Clamp_{i}",
            (2.2, 3.8, 1.15),
            collection=collection,
            material=mats["brushed_titanium"],
            bevel_width=0.10,
            location=(math.cos(ang) * 7.2, math.sin(ang) * 7.2, 1.85),
            rotation=(0.0, 0.0, ang - math.pi / 2.0),
        )
        children.append(clamp)

    # Central tapered obsidian spire with vertical rib bevels
    spire_bm = bmesh.new()
    spire_sections = [
        (2.1, 2.35),
        (5.5, 2.85),
        (14.0, 1.95),
        (22.5, 0.92),
        (27.8, 0.16),
    ]
    spire_rings = []
    for z, r in spire_sections:
        ring = []
        for s in range(8):
            a = s * math.pi / 4.0
            rib = 1.12 if s % 2 == 0 else 0.88
            ring.append(Vector((math.cos(a) * r * rib, math.sin(a) * r * rib, z)))
        spire_rings.append(ring)
    add_lofted_tube(spire_bm, spire_rings, cap_start=True, cap_end=True)
    spire = finalize_bmesh(
        spire_bm,
        name="Nexus_Obsidian_Spire",
        collection=collection,
        material=mats["obsidian"],
        bevel_width=0.06,
        bevel_segments=1,
        bevel_angle_deg=25.0,
        uv_scale=0.18,
        smooth=False,
    )
    children.append(spire)

    # Floating emissive Aether crystal core
    core_crystal = _create_double_crystal(
        "Nexus_Crystal_Core",
        radius=2.25,
        half_height=3.4,
        sides=8,
        collection=collection,
        material=mats["aether_crystal"],
        location=(0.0, 0.0, 13.5),
    )
    children.append(core_crystal)

    # 3 tilted counter-rotating energy rings
    rings_out: list[bpy.types.Object] = []
    ring_specs = [
        (7.6, 0.28, 13.0, (0.45, 0.0, 0.0), mats["aether_crystal"]),
        (10.5, 0.30, 16.3, (0.90, 0.32, 0.0), mats["emissive_violet"]),
        (13.4, 0.32, 19.6, (1.28, 0.62, 0.0), mats["aether_crystal"]),
    ]
    for idx, (maj_r, min_r, z, rot, mat) in enumerate(ring_specs):
        ring_obj = _create_faceted_torus(
            f"Nexus_Energy_Ring_{idx}",
            major_radius=maj_r,
            minor_radius=min_r,
            major_seg=48,
            minor_seg=10,
            collection=collection,
            material=mat,
            location=(0.0, 0.0, z),
            rotation=rot,
        )
        rings_out.append(ring_obj)
        children.append(ring_obj)

    parent_objects(children, root)
    return {
        "name": "aether_nexus_spire",
        "root": root,
        "anim_targets": {
            "nexus_rings": rings_out,
            "nexus_crystal": core_crystal,
        },
    }


# ---------------------------------------------------------------------------
# 2. Oakwood Manor Ruin Arch (-108, 96)
# ---------------------------------------------------------------------------

def build_oakwood_manor_ruin(
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    location=(0.0, 0.0, 0.0),
    seed: int = 212,
) -> dict[str, Any]:
    """Build beveled ashlar stone columns, broken gable arch, rubble, and mint portal."""
    rng = random.Random(seed)
    root = create_empty("Oakwood_Manor_Ruin", location=location, collection=collection)
    children: list[bpy.types.Object] = []

    # 4 stacked ashlar masonry columns with plinths and molded capitals
    for col_idx, (sx, col_h) in enumerate(((-7.2, 10.2), (-2.6, 7.8), (2.6, 7.8), (7.2, 10.2))):
        plinth = create_beveled_box_object(
            f"Ruin_Plinth_{col_idx}",
            (1.92, 1.92, 0.72),
            collection=collection,
            material=mats["ashlar_stone"],
            bevel_width=0.10,
            location=(sx, 0.0, 0.36),
        )
        children.append(plinth)

        # Stacked beveled ashlar drum blocks with slight weathering offset
        course_h = 1.05
        n_courses = max(3, int((col_h - 1.2) / course_h))
        actual_ch = (col_h - 1.2) / n_courses
        for c in range(n_courses):
            jitter_x = rng.uniform(-0.04, 0.04)
            jitter_y = rng.uniform(-0.04, 0.04)
            shrink = 0.04 if c % 2 == 1 else 0.0
            block = create_beveled_box_object(
                f"Ruin_Col_{col_idx}_Ashlar_{c}",
                (1.32 - shrink, 1.32 - shrink, actual_ch - 0.04),
                collection=collection,
                material=mats["ashlar_stone"] if c % 3 != 2 else mats["weathered_basalt"],
                bevel_width=0.09,
                bevel_segments=2,
                location=(sx + jitter_x, jitter_y, 0.72 + (c + 0.5) * actual_ch),
                rotation=(0.0, 0.0, rng.uniform(-0.03, 0.03)),
            )
            children.append(block)

        capital = create_beveled_box_object(
            f"Ruin_Capital_{col_idx}",
            (1.78, 1.78, 0.52),
            collection=collection,
            material=mats["ashlar_stone"],
            bevel_width=0.10,
            location=(sx, 0.0, col_h - 0.22),
        )
        children.append(capital)

    # Segmented beveled lintel spanning the ruined colonnade
    for seg_idx, (lx, lw) in enumerate(((-5.2, 5.8), (0.0, 4.9), (5.2, 5.8))):
        lintel = create_beveled_box_object(
            f"Ruin_Lintel_{seg_idx}",
            (lw, 1.75, 1.48),
            collection=collection,
            material=mats["ashlar_stone"],
            bevel_width=0.12,
            location=(lx, 0.0, 8.35 + (0.12 if seg_idx == 1 else 0.0)),
            rotation=(0.0, rng.uniform(-0.02, 0.02), 0.0),
        )
        children.append(lintel)

    # Central keystone framing the portal opening
    keystone = create_beveled_box_object(
        "Ruin_Keystone",
        (1.15, 2.05, 1.85),
        collection=collection,
        material=mats["weathered_basalt"],
        bevel_width=0.12,
        location=(0.0, 0.0, 8.55),
    )
    children.append(keystone)

    # Broken twin pitched gable wings (fractured asymmetrically at apex)
    gable_l = create_beveled_box_object(
        "Ruin_Broken_Gable_L",
        (8.8, 1.42, 1.05),
        collection=collection,
        material=mats["obsidian"],
        bevel_width=0.11,
        location=(-3.85, 0.0, 10.65),
        rotation=(0.0, -0.48, 0.0),
    )
    gable_r = create_beveled_box_object(
        "Ruin_Broken_Gable_R",
        (6.4, 1.42, 1.05),
        collection=collection,
        material=mats["obsidian"],
        bevel_width=0.11,
        location=(4.35, 0.0, 10.22),
        rotation=(0.0, 0.48, 0.0),
    )
    children.extend([gable_l, gable_r])

    # Scattered fallen ashlar rubble and moss pads around base
    rubble_specs = [
        (-5.2, -3.4, 1.5, 1.1, 0.85),
        (4.6, -2.5, 1.15, 0.95, 0.72),
        (7.9, -3.8, 1.8, 1.3, 1.05),
        (-8.6, -1.8, 1.25, 0.9, 0.78),
        (1.4, -4.6, 1.1, 0.82, 0.58),
        (-2.2, 3.1, 1.45, 1.0, 0.72),
        (6.2, 2.8, 1.2, 0.85, 0.68),
    ]
    for idx, (rx, ry, sx, sy, sz) in enumerate(rubble_specs):
        rub = create_beveled_box_object(
            f"Ruin_Rubble_{idx}",
            (sx, sy, sz),
            collection=collection,
            material=mats["ashlar_stone"] if idx % 2 == 0 else mats["weathered_basalt"],
            bevel_width=0.11,
            location=(rx, ry, sz * 0.42),
            rotation=(rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22), rng.uniform(0.0, math.pi)),
        )
        children.append(rub)

    # Moss cushions nestled along lintel shoulders and plinth edges
    for idx, (mx, my, mz, ms) in enumerate(((-6.8, -0.35, 9.15, 1.1), (6.5, 0.25, 9.12, 1.0), (-3.8, -2.1, 0.28, 1.35))):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=ms)
        for v in bm.verts:
            v.co.z *= 0.28
            v.co.x *= 1.35
            v.co.z += math.sin(v.co.x * 2.5 + idx) * 0.06
        moss_pad = finalize_bmesh(
            bm,
            name=f"Ruin_Moss_Pad_{idx}",
            collection=collection,
            material=mats["moss"],
            uv_scale=0.6,
            smooth=True,
            location=(mx, my, mz),
        )
        children.append(moss_pad)

    # Mint portal ring + translucent energy veil disc
    portal_ring = _create_faceted_torus(
        "Ruin_Portal_Ring",
        major_radius=2.85,
        minor_radius=0.25,
        major_seg=36,
        minor_seg=10,
        collection=collection,
        material=mats["emissive_mint"],
        location=(0.0, 0.0, 3.65),
        rotation=(math.pi / 2.0, 0.0, 0.0),
    )
    disc_bm = bmesh.new()
    bmesh.ops.create_circle(disc_bm, cap_ends=True, radius=2.62, segments=32)
    portal_disc = finalize_bmesh(
        disc_bm,
        name="Ruin_Portal_Disc",
        collection=collection,
        material=mats["portal_disc"],
        uv_scale=0.25,
        smooth=True,
        location=(0.0, 0.0, 3.65),
        rotation=(math.pi / 2.0, 0.0, 0.0),
    )
    children.extend([portal_ring, portal_disc])

    parent_objects(children, root)
    return {
        "name": "oakwood_manor_ruin",
        "root": root,
        "anim_targets": {
            "portal_ring": portal_ring,
            "portal_disc": portal_disc,
        },
    }


# ---------------------------------------------------------------------------
# 3. Foundry Turbine Arch (108, 86)
# ---------------------------------------------------------------------------

def build_foundry_turbine_arch(
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    location=(0.0, 0.0, 0.0),
) -> dict[str, Any]:
    """Build rusted turbine arches, industrial hazard pad, and spinning reactor core."""
    root = create_empty("Foundry_Turbine_Arch", location=location, collection=collection)
    children: list[bpy.types.Object] = []

    pad = create_beveled_box_object(
        "Foundry_Hazard_Pad",
        (22.0, 22.0, 0.65),
        collection=collection,
        material=mats["hazard_plate"],
        bevel_width=0.18,
        location=(0.0, 0.0, 0.32),
    )
    children.append(pad)

    # Corner structural bollards
    for sx in (-9.8, 9.8):
        for sy in (-9.8, 9.8):
            bollard = _create_chamfered_cylinder(
                f"Foundry_Bollard_{sx:+.0f}_{sy:+.0f}",
                0.78, 0.62, 1.85, 8, collection, mats["dark_trim"], z_base=0.55, bevel_width=0.07,
                location=(sx, sy, 0.0),
            )
            children.append(bollard)

    # 4 radial heavy industrial turbine arches with flange collars
    for i in range(4):
        ang = (i / 4.0) * 2.0 * math.pi + 0.4
        ax, ay = math.cos(ang) * 12.6, math.sin(ang) * 12.6
        arch = _create_faceted_torus(
            f"Foundry_Arch_{i}",
            major_radius=11.0,
            minor_radius=1.18,
            major_seg=24,
            minor_seg=10,
            arc_radians=math.pi,
            collection=collection,
            material=mats["rusted_iron"],
            location=(ax, ay, 0.55),
            rotation=(math.pi / 2.0, 0.0, ang + math.pi / 2.0),
        )
        children.append(arch)

        # Bolted gusset collar feet at both ends of each arch
        tangent = Vector((-math.sin(ang), math.cos(ang), 0.0))
        for side in (-1.0, 1.0):
            foot_pos = Vector((ax, ay, 0.85)) + tangent * (side * 11.0)
            foot = create_beveled_box_object(
                f"Foundry_Arch_Foot_{i}_{int(side > 0)}",
                (3.0, 3.0, 1.6),
                collection=collection,
                material=mats["dark_trim"],
                bevel_width=0.14,
                location=foot_pos,
                rotation=(0.0, 0.0, ang),
            )
            children.append(foot)

    # Central stepped turbine housing + cooling fins
    turb_core = _create_chamfered_cylinder(
        "Foundry_Turbine_Core", 4.35, 3.45, 14.5, 12, collection, mats["rusted_iron"], z_base=0.55, bevel_width=0.14
    )
    turb_cap = _create_chamfered_cylinder(
        "Foundry_Turbine_Cap", 3.65, 4.35, 1.55, 12, collection, mats["dark_trim"], z_base=14.6, bevel_width=0.14
    )
    children.extend([turb_core, turb_cap])

    # Radial turbine cooling fins (built via ARRAY modifier over empty rotation OR explicit clean copies)
    fin_base = create_beveled_box_object(
        "Foundry_Cooling_Fins",
        (0.45, 1.45, 10.6),
        collection=collection,
        material=mats["brushed_titanium"],
        bevel_width=0.06,
        location=(0.0, 4.15, 7.6),
    )
    # Create clean circular array via BMesh copy for zero leftover modifier empties
    array_bm = bmesh.new()
    src_bm = bmesh.new()
    src_bm.from_mesh(fin_base.data)
    for k in range(8):
        rot_m = Matrix.Rotation(k * (math.pi / 4.0), 4, "Z")
        tmp_bm = src_bm.copy()
        for v in tmp_bm.verts:
            v.co = rot_m @ (v.co + Vector((0.0, 4.15, 0.0)))
        me_tmp = bpy.data.meshes.new("_tmp_fin")
        tmp_bm.to_mesh(me_tmp)
        tmp_bm.free()
        array_bm.from_mesh(me_tmp)
        bpy.data.meshes.remove(me_tmp)
    src_bm.free()
    bpy.data.objects.remove(fin_base, do_unlink=True)
    fins_obj = finalize_bmesh(
        array_bm,
        name="Foundry_Cooling_Fins",
        collection=collection,
        material=mats["brushed_titanium"],
        uv_scale=0.28,
        smooth=True,
        location=(0.0, 0.0, 7.6),
    )
    children.append(fins_obj)

    # Rotating emissive amber rotor collar
    rotor = _create_faceted_torus(
        "Foundry_Turbine_Rotor",
        major_radius=3.95,
        minor_radius=0.52,
        major_seg=24,
        minor_seg=8,
        collection=collection,
        material=mats["emissive_amber"],
        location=(0.0, 0.0, 9.6),
        flatten_z=1.35,
    )
    children.append(rotor)

    parent_objects(children, root)
    return {
        "name": "foundry_turbine_arch",
        "root": root,
        "anim_targets": {
            "turbine_rotor": rotor,
        },
    }


# ---------------------------------------------------------------------------
# 4. Shattered Monolith Obelisks (-96, -98)
# ---------------------------------------------------------------------------

def build_shattered_monoliths(
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    location=(0.0, 0.0, 0.0),
    seed: int = 409,
) -> dict[str, Any]:
    """Build violet containment ring and 7 hovering fractured obsidian obelisks."""
    rng = random.Random(seed)
    root = create_empty("Shattered_Monoliths", location=location, collection=collection)
    children: list[bpy.types.Object] = []

    base_ring = _create_faceted_torus(
        "Monolith_Base_Ring", 18.0, 0.48, 48, 10, collection, mats["emissive_violet"], location=(0.0, 0.0, 0.65)
    )
    stone_ring = _create_faceted_torus(
        "Monolith_Basalt_Ring", 18.0, 1.05, 32, 8, collection, mats["weathered_basalt"],
        location=(0.0, 0.0, 0.35), flatten_z=0.5,
    )
    children.extend([base_ring, stone_ring])

    obelisks: list[bpy.types.Object] = []
    for i in range(7):
        ang = (i / 7.0) * 2.0 * math.pi
        rad = 15.5 + (i % 2) * 7.5
        ob_h = 11.5 + (i % 3) * 3.8
        fz = 11.5 + (i % 3) * 4.5

        bm = bmesh.new()
        sections = [
            (-ob_h * 0.52, 0.55),
            (-ob_h * 0.25, 2.35),
            (ob_h * 0.28, 2.05),
            (ob_h * 0.50, 0.85),
        ]
        rings = []
        for s_idx, (z, r) in enumerate(sections):
            ring = []
            for k in range(6):
                ka = k * (math.pi / 3.0)
                jag = rng.uniform(0.84, 1.18)
                jz = rng.uniform(-0.55, 0.55) if s_idx in (0, 3) else 0.0
                ring.append(Vector((math.cos(ka) * r * 1.12 * jag, math.sin(ka) * r * 0.78 * jag, z + jz)))
            rings.append(ring)
        add_lofted_tube(bm, rings, cap_start=True, cap_end=True)

        ob = finalize_bmesh(
            bm,
            name=f"Monolith_Obelisk_{i}",
            collection=collection,
            material=mats["obsidian"],
            bevel_width=0.08,
            bevel_segments=1,
            bevel_angle_deg=24.0,
            uv_scale=0.18,
            smooth=False,
            location=(math.cos(ang) * rad, math.sin(ang) * rad, fz),
            rotation=(rng.uniform(-0.18, 0.18), rng.uniform(-0.14, 0.14), ang),
        )
        # Child violet rune crystal core moving with the obelisk
        rune = create_beveled_box_object(
            f"Monolith_Rune_{i}",
            (0.62, 0.62, ob_h * 0.56),
            collection=collection,
            material=mats["emissive_violet"],
            bevel_width=0.04,
            bevel_segments=1,
            location=(0.0, 0.0, 0.2),
        )
        # Offset outward slightly so the rune gleams out of the obelisk facets
        rune.parent = ob
        rune.matrix_parent_inverse.identity()
        rune.location = (0.0, 1.02, 0.25)

        obelisks.append(ob)
        children.append(ob)

    parent_objects(children, root)
    return {
        "name": "shattered_monoliths",
        "root": root,
        "anim_targets": {
            "monolith_obelisks": obelisks,
        },
    }


# ---------------------------------------------------------------------------
# 5. Caldera Horns (104, -104)
# ---------------------------------------------------------------------------

def build_caldera_horns(
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    location=(0.0, 0.0, 0.0),
    seed: int = 515,
) -> dict[str, Any]:
    """Build basalt caldera rim, magma pool, and 6 curved obsidian horns with magma veins."""
    rng = random.Random(seed)
    root = create_empty("Caldera_Horns", location=location, collection=collection)
    children: list[bpy.types.Object] = []

    rim = _create_faceted_torus(
        "Caldera_Basalt_Rim", 24.5, 3.2, 32, 8, collection, mats["weathered_basalt"],
        location=(0.0, 0.0, 0.65), flatten_z=0.55,
    )
    children.append(rim)

    magma_bm = bmesh.new()
    bmesh.ops.create_circle(magma_bm, cap_ends=True, radius=22.5, segments=32)
    magma_pool = finalize_bmesh(
        magma_bm,
        name="Caldera_Magma_Pool",
        collection=collection,
        material=mats["emissive_magma"],
        uv_scale=0.06,
        smooth=True,
        location=(0.0, 0.0, 0.55),
    )
    children.append(magma_pool)

    for i in range(6):
        ang = (i / 6.0) * 2.0 * math.pi
        horn_h = 23.0 + (i % 2) * 8.0
        steps = 8
        sides = 7

        bm = bmesh.new()
        vein_bm = bmesh.new()
        horn_rings = []
        vein_rings = []

        for s in range(steps + 1):
            t = s / float(steps)
            z = t * horn_h
            # Curve gracefully inward toward the caldera center and twist subtly
            inward = -6.8 * (t ** 1.55)
            twist = 0.38 * t
            r = (3.45 * (1.0 - t * 0.88) + 0.25)
            ring = []
            for k in range(sides):
                ka = (k / sides) * 2.0 * math.pi + twist
                ridge = 1.18 if k % 2 == 0 else 0.82
                x = math.cos(ka) * r * ridge
                y = math.sin(ka) * r * ridge + inward
                ring.append(Vector((x, y, z)))
            horn_rings.append(ring)

            # Inner glowing magma fissure channel running up the horn
            vr = max(0.12, r * 0.28)
            vein_center = Vector((0.0, inward - r * 0.68, z))
            vein_rings.append([
                vein_center + Vector((math.cos(2 * math.pi * k / 5) * vr, math.sin(2 * math.pi * k / 5) * vr * 0.6, 0.0))
                for k in range(5)
            ])

        add_lofted_tube(bm, horn_rings, cap_start=True, cap_end=True)
        horn_obj = finalize_bmesh(
            bm,
            name=f"Caldera_Horn_{i}",
            collection=collection,
            material=mats["obsidian"],
            bevel_width=0.06,
            bevel_segments=1,
            bevel_angle_deg=28.0,
            uv_scale=0.14,
            smooth=False,
            location=(math.cos(ang) * 25.5, math.sin(ang) * 25.5, -0.4),
            rotation=(0.0, 0.0, ang + math.pi / 2.0 + rng.uniform(-0.08, 0.08)),
        )

        add_lofted_tube(vein_bm, vein_rings[:-1], cap_start=True, cap_end=True)
        vein_obj = finalize_bmesh(
            vein_bm,
            name=f"Caldera_Magma_Vein_{i}",
            collection=collection,
            material=mats["emissive_magma"],
            uv_scale=0.22,
            smooth=True,
        )
        vein_obj.parent = horn_obj
        vein_obj.matrix_parent_inverse.identity()
        children.append(horn_obj)

    parent_objects(children, root)
    return {
        "name": "caldera_horns",
        "root": root,
        "anim_targets": {
            "caldera_magma": magma_pool,
        },
    }


def build_all_landmarks(
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    arranged: bool = False,
) -> list[dict[str, Any]]:
    """Build all 5 Aether Reach landmark assemblies."""
    offsets = {
        "nexus": (0.0, 0.0, 0.0),
        "ruin": (-55.0, -35.0, 0.0) if arranged else (0.0, 0.0, 0.0),
        "foundry": (55.0, -35.0, 0.0) if arranged else (0.0, 0.0, 0.0),
        "monoliths": (-60.0, 48.0, 0.0) if arranged else (0.0, 0.0, 0.0),
        "caldera": (62.0, 50.0, 0.0) if arranged else (0.0, 0.0, 0.0),
    }
    return [
        build_aether_nexus_spire(mats, collection, location=offsets["nexus"]),
        build_oakwood_manor_ruin(mats, collection, location=offsets["ruin"]),
        build_foundry_turbine_arch(mats, collection, location=offsets["foundry"]),
        build_shattered_monoliths(mats, collection, location=offsets["monoliths"]),
        build_caldera_horns(mats, collection, location=offsets["caldera"]),
    ]
