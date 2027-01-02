"""Headless CLI entrypoint for the ZORVYX Aether Reach Blender asset pipeline.

Usage:
    blender --background --factory-startup --python scripts/blender/aether_reach/build_aether_reach.py -- \\
        --out <output_dir> --mode all|landmarks|foliage
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

# Ensure sibling modules under scripts/blender/aether_reach are importable
SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import bpy  # noqa: E402

from animate_world import apply_world_animations  # noqa: E402
from assets_foliage_props import build_all_foliage_props  # noqa: E402
from assets_landmarks import build_all_landmarks  # noqa: E402
from scene_utils import (  # noqa: E402
    clear_scene,
    collect_hierarchy,
    compute_hierarchy_stats,
    create_lod_copy,
    export_glb,
    get_or_create_collection,
    setup_metric_scene,
)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    if argv is None:
        raw = sys.argv
        argv = raw[raw.index("--") + 1 :] if "--" in raw else []

    parser = argparse.ArgumentParser(
        prog="build_aether_reach.py",
        description="Build and export ZORVYX Aether Reach landmarks and foliage as Y-up GLB files.",
    )
    parser.add_argument(
        "--out",
        default=str(SCRIPT_DIR / "out"),
        help="Output directory for exported .glb files, optional .blend, and manifest.json.",
    )
    parser.add_argument(
        "--mode",
        choices=("all", "landmarks", "foliage"),
        default="all",
        help="Which asset suite to build and export.",
    )
    parser.add_argument(
        "--fps",
        type=int,
        default=30,
        help="Animation frames per second (default: 30).",
    )
    parser.add_argument(
        "--frames",
        type=int,
        default=120,
        help="Loop duration in frames (default: 120 = 4.0s at 30fps).",
    )
    parser.add_argument(
        "--no-lod",
        action="store_true",
        help="Skip generating LOD1 and LOD2 decimated .glb variants.",
    )
    parser.add_argument(
        "--no-bake",
        action="store_true",
        help="Keep procedural F-Curve/NLA modifiers unbaked (useful when inspecting .blend).",
    )
    parser.add_argument(
        "--export-scene",
        action="store_true",
        help="Also export a single arranged showcase GLB combining all built assets.",
    )
    parser.add_argument(
        "--save-blend",
        action="store_true",
        help="Save the generated scene as aether_reach_<mode>.blend in --out.",
    )
    return parser.parse_args(argv)


def _merge_anim_targets(assets: list[dict[str, Any]]) -> dict[str, Any]:
    merged: dict[str, Any] = {}
    for asset in assets:
        for key, value in asset.get("anim_targets", {}).items():
            merged[key] = value
    return merged


def _build_and_export_suite(args: argparse.Namespace) -> dict[str, Any]:
    from scene_utils import build_material_library

    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    frame_start = 1
    frame_end = max(frame_start + 1, int(args.frames))

    clear_scene()
    setup_metric_scene(fps=args.fps, frame_start=frame_start, frame_end=frame_end)
    mats = build_material_library()

    landmarks_col = get_or_create_collection("Landmarks")
    foliage_col = get_or_create_collection("FoliageProps")
    lod_col = get_or_create_collection("LODs")

    built_assets: list[dict[str, Any]] = []
    if args.mode in ("all", "landmarks"):
        built_assets.extend(build_all_landmarks(mats, landmarks_col, arranged=False))
    if args.mode in ("all", "foliage"):
        built_assets.extend(build_all_foliage_props(mats, foliage_col, arranged=False))

    anim_targets = _merge_anim_targets(built_assets)
    animated_objs = apply_world_animations(
        anim_targets,
        frame_start=frame_start,
        frame_end=frame_end,
        bake=not args.no_bake,
    )
    animated_names = {o.name for o in animated_objs}

    manifest: dict[str, Any] = {
        "blender_version": bpy.app.version_string,
        "mode": args.mode,
        "fps": args.fps,
        "frame_range": [frame_start, frame_end],
        "baked_animations": not args.no_bake,
        "coordinate_system": "glTF Y-up (+Y up, meters)",
        "assets": [],
    }

    for asset in built_assets:
        name = asset["name"]
        root = asset["root"]
        hierarchy = collect_hierarchy(root)
        has_anim = any(obj.name in animated_names for obj in hierarchy)
        # Preserve animated local transforms by keeping export_apply=False when animated
        lod0_path = out_dir / f"{name}.glb"
        exp0 = export_glb(
            lod0_path,
            objects=hierarchy,
            export_animations=has_anim,
            export_apply=not has_anim,
            export_yup=True,
        )
        stats0 = compute_hierarchy_stats(root)
        entry: dict[str, Any] = {
            "name": name,
            "animated": has_anim,
            "lods": {
                "LOD0": {**stats0, "path": exp0["path"], "bytes": exp0["bytes"]},
            },
        }
        print(
            f"[export] {name}.glb | {stats0['vertices']} verts | {stats0['triangles']} tris "
            f"| {exp0['bytes'] / 1024:.1f} KiB | anim={has_anim}"
        )

        # Static + silhouette-safe LOD1/LOD2 decimated exports
        if not args.no_lod:
            for lod_idx, ratio in ((1, 0.55), (2, 0.28)):
                lod_root = create_lod_copy(root, lod_index=lod_idx, ratio=ratio, collection=lod_col)
                lod_hierarchy = collect_hierarchy(lod_root)
                lod_path = out_dir / f"{name}_lod{lod_idx}.glb"
                exp_lod = export_glb(
                    lod_path,
                    objects=lod_hierarchy,
                    export_animations=False,
                    export_apply=True,
                    export_yup=True,
                )
                stats_lod = compute_hierarchy_stats(lod_root)
                entry["lods"][f"LOD{lod_idx}"] = {
                    **stats_lod,
                    "path": exp_lod["path"],
                    "bytes": exp_lod["bytes"],
                }
                print(
                    f"[export] {name}_lod{lod_idx}.glb | {stats_lod['vertices']} verts "
                    f"| {stats_lod['triangles']} tris | {exp_lod['bytes'] / 1024:.1f} KiB"
                )
                # Remove temporary LOD hierarchy after export unless saving .blend
                if not args.save_blend:
                    for obj in lod_hierarchy:
                        mesh_data = obj.data if obj.type == "MESH" else None
                        bpy.data.objects.remove(obj, do_unlink=True)
                        if mesh_data is not None and mesh_data.users == 0:
                            bpy.data.meshes.remove(mesh_data)

        manifest["assets"].append(entry)

    # Optional arranged showcase GLB + .blend
    if args.export_scene or args.save_blend:
        clear_scene()
        setup_metric_scene(fps=args.fps, frame_start=frame_start, frame_end=frame_end)
        mats = build_material_library()
        landmarks_col = get_or_create_collection("Landmarks")
        foliage_col = get_or_create_collection("FoliageProps")
        arranged_assets: list[dict[str, Any]] = []
        if args.mode in ("all", "landmarks"):
            arranged_assets.extend(build_all_landmarks(mats, landmarks_col, arranged=True))
        if args.mode in ("all", "foliage"):
            arranged_assets.extend(build_all_foliage_props(mats, foliage_col, arranged=True))
        arr_targets = _merge_anim_targets(arranged_assets)
        apply_world_animations(
            arr_targets,
            frame_start=frame_start,
            frame_end=frame_end,
            bake=not args.no_bake,
        )
        if args.export_scene:
            scene_glb = out_dir / f"aether_reach_{args.mode}_scene.glb"
            exp_scene = export_glb(
                scene_glb,
                objects=None,
                export_animations=True,
                export_apply=False,
                export_yup=True,
            )
            manifest["scene_glb"] = exp_scene
            print(f"[export] {scene_glb.name} | {exp_scene['bytes'] / 1024:.1f} KiB")
        if args.save_blend:
            blend_path = out_dir / f"aether_reach_{args.mode}.blend"
            bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
            manifest["blend_file"] = str(blend_path)
            print(f"[save] {blend_path}")

    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[done] Wrote manifest: {manifest_path}")
    return manifest


def main() -> None:
    args = parse_args()
    _build_and_export_suite(args)


if __name__ == "__main__":
    main()
