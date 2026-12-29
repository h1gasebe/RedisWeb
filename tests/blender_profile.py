"""Run with python tests/blender_profile.py. Pillow tests auto-skip when unavailable."""
from pathlib import Path
import math
import json
import struct
import subprocess
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parents[1] / 'skills/redisweb/scripts/blender'
import importlib.util
spec = importlib.util.spec_from_file_location('redisweb_profile',HERE / 'profile.py')
rw = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rw)
try:
    from PIL import Image, ImageDraw
except ImportError:
    Image = None


class Tests(unittest.TestCase):
    def test_build(self):
        for file in HERE.glob('*.py'):
            compile(file.read_text('utf-8-sig'), str(file), 'exec')
        model = dict(profile=[[0,.2],[.6,.27],[.98,.12],[1,.12]],height_m=.4)
        blob, report = rw.build(model,32)
        self.assertEqual((len(blob),32*8),(report['bytes'], report['triangles']))
        header = struct.unpack('<4sII',blob[:12])
        self.assertEqual(header,(b'glTF',2,len(blob)))
        length = struct.unpack('<I',blob[12:16])[0]
        doc = json.loads(blob[20:20+length])
        binary = blob[28+length:]
        self.assertEqual(len(binary),doc['buffers'][0]['byteLength'])
        def read(i,layout):
            view = doc['bufferViews'][i]
            start = view['byteOffset']
            return list(struct.iter_unpack(layout, binary[start:start+view['byteLength']]))
        points = read(0,'<3f')
        normals = read(1,'<3f')
        self.assertTrue(all(math.isclose(math.hypot(*v),1,abs_tol=1e-6) for v in normals))
        for a,b,c in read(3,'<III'):
            edges = [[points[i][j]-points[a][j] for j in range(3)] for i in [b,c]]
            (x,y,z),(u,v,w) = edges
            face = (y*w-z*v,z*u-x*w,x*v-y*u)
            self.assertGreater(sum(n*f for n,f in zip(normals[a],face)),0)
        self.assertAlmostEqual(report['dimensions_m'][1],.4)
        self.assertEqual(rw.build(model,32)[0],blob)

    def test_invalid_profiles(self):
        for points in [[[0,0],[1,0]],[[.05,.2],[1,1]],[[0,.2],[0,.4],[1,.1]],[[0,.1],[1,-.4]]]:
            with self.assertRaises(ValueError):
                rw.build(dict(profile=points),64)

    @unittest.skipUnless(Image,'Pillow required for mask operations')
    def test_cli(self):
        with tempfile.TemporaryDirectory() as td:
            def cli(*args,code=0):
                result = subprocess.run([sys.executable,str(HERE/'profile.py'),*args],
                                        cwd=td,capture_output=True,text=True)
                self.assertEqual(result.returncode,code,result.stderr)
                if result.stdout:
                    return json.loads(result.stdout)
            for x in [0,20]:
                img = Image.new("RGBA",(110,140))
                ImageDraw.Draw(img).rectangle((10+x,20,69+x,119),fill='red')
                img.save(Path(td)/f'{x}.png')
            self.assertLess(cli('compare','0.png','20.png','--min-iou','.8',code=1)['iou'],.8)
            self.assertEqual(cli('compare','0.png','20.png','--align','--overlay','a.png')['iou'],1)
            cli('trace','0.png','spec.json','--height','.3','--samples','4')
            cli('build','spec.json','a.glb','--max-triangles','2',code=1)
            self.assertFalse((Path(td)/'a.glb').exists())
            result = cli('build','spec.json','a.glb')
            self.assertAlmostEqual(result['dimensions_m'][0],.18)
            cli('build','spec.json','a.glb',code=1)
            self.assertEqual((Path(td)/'a.glb').stat().st_size,result['bytes'])


if __name__ == '__main__':
    unittest.main()

