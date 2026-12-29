# Product geometry from references

Use this route for a physical subject that needs an actual mesh. Keep all intermediate files inside a private project work directory. Invoke the following examples from a fresh work directory with the path to the installed scripts substituted for `<tools>`. The tools live in `scripts/blender/` within this skill. Python 3.10+ suffices for the GLB builder. The image commands also need Pillow in that Python environment. Blender runs its own Python interpreter.

## Choose a construction method

- If the user supplies a usable model, inspect its scale, material and node names first. Preserve the editable original. Use a copy for remeshing, splitting parts or baking.
- Bottles, cans, lampshades and turned solids suit the profile builder below. It assumes circular cross-sections around a vertical axis and caps both ends. It cannot infer an open vessel, handle, label or sculpted detail.
- For an irregular product, align front, side and top references to one real measurement. In Blender, use curves or mesh loops for separate volumes, paired orthographic cameras for dimension checks and a perspective camera matched to the product shot for the final comparison. Record hidden surfaces as inferred. A front mask cannot establish depth.
- For articulated objects, define the hinge location and unit scale of each moving part first. Separate the individual meshes and place each pivot on its mechanical axis. Parent them under an unscaled root. Store the closed pose and opened pose explicitly. Interpolate from those poses on every scroll update so reversing direction retraces the same path.
- Preserve the exact logo as a distinct decal or UV texture. Check its orientation from the actual camera. Reuse geometries for repeated parts, unwrap important surfaces and bake high-frequency detail into normal maps. Use linear data for roughness, metallic and normal maps. Use sRGB for base colour and emitted colour. Review silhouettes and texture seams at actual desktop and phone display sizes.

## Generate a lathed mesh

Use a tightly isolated, straight-on cutout with transparency or a white subject on black. Remove shadows and separate objects. The mask threshold is 128 for alpha or luminance. For a solid 240 mm bottle, one possible procedure is

```sh
python "<tools>/profile.py" trace bottle-mask.png shape.json --height 0.240 --samples 48
python "<tools>/profile.py" build shape.json full.glb --segments 96 --max-triangles 10000
python "<tools>/profile.py" build shape.json mobile.glb --segments 32 --max-bytes 150000
```

The example budgets apply only to this asset. Set them to suit the target project. The tool refuses to overwrite an existing file. Use a new revision path for each iteration. A large center shift in the trace report signals a tilted or asymmetric mask. Inspect the shoulders, foot and neck before detailing. Reduce noisy samples to a few well-spaced control points and insert small bevels around changes of slope. The importer does no smoothing of the sampled profile itself.

For a custom profile, write `shape.json` directly. Each pair is height fraction and radius divided by total height, ordered bottom to top. The first coordinate starts at 0 and ends at 1. Radius is positive except at optional tips. For example, a radius of 0.16 on a 240 mm object represents 38.4 mm.

```json
{
  "height_m": 0.24,
  "color": "#36564b",
  "metallic": 0.1,
  "roughness": 0.31,
  "profile": [[0,0.148],[0.012,0.158],[0.04,0.16],[0.65,0.16],[0.72,0.146],[0.8,0.068],[0.83,0.062],[0.98,0.062],[1,0.059]]
}
```

The self-contained GLB has a centred Y-up mesh named `Product`, normals, UVs and a single PBR material named `Surface`. Its report includes triangle count, byte length and dimensions in metres. If Blender is unavailable, test this file directly in the target browser with the project's loader. Provide a real light source or reflection environment before judging the material. The [glTF specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html) defines the asset format.

## Blender review and clean reimport

Use a trusted self-contained GLB. The review script targets Blender 4.2+ with glTF import/export and Cycles available. It starts with an empty file in a fresh background process and rejects an existing output directory. Never run this script inside an interactive editing session.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python "<tools>/verify_blender.py" -- full.glb review-01 --height 0.240 --frame 0.32 --size 768 --max-triangles 10000
```

Inspect the editable `imported.blend`, `roundtrip.glb`, `report.json`, `front.png`, `side.png` and `three-quarter.png`. The round-trip file is a validation artefact. Keep the delivery GLB separate. The script compares triangle, material, mesh, image, skin and animation counts, world dimensions and optional target height. Counts can change for benign reasons such as primitive merging. Investigate before accepting the export. These checks cover static base mesh positions. For skinned assets, modifiers or animation, inspect real playback and extreme poses separately. This route does not validate rig weights, clip names, texture appearance or shader compatibility.

## Measure the result

Compare against a mask prepared at the same camera angle, image size and frame width. The default comparison measures both shape and placement. For a camera-independent check, `--align` normalises height and horizontally centres each cropped silhouette while preserving its aspect ratio. This hides errors of scale and position. Never substitute it for a registered check.

```sh
python "<tools>/profile.py" compare target-front.png review-01/front.png --overlay placement.png
python "<tools>/profile.py" compare bottle-mask.png review-01/front.png --align --overlay shape.png --min-iou 0.94
```

White is overlap, red is missing geometry, cyan is excess. Intersection over union ranges from 0 to 1. Use a project-specific threshold for comparable views. A reference with a different perspective can score poorly despite accurate geometry. For transparent glass, render an opaque silhouette pass on a copy before measuring. If a browser frame differs from the Blender view, check framing, device aspect ratio, colour management, compressed textures and axis conversion before changing geometry. Log filenames, measured errors, inferred details and remaining checks with the project checkpoint.
