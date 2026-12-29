"""Optional integration check. Downloads bpy only with the explicit --temporary-bpy flag."""
import argparse
from pathlib import Path
import tempfile
import subprocess
import sys
import json
import os

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--temporary-bpy", action="store_true")
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
tools = root / 'skills/redisweb/scripts/blender'
with tempfile.TemporaryDirectory(prefix="redisweb-blender-") as directory:
    tmp = Path(directory)
    env = os.environ.copy()
    if args.temporary_bpy:
        subprocess.run([sys.executable, "-m", "pip", "install", "--no-cache-dir",
                        "--disable-pip-version-check", "--only-binary=:all:", "--target",
                        str(tmp/'deps'), "bpy==5.2.6"], check=True)
        env["PYTHONPATH"] = str(tmp/'deps')
    shape = {"height_m":.2,"profile":[[0,.12],[.1,.14],[.8,.14],[1,.09]]}
    (tmp/'profile.json').write_text(json.dumps(shape),encoding="utf-8")
    subprocess.run([sys.executable, str(tools/'profile.py'), "build", "profile.json", "item.glb"],
                   check=True, cwd=tmp)
    program = [sys.executable] if args.temporary_bpy else [
        "blender", "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code","1","--python"]
    result = subprocess.run([*program, str(tools/'verify_blender.py'), "--", "item.glb",
                    "out", "--height",".2", "--size", "128"], env=env,cwd=tmp,
                    stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if result.returncode:
        print(result.stdout.decode(errors="replace")[-2500:])
        result.check_returncode()
    report = json.loads((tmp/'out/report.json').read_text())
    assert not report['issues'] and all((tmp/'out'/f).stat().st_size>100 for f in
        ('front.png','side.png','three-quarter.png','imported.blend','roundtrip.glb'))
    print(report)
