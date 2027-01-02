"""Procedural keyframe, F-Curve, CYCLES modifier, and NLA animation pipeline.

Compatible with both legacy Blender 3.6-4.3 Actions (`action.fcurves`) and
Blender 4.4-5.3+ Slotted/Layered Actions (`layers -> strips -> channelbags`).
All NLA tracks and CYCLES modifiers can be baked cleanly prior to GLB export.
"""

from __future__ import annotations

import math
from typing import Any, Iterable, Optional, Sequence

import bpy


# ---------------------------------------------------------------------------
# Blender 3.x - 5.3+ Action / F-Curve compatibility helpers
# ---------------------------------------------------------------------------

def _get_action_slot(obj: bpy.types.Object, action: bpy.types.Action):
    """Return the active ActionSlot for `obj` on Blender 4.4+/5.x, else None."""
    anim = obj.animation_data
    slot = getattr(anim, "action_slot", None) if anim is not None else None
    if slot is not None:
        return slot
    slots = getattr(action, "slots", None)
    if slots:
        return slots[0]
    return None


def iter_action_fcurves(
    action: Optional[bpy.types.Action],
    obj: Optional[bpy.types.Object] = None,
) -> list[bpy.types.FCurve]:
    """Return all F-Curves belonging to `action` across Blender 3.x-5.3+."""
    if action is None:
        return []
    # Legacy Blender 3.6 - 4.3 API
    if hasattr(action, "fcurves"):
        return list(action.fcurves)

    # Slotted / Layered Action API (Blender 4.4+ / 5.x)
    slot = _get_action_slot(obj, action) if obj is not None else None
    curves: list[bpy.types.FCurve] = []
    for layer in getattr(action, "layers", ()):
        for strip in getattr(layer, "strips", ()):
            if slot is not None and hasattr(strip, "channelbag"):
                bag = strip.channelbag(slot)
                if bag is not None:
                    curves.extend(bag.fcurves)
                    continue
            for bag in getattr(strip, "channelbags", ()):
                curves.extend(bag.fcurves)
    return curves


def apply_bezier_and_cycles(
    obj: bpy.types.Object,
    action: bpy.types.Action,
    cycles_mode: str = "REPEAT",
    use_ease_in_out: bool = True,
    linear_data_paths: Optional[set[str]] = None,
) -> None:
    """Configure BEZIER interpolation (or LINEAR for constant spins) + CYCLES."""
    linear_paths = linear_data_paths or set()
    for fcurve in iter_action_fcurves(action, obj):
        is_linear = fcurve.data_path in linear_paths
        for kp in fcurve.keyframe_points:
            kp.interpolation = "LINEAR" if is_linear else "BEZIER"
            if not is_linear and use_ease_in_out:
                kp.easing = "EASE_IN_OUT"
                kp.handle_left_type = "AUTO_CLAMPED"
                kp.handle_right_type = "AUTO_CLAMPED"
        fcurve.update()

        # Avoid duplicate CYCLES modifiers if called repeatedly
        has_cycles = any(m.type == "CYCLES" for m in fcurve.modifiers)
        if not has_cycles:
            mod = fcurve.modifiers.new(type="CYCLES")
            mod.mode_before = cycles_mode
            mod.mode_after = cycles_mode


def push_action_to_nla(
    obj: bpy.types.Object,
    track_name: str,
    action: bpy.types.Action,
    start_frame: int = 1,
    repeat: float = 1.0,
    blend_type: str = "REPLACE",
) -> bpy.types.NlaTrack:
    """Push `action` onto a named NLA track and clear active action slot."""
    if not obj.animation_data:
        obj.animation_data_create()
    anim = obj.animation_data
    slot = _get_action_slot(obj, action)

    track = anim.nla_tracks.new()
    track.name = track_name
    strip = track.strips.new(name=track_name, start=start_frame, action=action)
    if slot is not None and hasattr(strip, "action_slot"):
        try:
            strip.action_slot = slot
        except (TypeError, RuntimeError):
            pass
    strip.repeat = repeat
    strip.blend_type = blend_type
    strip.extrapolation = "HOLD"

    # Clear active action so NLA strips drive evaluation cleanly
    anim.action = None
    return track


def _init_action(obj: bpy.types.Object, action_name: str) -> bpy.types.Action:
    if not obj.animation_data:
        obj.animation_data_create()
    action = bpy.data.actions.new(name=action_name)
    obj.animation_data.action = action
    return action


# ---------------------------------------------------------------------------
# Individual Aether Reach landmark animations
# ---------------------------------------------------------------------------

def animate_nexus_rings(
    rings: Sequence[bpy.types.Object],
    frame_start: int = 1,
    frame_end: int = 120,
) -> list[bpy.types.Object]:
    """Counter-rotate 3 tilted Nexus energy rings with smooth cyclic wobble."""
    animated: list[bpy.types.Object] = []
    span = frame_end - frame_start
    mid = frame_start + span * 0.5

    for idx, ring in enumerate(rings):
        action = _init_action(ring, f"NexusRing_{idx}_Loop")
        base_rx, base_ry, base_rz = tuple(ring.rotation_euler)
        direction = -1.0 if idx % 2 == 1 else 1.0
        tilt_amp = 0.14 if idx == 1 else 0.08
        turns = 2.0 * math.pi * direction

        poses = (
            (frame_start, (base_rx, base_ry, base_rz)),
            (int(mid), (base_rx + tilt_amp, base_ry - tilt_amp * 0.7, base_rz + turns * 0.5)),
            (frame_end, (base_rx, base_ry, base_rz + turns)),
        )
        for frame, rot in poses:
            ring.rotation_euler = rot
            ring.keyframe_insert(data_path="rotation_euler", frame=frame)

        # Keep Z spin linear via separate F-Curve mode while X/Y wobble smoothly
        for fc in iter_action_fcurves(action, ring):
            if fc.data_path == "rotation_euler" and fc.array_index == 2:
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
                mod = fc.modifiers.new(type="CYCLES")
                mod.mode_before = "REPEAT_OFFSET"
                mod.mode_after = "REPEAT_OFFSET"
            else:
                for kp in fc.keyframe_points:
                    kp.interpolation = "BEZIER"
                    kp.handle_left_type = "AUTO_CLAMPED"
                    kp.handle_right_type = "AUTO_CLAMPED"
                mod = fc.modifiers.new(type="CYCLES")
                mod.mode_before = "REPEAT"
                mod.mode_after = "REPEAT"
            fc.update()

        push_action_to_nla(ring, f"NexusRingLoop_{idx}", action, start_frame=frame_start)
        animated.append(ring)

    return animated


def animate_crystal_bob(
    crystal: Optional[bpy.types.Object],
    frame_start: int = 1,
    frame_end: int = 120,
    bob_amp: float = 0.95,
) -> list[bpy.types.Object]:
    """Float-bob the central Aether crystal with BEZIER ease + continuous yaw spin."""
    if crystal is None:
        return []
    action = _init_action(crystal, "NexusCrystal_BobLoop")
    bx, by, bz = tuple(crystal.location)
    brx, bry, brz = tuple(crystal.rotation_euler)
    span = frame_end - frame_start
    q1 = frame_start + int(span * 0.25)
    mid = frame_start + int(span * 0.5)
    q3 = frame_start + int(span * 0.75)

    for frame, z_off, yaw in (
        (frame_start, 0.0, 0.0),
        (q1, bob_amp, math.pi * 0.5),
        (mid, 0.0, math.pi),
        (q3, -bob_amp, math.pi * 1.5),
        (frame_end, 0.0, math.pi * 2.0),
    ):
        crystal.location = (bx, by, bz + z_off)
        crystal.keyframe_insert(data_path="location", frame=frame)
        crystal.rotation_euler = (brx, bry, brz + yaw)
        crystal.keyframe_insert(data_path="rotation_euler", frame=frame)

    for fc in iter_action_fcurves(action, crystal):
        if fc.data_path == "rotation_euler" and fc.array_index == 2:
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
            mod = fc.modifiers.new(type="CYCLES")
            mod.mode_before = "REPEAT_OFFSET"
            mod.mode_after = "REPEAT_OFFSET"
        else:
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
                kp.handle_left_type = "AUTO_CLAMPED"
                kp.handle_right_type = "AUTO_CLAMPED"
            mod = fc.modifiers.new(type="CYCLES")
            mod.mode_before = "REPEAT"
            mod.mode_after = "REPEAT"
        fc.update()

    push_action_to_nla(crystal, "CrystalBobLoop", action, start_frame=frame_start)
    return [crystal]


def animate_monolith_obelisks(
    obelisks: Sequence[bpy.types.Object],
    frame_start: int = 1,
    frame_end: int = 120,
    bob_amp: float = 1.25,
) -> list[bpy.types.Object]:
    """Phase-offset hovering bob and subtle rotational sway for Shattered Monoliths."""
    animated: list[bpy.types.Object] = []
    span = frame_end - frame_start

    for idx, ob in enumerate(obelisks):
        action = _init_action(ob, f"Monolith_{idx}_HoverLoop")
        bx, by, bz = tuple(ob.location)
        brx, bry, brz = tuple(ob.rotation_euler)
        phase = (idx / max(1, len(obelisks))) * 2.0 * math.pi
        dir_sign = 1.0 if idx % 2 == 0 else -1.0

        samples = 5
        for s in range(samples):
            t = s / float(samples - 1)
            frame = int(round(frame_start + t * span))
            theta = t * 2.0 * math.pi + phase
            z_off = math.sin(theta) * bob_amp
            roll_off = math.cos(theta) * 0.045
            yaw_off = math.sin(theta) * 0.14 * dir_sign
            ob.location = (bx, by, bz + z_off)
            ob.keyframe_insert(data_path="location", frame=frame)
            ob.rotation_euler = (brx + roll_off, bry - roll_off * 0.6, brz + yaw_off)
            ob.keyframe_insert(data_path="rotation_euler", frame=frame)

        apply_bezier_and_cycles(ob, action, cycles_mode="REPEAT")
        push_action_to_nla(ob, f"MonolithHoverLoop_{idx}", action, start_frame=frame_start)
        animated.append(ob)

    return animated


def animate_portal_pulse(
    portal_ring: Optional[bpy.types.Object],
    portal_disc: Optional[bpy.types.Object],
    frame_start: int = 1,
    frame_end: int = 120,
) -> list[bpy.types.Object]:
    """Slow portal ring rotation + breathing energy scale pulse on Oakwood Manor Ruin."""
    animated: list[bpy.types.Object] = []
    span = frame_end - frame_start
    mid = frame_start + int(span * 0.5)

    if portal_ring is not None:
        action = _init_action(portal_ring, "PortalRing_PulseLoop")
        brx, bry, brz = tuple(portal_ring.rotation_euler)
        for frame, spin, s in (
            (frame_start, 0.0, 0.97),
            (mid, math.pi, 1.035),
            (frame_end, math.pi * 2.0, 0.97),
        ):
            portal_ring.rotation_euler = (brx, bry, brz + spin)
            portal_ring.keyframe_insert(data_path="rotation_euler", frame=frame)
            portal_ring.scale = (s, s, s)
            portal_ring.keyframe_insert(data_path="scale", frame=frame)

        apply_bezier_and_cycles(portal_ring, action, cycles_mode="REPEAT", linear_data_paths={"rotation_euler"})
        push_action_to_nla(portal_ring, "PortalRingLoop", action, start_frame=frame_start)
        animated.append(portal_ring)

    if portal_disc is not None:
        action = _init_action(portal_disc, "PortalDisc_PulseLoop")
        q1 = frame_start + int(span * 0.25)
        q3 = frame_start + int(span * 0.75)
        for frame, sx, sy in (
            (frame_start, 0.95, 0.95),
            (q1, 1.03, 1.01),
            (mid, 0.98, 1.04),
            (q3, 1.04, 0.98),
            (frame_end, 0.95, 0.95),
        ):
            portal_disc.scale = (sx, sy, 1.0)
            portal_disc.keyframe_insert(data_path="scale", frame=frame)

        apply_bezier_and_cycles(portal_disc, action, cycles_mode="REPEAT")
        push_action_to_nla(portal_disc, "PortalDiscPulseLoop", action, start_frame=frame_start)
        animated.append(portal_disc)

    return animated


def animate_foundry_turbine(
    turbine_rotor: Optional[bpy.types.Object],
    frame_start: int = 1,
    frame_end: int = 120,
) -> list[bpy.types.Object]:
    """Spin Foundry turbine energy collar with subtle industrial pulse."""
    if turbine_rotor is None:
        return []
    action = _init_action(turbine_rotor, "FoundryRotor_Loop")
    brx, bry, brz = tuple(turbine_rotor.rotation_euler)
    mid = frame_start + int((frame_end - frame_start) * 0.5)
    for frame, yaw, s in (
        (frame_start, 0.0, 0.99),
        (mid, math.pi * 2.0, 1.03),
        (frame_end, math.pi * 4.0, 0.99),
    ):
        turbine_rotor.rotation_euler = (brx, bry, brz + yaw)
        turbine_rotor.keyframe_insert(data_path="rotation_euler", frame=frame)
        turbine_rotor.scale = (s, s, 1.0)
        turbine_rotor.keyframe_insert(data_path="scale", frame=frame)

    apply_bezier_and_cycles(turbine_rotor, action, cycles_mode="REPEAT", linear_data_paths={"rotation_euler"})
    push_action_to_nla(turbine_rotor, "TurbineSpinLoop", action, start_frame=frame_start)
    return [turbine_rotor]


def animate_caldera_magma(
    magma_pool: Optional[bpy.types.Object],
    frame_start: int = 1,
    frame_end: int = 120,
) -> list[bpy.types.Object]:
    """Gentle breathing magma level swell inside the Caldera rim."""
    if magma_pool is None:
        return []
    action = _init_action(magma_pool, "CalderaMagma_SwellLoop")
    bx, by, bz = tuple(magma_pool.location)
    mid = frame_start + int((frame_end - frame_start) * 0.5)
    for frame, dz, s in (
        (frame_start, 0.0, 0.985),
        (mid, 0.35, 1.02),
        (frame_end, 0.0, 0.985),
    ):
        magma_pool.location = (bx, by, bz + dz)
        magma_pool.keyframe_insert(data_path="location", frame=frame)
        magma_pool.scale = (s, s, 1.0)
        magma_pool.keyframe_insert(data_path="scale", frame=frame)

    apply_bezier_and_cycles(magma_pool, action, cycles_mode="REPEAT")
    push_action_to_nla(magma_pool, "CalderaSwellLoop", action, start_frame=frame_start)
    return [magma_pool]


# ---------------------------------------------------------------------------
# Baking NLA + modifiers into clean keyframe actions before GLB export
# ---------------------------------------------------------------------------

def bake_animations_for_export(
    objects: Iterable[bpy.types.Object],
    frame_start: int = 1,
    frame_end: int = 120,
) -> list[bpy.types.Object]:
    """Bake NLA tracks and CYCLES F-Curve modifiers into raw object keyframes."""
    targets = [o for o in objects if o is not None]
    if not targets:
        return []

    bpy.ops.object.select_all(action="DESELECT")
    for obj in targets:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]

    bpy.ops.nla.bake(
        frame_start=frame_start,
        frame_end=frame_end,
        step=1,
        only_selected=True,
        visual_keying=True,
        clear_constraints=False,
        clear_parents=False,
        use_current_action=False,
        clean_curves=True,
        bake_types={"OBJECT"},
    )

    # Clear unbaked NLA strips on baked objects so exporters emit one clean clip per object
    for obj in targets:
        anim = obj.animation_data
        if anim is None:
            continue
        for track in list(anim.nla_tracks):
            anim.nla_tracks.remove(track)
        if anim.action is not None:
            anim.action.name = f"{obj.name}_Baked"

    return targets


def apply_world_animations(
    anim_targets: dict[str, Any],
    frame_start: int = 1,
    frame_end: int = 120,
    bake: bool = True,
) -> list[bpy.types.Object]:
    """Wire all available landmark animations and optionally bake them for GLB."""
    animated: list[bpy.types.Object] = []

    if anim_targets.get("nexus_rings"):
        animated.extend(animate_nexus_rings(anim_targets["nexus_rings"], frame_start, frame_end))
    if anim_targets.get("nexus_crystal") is not None:
        animated.extend(animate_crystal_bob(anim_targets["nexus_crystal"], frame_start, frame_end))
    if anim_targets.get("monolith_obelisks"):
        animated.extend(animate_monolith_obelisks(anim_targets["monolith_obelisks"], frame_start, frame_end))
    if anim_targets.get("portal_ring") is not None or anim_targets.get("portal_disc") is not None:
        animated.extend(
            animate_portal_pulse(
                anim_targets.get("portal_ring"),
                anim_targets.get("portal_disc"),
                frame_start,
                frame_end,
            )
        )
    if anim_targets.get("turbine_rotor") is not None:
        animated.extend(animate_foundry_turbine(anim_targets["turbine_rotor"], frame_start, frame_end))
    if anim_targets.get("caldera_magma") is not None:
        animated.extend(animate_caldera_magma(anim_targets["caldera_magma"], frame_start, frame_end))

    if bake and animated:
        bake_animations_for_export(animated, frame_start=frame_start, frame_end=frame_end)

    bpy.context.scene.frame_set(frame_start)
    return animated
