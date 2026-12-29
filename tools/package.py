"""Build two redistributable ZIPs from the maintained RedisWeb file list."""
import argparse
import hashlib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "skills" / "redisweb"
RUNTIME = """
LICENSE SKILL.md agents/openai.yaml
assets/audio.mjs assets/interactions.mjs assets/motion.mjs assets/scene.mjs assets/shaders.mjs
references/blender.md references/catalog.json references/direction.md references/effects.md
references/experience.md references/operations.md references/preservation.md references/review.md
scripts/blender/profile.py scripts/blender/verify_blender.py
scripts/expect.mjs scripts/frames.mjs scripts/kit.mjs
scripts/diff.mjs scripts/inspect.mjs scripts/io.mjs scripts/palette.mjs scripts/rw.mjs
""".split()
EXTRA = """
docs/redisweb-preview-en.png
.gitignore LICENSE README.md README.ru.md docs/RELEASE.md docs/SOURCES.md package.json package-lock.json
tests/core.mjs tests/effects.mjs tests/expect.mjs tests/kit.mjs tests/blender_profile.py
tools/install.mjs tools/check.mjs tools/blender-smoke.py tools/package.py
""".split()


def read_source(path):
    if path.resolve(strict=True) != path or not path.is_file():
        raise ValueError(f"Expected a regular release file at {path}")
    return path.read_bytes()


def archive(path, files):
    with ZipFile(path, "x") as z:
        for name, content in sorted(files.items()):
            item = ZipInfo(name, (2025, 1, 1, 0, 0, 0))
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            z.writestr(item, content, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(path) as z:
        if sorted(z.namelist()) != sorted(files) or z.testzip() is not None:
            raise ValueError(f"Archive verification failed for {path}")
        for name, content in files.items():
            if z.read(name) != content:
                raise ValueError(f"Byte mismatch in {name}")
    print(path.name, len(files), "files", hashlib.sha256(path.read_bytes()).hexdigest())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    folder = parser.parse_args().destination.resolve()
    if folder.is_relative_to(ROOT):
        parser.error("Choose a directory outside the source tree")
    folder.mkdir(parents=True, exist_ok=True)
    skill = folder / "RedisWeb-skill.zip"
    source = folder / "RedisWeb-source.zip"
    if skill.exists() or source.exists():
        parser.error("An archive with this name exists. Choose a new destination.")
    actual = {f.relative_to(SKILL).as_posix() for f in SKILL.rglob("*") if f.is_file()}
    if actual != set(RUNTIME):
        parser.error(f"Review changes to the runtime manifest: {sorted(actual ^ set(RUNTIME))}")
    runtime = {"redisweb/" + f: read_source(SKILL / f) for f in RUNTIME}
    full = {"RedisWeb/skills/" + f: data for f, data in runtime.items()}
    full.update({"RedisWeb/" + f: read_source(ROOT / f) for f in EXTRA})
    if full["RedisWeb/LICENSE"] != runtime["redisweb/LICENSE"]:
        parser.error("The repository and standalone skill license files must match.")
    if (ROOT / "NOTICE").exists():
        runtime["redisweb/NOTICE"] = full["RedisWeb/NOTICE"] = read_source(ROOT / "NOTICE")
    archive(skill, runtime)
    archive(source, full)


if __name__ == "__main__":
    main()
