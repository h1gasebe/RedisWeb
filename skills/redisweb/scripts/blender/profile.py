"""Build a Y-up lathed GLB and compare silhouettes. Only trace and compare need Pillow."""
import argparse
import json
import math
from pathlib import Path
import struct
import sys


def number(x, lower, upper):
    if type(x) not in (int, float) or not lower <= x <= upper:
        raise ValueError(f"Expected a number in [{lower}, {upper}], got {x!r}")
    return x


def geometry(points, height, segments):
    if not 2 <= len(points) <= 512 or not 8 <= segments <= 512:
        raise ValueError("Provide 2–512 profile points and 8–512 radial segments")
    previous = -1
    for i, (t, r) in enumerate(points):
        number(t, 0, 1)
        number(r, 0, 10)
        if t <= previous or (r == 0 and 0 < i < len(points) - 1):
            raise ValueError("Heights must increase. Only the ends may touch the axis")
        previous = t
    if points[0][0] != 0 or points[-1][0] != 1 or max(r for _, r in points) == 0:
        raise ValueError("The profile must span heights 0 to 1 with a positive radius")
    positions, normals, uv, indices = [], [], [], []
    circle = [(math.cos(i * math.tau / segments), math.sin(i * math.tau / segments))
              for i in range(segments)]
    circle.append(circle[0])
    for j, (t, r) in enumerate(points):
        low, high = points[max(j-1, 0)], points[min(j+1, len(points)-1)]
        dy, dr = high[0] - low[0], high[1] - low[1]
        magnitude = math.hypot(dy, dr)
        for i, (x, z) in enumerate(circle):
            positions.append((r*x*height, (t-.5)*height, r*z*height))
            normals.append((dy*x/magnitude, -dr/magnitude, dy*z/magnitude))
            uv.append((1-i/segments, 1-t))
            if j == 0 or i == segments:
                continue
            b = len(positions) - 1
            a = b - segments - 1
            if points[j-1][1]:
                indices.extend([a, b, a+1])
            if r:
                indices.extend([a+1, b, b+1])
    # Isolate cap normals from the sides. Duplicate the UV seam on the wall.
    for sign, (t, r) in [(-1, points[0]), (1, points[-1])]:
        if not r:
            continue
        center = len(positions)
        for x, z in [(0, 0)] + circle[:-1]:
            positions.append((r*x*height, (t-.5)*height, r*z*height))
            normals.append((0, sign, 0))
            uv.append((.5+.5*x, .5+.5*z*sign))
        for i in range(segments):
            a, b = center + 1 + i, center + 1 + (i+1) % segments
            indices.extend([center, a, b] if sign < 0 else [center, b, a])
    return positions, normals, uv, indices


def linear_rgb(value):
    rgb = bytes.fromhex(value.removeprefix("#"))
    if len(rgb) != 3:
        raise ValueError("Use #rrggbb")
    return [v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in (x/255 for x in rgb)]


def build(spec, segments):
    height = number(spec.get("height_m", .2), .0001, 1000)
    points = spec["profile"]
    p, n, uv, indices = geometry(points, height, segments)
    material = {
        "baseColorFactor": linear_rgb(spec.get("color", "#a9c46f")) + [1],
        "metallicFactor": number(spec.get("metallic", 0), 0, 1),
        "roughnessFactor": number(spec.get("roughness", .34), 0, 1)
    }
    views, accessors, data = [], [], bytearray()
    for channel, layout, attr, kind, target in [
        (p, "<3f", "VEC3", 5126, 34962), (n, "<3f", "VEC3", 5126, 34962),
        (uv, "<2f", "VEC2", 5126, 34962), (indices, "<I", "SCALAR", 5125, 34963)
    ]:
        offset = len(data)
        pack = struct.Struct(layout).pack
        for item in channel:
            data.extend(pack(item) if attr == "SCALAR" else pack(*item))
        accessors.append(dict(bufferView=len(views), componentType=kind, count=len(channel), type=attr))
        views.append(dict(buffer=0, byteOffset=offset, byteLength=len(data)-offset, target=target))
    for op in [min, max]:
        accessors[0][op.__name__] = [op(col) for col in zip(*struct.iter_unpack("<3f", data[:views[0]["byteLength"]]))]
    doc = {
        "asset": {"version": "2.0", "generator": "RedisWeb profile"},
        "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "Product"}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                                     "indices": 3, "material": 0}]}],
        "materials": [{"name": "Surface", "pbrMetallicRoughness": material}],
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(data)}]
    }
    raw = json.dumps(doc, separators=(",", ":"), allow_nan=False).encode()
    raw += b" " * (-len(raw) % 4)
    chunk = struct.pack("<I4s", len(raw), b"JSON") + raw + struct.pack("<I4s", len(data), b"BIN\0") + data
    glb = struct.pack("<4sII", b"glTF", 2, 12+len(chunk)) + chunk
    summary = dict(vertices=len(p), triangles=len(indices)//3, bytes=len(glb),
                   dimensions_m=[b-a for a,b in zip(accessors[0]["min"], accessors[0]["max"])],
                   segments=segments)
    return glb, summary


def save(path, data):
    with path.open("xb") as f:
        f.write(data if isinstance(data, bytes) else (json.dumps(data, indent=2)+"\n").encode())


def mask(path):
    from PIL import Image, ImageOps
    with Image.open(path) as src:
        image = ImageOps.exif_transpose(src).convert("RGBA")
    alpha = image.getchannel("A")
    layer = alpha if alpha.getextrema()[0] < 128 else image.convert("L")
    result = layer.point(lambda x: 255 if x >= 128 else 0)
    if not result.getbbox() or result.getextrema()[0] != 0:
        raise ValueError(f"{path} needs both background and subject")
    return result


def trace(image, samples, height):
    if not 2 <= samples <= 512:
        raise ValueError("Choose 2–512 samples")
    image = image.crop(image.getbbox())
    w, h = image.size
    points = []
    deviations = []
    for i in range(samples):
        t = i/(samples-1)
        y = round((1-t)*(h-1))
        row = image.crop((0,y,w,y+1))
        bounds = row.getbbox()
        if not bounds:
            raise ValueError("Disconnected profile. Mask one continuous solid at a time")
        span = bounds[2]-bounds[0]
        if span != row.histogram()[255]:
            raise ValueError("Holes or detached parts on a sampled row. Mask the main body only")
        points.append([round(t, 8), round(span/(2*h), 8)])
        deviations.append(abs(bounds[0]+bounds[2]-w)/(2*h))
    return dict(height_m=number(height, .0001, 1000), profile=points,
                inferred="Circular cross-sections, symmetry, closed ends and unseen depth",
                maximum_center_shift_over_height=max(deviations))


def compare(ref, actual, aligned, overlay):
    from PIL import Image, ImageChops
    if aligned:
        ref, actual = [im.crop(im.getbbox()) for im in (ref,actual)]
        def scaled(im):
            return im.resize((max(1, round(512*im.width/im.height)),512), Image.Resampling.NEAREST)
        if max(im.width/im.height for im in (ref, actual)) > 20:
            raise ValueError("Excessive aspect ratio. Check mask orientation")
        ref, actual = scaled(ref), scaled(actual)
        width = max(ref.width, actual.width)
        def center(im):
            result = Image.new("L", (width,512))
            result.paste(im, ((width-im.width)//2,0))
            return result
        ref, actual = center(ref), center(actual)
    elif ref.size != actual.size:
        raise ValueError("Match camera and canvas sizes or request shape-only --align")
    overlap = ImageChops.darker(ref, actual).histogram()[255]
    expected, observed = ref.histogram()[255], actual.histogram()[255]
    if overlay:
        with overlay.open("xb") as f:
            Image.merge("RGB", (ref, actual, actual)).save(f, "PNG")
    return dict(mode="shape-only" if aligned else "registered",
                iou=overlap/(expected+observed-overlap), missed_pixels=expected-overlap,
                extra_pixels=observed-overlap)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("build","trace","compare"):
        sub = commands.add_parser(name)
        sub.add_argument("source", type=Path)
        sub.add_argument("target", type=Path)
        if name == "build":
            sub.add_argument("--segments", type=int, default=64)
            sub.add_argument("--max-triangles", type=int)
            sub.add_argument("--max-bytes", type=int)
        elif name == "trace":
            sub.add_argument("--height", type=float, required=True, help="Metres")
            sub.add_argument("--samples", type=int, default=48)
        else:
            sub.add_argument("--align", action="store_true")
            sub.add_argument("--overlay", type=Path)
            sub.add_argument("--min-iou", type=float)
    a = parser.parse_args()
    if a.command == "build":
        data, report = build(json.loads(a.source.read_text(encoding="utf-8-sig")), a.segments)
        print(json.dumps(report))
        for key in ["triangles", "bytes"]:
            limit = getattr(a, "max_"+key)
            if limit is not None and report[key] > limit:
                raise ValueError("Exceeded "+key+" budget")
        save(a.target, data)
    elif a.command == "trace":
        result = trace(mask(a.source), a.samples, a.height)
        save(a.target, result)
        print(json.dumps({k:v for k,v in result.items() if k != "profile"}))
    else:
        report = compare(mask(a.source), mask(a.target), a.align, a.overlay)
        print(json.dumps(report))
        if a.min_iou is not None and report["iou"] < number(a.min_iou, 0, 1):
            return 1
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, KeyError, TypeError, ImportError, OSError) as exc:
        sys.exit(f"Profile error: {exc}")
