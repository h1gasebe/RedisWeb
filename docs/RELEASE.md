# Validation and distribution

[English guide](../README.md) · [Руководство на русском](../README.ru.md) · [Source register](SOURCES.md)

## Local verification

Run from the root of a clean source checkout. Node.js 20.6+ supports the test suite. Use Python 3.10+ and install Pillow in a separate Python environment to include silhouette comparisons. Installing npm dependencies and the Chromium binary requires network access on a fresh machine.

```sh
node tools/check.mjs
npm ci
npx playwright install chromium
npm test
python -m pip install Pillow
python tests/blender_profile.py
```

The static check covers entry files, internal document links and catalog integrity. The Node tests exercise portable installation, safe module copying, memory recovery, logo changes, responsive scenes, shader rendering and a silent audio graph. They also verify that browser review detects missing controls, altered text, stalled motion and absent fallback imagery. Allow local loopback for Chromium. Use an environment with WebGL support. A passing run gives no evidence about the sound of a future mix or performance on a real phone.

For a separate native check use `python tools/blender-smoke.py` with Blender on PATH. It generates an object, imports it, saves three views and verifies round-trip export in temporary storage. Alternatively, `python tools/blender-smoke.py --temporary-bpy` downloads the Python module for Blender 5.2.6 and its dependencies. Use a supported Python and platform with binary wheels. This option was tested on Windows with Python 3.13. Budget several hundred MB and network access. The temporary directory is cleaned on completion.

## Prepare a release

1. Check that the skill, package manifest and lockfile agree on the version. Keep the [MIT license](../LICENSE) identical in the repository root and the [standalone skill](../skills/redisweb/LICENSE). Read the [source register](SOURCES.md) and review any new third-party components separately.
2. Run the tests above. Check the release tree for user files, secrets, private notes and media. Keep the website being redesigned outside the repository.
3. Run `python tools/package.py <output-directory>` with an empty destination outside the source tree. It produces `RedisWeb-skill.zip` and `RedisWeb-source.zip`, validates each file against the input bytes and refuses to replace an archive. Check the printed SHA-256 values.
4. Try the small package in a clean skills directory. Check `redisweb/SKILL.md` appears at one level and run `node redisweb/scripts/rw.mjs refs zoom` from its parent. In a fresh agent session ask for a plan only and confirm no target website files change. Verify the host can use the tools it advertises.
5. For a future GitHub release, use the contents of the source folder as repository root and attach the archives to the matching version. Publication requires a separate decision by the owner. None of the included scripts publish, call GitHub or create a release.

## Проверка и выпуск

В чистой копии выполните команды из первого раздела. Тесты браузера открывают временную локальную страницу. Проверка Blender запускается отдельно. Для варианта с `--temporary-bpy` понадобятся интернет и несколько сотен мегабайт свободного места.

Перед публикацией убедитесь, что [лицензия MIT](../LICENSE) в корне проекта совпадает с [копией в папке навыка](../skills/redisweb/LICENSE). Сверьте версии и [источники](SOURCES.md). Команда `python tools/package.py <папка-для-архивов>` собирает архив навыка и архив исходников. Выберите пустую папку за пределами проекта. Проверьте установку в новом чате на запросе «Только план». Публикация на GitHub выполняется отдельно.
