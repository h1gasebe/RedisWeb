# RedisWeb

![RedisWeb demo with an interactive sculpture of twisted red plates](docs/redisweb-preview-en.png)

[Русский](README.ru.md) · [Sources](docs/SOURCES.md) · [Validation and publication](docs/RELEASE.md) · [MIT License](LICENSE)

An autonomous agent skill for immersive website redesign. RedisWeb preserves brand identity, business flows and locked copy while directing one expressive site with interactive 3D, spatial scrolling, original sound design and mobile choreography. It also works on new sites. A plan-only request stays a plan.

## Install

Install for all Codex projects with Node.js, Git and the [Skills CLI](https://github.com/vercel-labs/skills/blob/main/docs/commands.md).

```sh
npx skills add h1gasebe/RedisWeb --skill redisweb -g -a codex
```

Omit `-g` to install in the current project. Review any existing local customizations before replacing a skill.

Alternatively, download the [skill ZIP](https://github.com/h1gasebe/RedisWeb/raw/main/downloads/RedisWeb-skill.zip) or extract the [source ZIP](https://github.com/h1gasebe/RedisWeb/raw/main/downloads/RedisWeb-source.zip). With Node.js 20+ installed, run this from the source folder.

```sh
node tools/install.mjs --codex
```

This copies only `skills/redisweb/` to `~/.agents/skills/redisweb/`. Existing installations are left untouched. For a single project, run the installer by absolute path with `--project` from the target root. Alternatively copy the complete skill folder manually. If you have the small skill-only ZIP, extract its single `redisweb/` folder directly inside your skills directory. Avoid nesting it twice.

Open a new Codex session and select **RedisWeb** or type `$redisweb`. If it is missing, restart the host and verify the single path `~/.agents/skills/redisweb/SKILL.md`. See [Codex skill discovery](https://learn.chatgpt.com/docs/build-skills).

For another Agent Skills host use `node tools/install.mjs --to /path/to/skills` and its own invocation syntax. For a host with folder access but no skill discovery, load [SKILL.md](skills/redisweb/SKILL.md) with the folder intact. Browser, delegation, audio, image and execution capabilities vary by host. There is no dependency on the author's personal skills.

## Try it

> $redisweb Redesign our existing lens shop. Keep checkout, prices, logo and warranty intact. Create one interactive lens cutaway with a camera move into the gallery. Verify desktop and phone layouts.

> $redisweb Resume this project. Check frozen areas. Replace the logo and adapt the scene lighting and action colors.

> $redisweb Plan only. Study relevant interactive references and propose a reversible scroll sequence. Do not edit the site.

## Inside the skill

- Copy selected motion, scene and sound modules with `kit.mjs`. Preview files and dependency requirements first. The tool preserves conflicting local changes.
- Keep the object in frame at phone widths, preserve gallery position across responsive transitions and compose pointer motion with existing CSS transforms.
- Check visible text, links and action targets against project-specific expectations. Review a contact sheet of forward and reverse frames and inspect stalled scenes or missing fallback images. Resume from saved evidence after an interruption.
- A searchable catalog of 220 design links. The original 30 have preview evidence. The 190 additional listings are leads for fresh research. There is no bundled media.
- Reusable ES modules for native scroll, gestures, adaptive Three.js scenes, 12 physical material presets, 10 shader transitions and audio layers. See [integration recipes](skills/redisweb/references/effects.md).
- [3D pipeline](skills/redisweb/references/blender.md) for bodies of revolution from profiles or masks, silhouette inspection and Blender GLB verification. Complex geometry requires actual modeling.
- [Project operations](skills/redisweb/references/operations.md) for private checkpoints, approved regions, scoped preferences and structural history. [Browser review](skills/redisweb/references/review.md) covers screenshots, video, scroll sampling and visual regression.
- Parallel role briefs when the host permits delegation. One lead owns state. No background service, automatic publication or telemetry.

## Dependencies and privacy

No package installation is required to read the instructions. Node 20+ runs the CLI. Browser helpers use Playwright installed in the target project or alongside the skill and its browser binaries. Three.js is needed only for the relevant runtime modules in the project. Geometry uses Python 3.10+, Pillow for masks, and Blender 4.2+ for the optional import and render pass. Use authorized assets. No tracks or external music services are embedded. Browser autoplay can be blocked.

State lives in `~/.redisweb/` by default. Override with `REDISWEB_HOME` outside published content. Screenshots, recordings, saved preferences and explicit source copies are local plaintext. Keep private data out. The host can resume with these files after interruption. Moving the project changes its path key. Removing the skill folder leaves private state separate. Before sharing or purchasing anything, check permission.

This package contains the skill and tests only. No showcase site is included.
