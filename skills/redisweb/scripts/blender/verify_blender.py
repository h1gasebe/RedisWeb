"""Review one trusted self-contained GLB with a clean background Blender process."""
import argparse
import json
import math
from pathlib import Path
import struct
import sys
import bpy
from mathutils import Vector


def inspect_container(path):
    with path.open('rb') as f:
        magic, version, size, count, kind = struct.unpack('<4sIII4s', f.read(20))
        if (magic,version,size,kind) != (b'glTF',2,path.stat().st_size,b'JSON') or count > size-20:
            raise ValueError("Invalid GLB header")
        doc = json.loads(f.read(count))
        for item in doc.get('buffers', []) + doc.get('images', []):
            if 'uri' in item and not item['uri'].startswith('data:'):
                raise ValueError("Embed external buffers and images before review")
    return doc


def load(path):
    if 'FINISHED' not in bpy.ops.import_scene.gltf(filepath=str(path)):
        raise ValueError("glTF import failed")
    bpy.context.view_layer.update()
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
    if not meshes:
        raise ValueError("No meshes")
    low = [float('inf')]*3
    high = [-float('inf')]*3
    triangles = 0
    for obj in meshes:
        obj.data.calc_loop_triangles()
        triangles += len(obj.data.loop_triangles)
        for vert in obj.data.vertices:
            for i, coord in enumerate(obj.matrix_world @ vert.co):
                if not math.isfinite(coord):
                    raise ValueError("Non-finite vertex")
                low[i] = min(low[i], coord)
                high[i] = max(high[i], coord)
    if not triangles:
        raise ValueError("No triangles")
    center = (Vector(low)+Vector(high))*.5
    xyz = Vector(high)-Vector(low)
    return dict(triangles=triangles, dimensions_m=[xyz.x,xyz.z,xyz.y],
                materials=len(bpy.data.materials), meshes=len(meshes)), center


def aim(obj, point):
    obj.rotation_euler = (point-obj.location).to_track_quat('-Z','Y').to_euler()


def render(out, center, width, resolution):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 12
    scene.cycles.seed = 8
    scene.cycles.use_denoising = False
    scene.render.resolution_x = scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    for light in scene.objects:
        if light.type == 'LIGHT':
            light.hide_render = True
    scene.world = bpy.data.worlds.new("Review lighting")
    scene.world.color = (.28,.28,.28)
    for position, power in [((-1,-1,1.3),60), ((.9,.65,.7),95), ((.7,-1,.3),17)]:
        bpy.ops.object.light_add(type='AREA', location=center+Vector(position)*width)
        light = bpy.context.object
        light.data.energy = power*width*width
        light.data.shape = 'DISK'
        light.data.size = .8*width
        aim(light,center)
    bpy.ops.object.camera_add()
    camera = scene.camera = bpy.context.object
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = width
    camera.data.clip_start = width*.001
    camera.data.clip_end = width*20
    for label, direction in [('front',(0,-1,0)), ('side',(1,0,0)), ('three-quarter',(.65,-1,.35))]:
        camera.location = center+Vector(direction)*3*width
        aim(camera,center)
        scene.render.filepath = str(out/(label+'.png'))
        if 'FINISHED' not in bpy.ops.render.render(write_still=True):
            raise ValueError("Review render failed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('out',type=Path)
    parser.add_argument('--height',type=float)
    parser.add_argument('--frame',type=float,help="World width of square camera in metres")
    parser.add_argument('--size',type=int,default=768)
    parser.add_argument('--max-triangles',type=int)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    if not bpy.app.background or bpy.data.filepath or bpy.app.version < (4,2,0):
        raise RuntimeError("Run in a new background Blender 4.2+ session without a blend file")
    if not 64 <= args.size <= 4096:
        raise ValueError("Image size must be 64–4096")
    source, out = args.source.resolve(), args.out.resolve()
    doc = inspect_container(source)
    out.mkdir(parents=True,exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    before, _ = load(source)
    # Save the editable master before creating review-only lights and cameras.
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'imported.blend'))
    second = out/'roundtrip.glb'
    if 'FINISHED' not in bpy.ops.export_scene.gltf(filepath=str(second), export_format='GLB'):
        raise ValueError("glTF export failed")
    after_doc = inspect_container(second)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    after, center = load(second)
    issues = []
    for key in ('triangles', 'materials', 'meshes'):
        if before[key] != after[key]:
            issues.append(key+' changed on round trip')
    for key in ('images','animations','skins'):
        if len(doc.get(key,[])) != len(after_doc.get(key,[])):
            issues.append(key+' count changed')
    if not all(math.isclose(x,y,rel_tol=.01,abs_tol=1e-6) for x,y in
               zip(before['dimensions_m'],after['dimensions_m'])):
        issues.append('World dimensions changed')
    if args.height is not None and not math.isclose(after['dimensions_m'][1],args.height,rel_tol=.01):
        issues.append('Unexpected height')
    if args.max_triangles is not None and after['triangles'] > args.max_triangles:
        issues.append('Triangle budget exceeded')
    width = math.hypot(*after['dimensions_m'])*1.1 if args.frame is None else args.frame
    if not math.isfinite(width) or width <= 0:
        raise ValueError("Invalid camera frame")
    report = dict(source=source.name, imported=before, reimported=after,
                  blender_version=bpy.app.version_string, issues=issues, frame_m=width)
    (out/'report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    render(out,center,width,args.size)
    if issues:
        raise ValueError('; '.join(issues))


if __name__ == '__main__':
    main()
