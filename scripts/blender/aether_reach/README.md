# Aether Reach — Headless Blender Asset Pipeline

Modular, headless Blender Python (`bpy` / `bmesh`) pipeline generating realistic, beveled, UV-mapped, LOD-ready `.glb` assets (glTF 2.0, **Y-up**, meters) matching **ZORVYX's Aether Reach** open world.

Compatible with **Blender 3.6 – 5.3+** (automatically handles both legacy `action.fcurves` and Blender 4.4+/5.x Slotted/Layered Actions via `channelbags`, plus `Principled BSDF` socket name changes).

## Module Layout

| File | Responsibility |
| --- | --- |
| `scene_utils.py` | Scene reset, metric meters setup, BMesh bevel/loft/triplanar UV helpers, weighted normals, packed seamless procedural textures + `Principled BSDF` materials, `DECIMATE` LOD generator, Y-up GLB exporter |
| `assets_landmarks.py` | BMesh + beveled builders for all 5 Aether Reach biome landmarks |
| `assets_foliage_props.py` | Multi-whorl branching conifers (flared roots + curved needle alpha cards), cleaved boulders, fallen mossy logs, and beveled sci-fi supply crates |
| `animate_world.py` | Keyframe poses, `BEZIER` easing, `CYCLES` looping modifiers, NLA tracks, and `bpy.ops.nla.bake()` baking prior to GLB export |
| `build_aether_reach.py` | CLI entrypoint (`-- --out <dir> --mode all\|landmarks\|foliage`) writing `.glb` files, LODs, optional `.blend` / showcase scene, and `manifest.json` |

## CLI Invocation

### Standard (when `blender` is on `PATH`)

```bash
# Export all landmarks + foliage/props + LOD0/LOD1/LOD2 + baked animations
blender --background --factory-startup --python scripts/blender/aether_reach/build_aether_reach.py -- --out ./outputs/aether_reach --mode all

# Export landmarks only, plus an arranged showcase GLB and .blend lookdev file
blender --background --factory-startup --python scripts/blender/aether_reach/build_aether_reach.py -- --out ./outputs/aether_reach --mode landmarks --export-scene --save-blend

# Export foliage & props only without LOD copies
blender --background --factory-startup --python scripts/blender/aether_reach/build_aether_reach.py -- --out ./outputs/aether_reach --mode foliage --no-lod
```

### Windows PowerShell (explicit Blender install path)

On machines where `blender` is installed under `C:\Program Files\Blender Foundation\` but not added to `PATH`:

```powershell
$blender = "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
& $blender --background --factory-startup --python scripts/blender/aether_reach/build_aether_reach.py -- --out ./outputs/aether_reach --mode all
```

*(Also tested cleanly with Blender 5.0 at `C:\Program Files\Blender Foundation\Blender 5.0\blender.exe`.)*

### CLI Flags

| Flag | Default | Description |
| --- | --- | --- |
| `--out <dir>` | `scripts/blender/aether_reach/out` | Output folder for `.glb` assets, `manifest.json`, and optional `.blend` |
| `--mode all\|landmarks\|foliage` | `all` | Choose full suite, landmarks only, or foliage/props only |
| `--fps <int>` | `30` | Timeline frame rate |
| `--frames <int>` | `120` | Seamless animation loop duration in frames (`120` = 4.0s at 30 fps) |
| `--no-lod` | `false` | Skip `LOD1` (`0.55` ratio) and `LOD2` (`0.28` ratio) decimated `.glb` variants |
| `--no-bake` | `false` | Keep procedural F-Curves/NLA modifiers unbaked (for inspecting `.blend` files) |
| `--export-scene` | `false` | Also export `aether_reach_<mode>_scene.glb` with all assets laid out together |
| `--save-blend` | `false` | Also save `aether_reach_<mode>.blend` in `--out` |

## Asset Specifications

All assets export centered at world origin `(0, 0, 0)` with `+Y` up (Three.js / Godot / glTF 2.0 convention) and `1 unit = 1 meter`.

### Landmarks (`--mode landmarks`)

| GLB Base Name | World Biome | Key Geometry & Materials | Baked Animations |
| --- | --- | --- | --- |
| `aether_nexus_spire.glb` | Central Nexus `(0, 0)` | 2-tier 12-sided chamfered dais (`basalt`, `brushed_titanium`), 4 fluted pylon fins + cyan conduits, obsidian spire, double-terminated crystal core, 3 tilted energy rings | Counter-rotating rings + tilt wobble, crystal vertical bob + yaw spin |
| `oakwood_manor_ruin.glb` | Oakwood Ruin `(-108, 96)` | 4 stacked beveled ashlar stone columns, segmented lintel + keystone, asymmetric broken obsidian gable, scattered rubble, moss pads, mint portal ring + veil disc | Portal ring rotation & pulse, veil disc breathing scale |
| `foundry_turbine_arch.glb` | Foundry Trench `(108, 86)` | Chamfered `hazard_plate` pad (`22m`), corner bollards, 4 radial `rusted_iron` arches, stepped turbine housing, 8 cooling fins, amber rotor collar | Amber rotor collar spin + subtle thrum scale |
| `shattered_monoliths.glb` | Shattered Monoliths `(-96, -98)` | Beveled basalt & emissive violet containment ring (`r=18m`), 7 hovering fractured obsidian obelisks with inset violet runes | Phase-offset vertical hover bob + roll/yaw sway per obelisk |
| `caldera_horns.glb` | Caldera Crown `(104, -104)` | Basalt crater rim, emissive magma lake disc (`r=22.5m`), 6 curved twisted obsidian horns (`23–31m`) with glowing inner magma veins | Magma lake swell & scale pulse |

### Foliage & Props (`--mode foliage`)

| GLB Base Name | Key Geometry & Materials |
| --- | --- |
| `conifer_tall.glb` / `conifer_mid.glb` | Tapered gently curved `bark` trunk with 5 flared root buttresses, 6–7 branch whorls, drooping curved V-folded `conifer_needles` cards with embedded RGBA pine-spray alpha texture (zero cone primitives) |
| `basalt_boulder.glb` / `obsidian_outcrop.glb` | Stratified icosphere carved by deterministic cleavage planes, flat grounded base, triplanar box UVs |
| `fallen_mossy_log.glb` | Bowed hollow/snapped `bark` trunk with splintered end, 3 broken branch stubs, and draped `moss` cushions |
| `supply_crate.glb` | Hard-surface `brushed_titanium` hull, `dark_trim` armored lid/skids/corner gussets/latches, `hazard_plate` belt, emissive Aether status strip |

## Materials & LODs

- Every material in `scene_utils.build_material_library()` builds a procedural `Principled BSDF` graph (`Noise`/`Wave`/`Bump`) **and** packs seamless procedural RGBA textures (via bundled `numpy`) so `.glb` exports preserve albedo detail and pine-needle cutout alpha directly inside any WebGL / glTF viewer.
- Each asset outputs `LOD0` (`<name>.glb`) plus decimated `LOD1` (`<name>_lod1.glb`, 0.55 collapse ratio) and `LOD2` (`<name>_lod2.glb`, 0.28 collapse ratio), preserving small/silhouette-critical parts below 48 polygons.

## Notes on glTF Loading in ZORVYX

- Loaders using Three.js `GLTFLoader` can play baked clips directly via `THREE.AnimationMixer(gltf.scene)` — each animated child object exports its own looped clip (`NexusEnergyRing_*`, `NexusCrystalCore`, `MonolithObelisk_*`, `RuinPortalRing`, `RuinPortalDisc`, `FoundryTurbineRotor`, `CalderaMagmaPool`).
- `conifer_needles` exports with glTF alpha mask (`CLIP`, threshold `0.35`, double-sided), matching Three.js foliage conventions.
