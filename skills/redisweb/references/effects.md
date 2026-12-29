# Browser effect recipes

Include the [RedisWeb MIT notice](../LICENSE) when distributing these modules, including in bundled builds.

## Add modules to a project

Run from the target project root. Replace `<RW>` with the absolute skill directory. Select one name or a comma-separated list without spaces.

```sh
node "<RW>/scripts/kit.mjs" src/redisweb scene,interactions --dry-run
node "<RW>/scripts/kit.mjs" src/redisweb scene,interactions
```

The JSON report lists the requested modules, output paths, file status and external npm requirements. This example includes `motion.mjs` and `LICENSE` automatically. Resolve `three` via the project's own toolchain. The command installs no packages. Repeating it keeps identical files. A conflict or linked path stops the copy before writing. Choose another directory and merge manually if local modules were customized.

The examples below run from a sibling of `src/redisweb/` in a client entry point after DOM mount. Each scene should have a named owner for setup and cleanup. Return cleanup functions to the framework's unmount hook.

| Module | Imports | Responsibility |
|---|---|---|
| motion.mjs | none | Time curves, mask, transform, native scroll, sticky rail |
| interactions.mjs | motion.mjs | Pointer depth, magnetic child, drag, inertia, keyboard |
| scene.mjs | motion.mjs, three | PBR, light rig, camera, parts, clips, renderer, adaptive detail |
| shaders.mjs | motion.mjs, three | Ten progress-driven texture transitions |
| audio.mjs | motion.mjs | Synchronized loops, spatial cues, mix, mute, ducking |

Use a bundler or import map resolving `three` to a single compatible ES module. Tests use Three.js 0.170.0. Preserve its MIT notice when distributing it. All artwork, models, type, textures and audio come from the project or authorized sources. Record license, adaptation and attribution for each one. The modules do not bundle third-party media.

## Product sequence

Use a real product, with named parts and known local axes. Align the camera to the model's dimensions. Here `rig` owns rotation, the lid owns its own offset, and the camera controls framing. The example assumes a model centered near the origin about two world units high. Do not have a second animator writing those properties.

```css
.sequence { position: relative; min-height: 235svh }
.stage { position: sticky; top: 0; height: 100svh; overflow: clip }
.stage canvas, .stage .poster {
  position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain;
}
@media (prefers-reduced-motion: reduce) {
  .sequence { min-height: auto }
  .stage { position: relative; height: 65svh }
}
```

Position a lightweight poster under an initially hidden canvas. For transparent scenes hide the poster after the first successful frame and restore it on failure or context loss. Keep product information and a direct purchase path in HTML at every point. If resizing changes aspect ratio, compute a separate narrow camera path that fits both product and controls.

```js
import { scrollScene, segment } from './redisweb/motion.mjs'
import { dragTurn } from './redisweb/interactions.mjs'
import { mountScene, fly, fitSubject, explode } from './redisweb/scene.mjs'

export function mountProduct({ section, stage, canvas, poster, grip, scene, camera, rig, lid }) {
  const framing = fly(camera, [
    { at: 0, eye: [0, .3, 5], target: [0, 0, 0], fov: 40 },
    { at: .6, eye: [3, 2, 4], target: [0, .3, 0], fov: 36 },
    { at: 1, eye: [0, .6, 6], target: [0, .4, 0], fov: 38 }
  ])
  const spread = explode([{ node: lid, delta: [0, 1, 0], radians: Math.PI / 3 }])
  const fit = fitSubject(camera, rig, { padding: 1.08 })
  const base = rig.rotation.y
  let p = 0, yaw = 0
  const view = mountScene(canvas, {
    scene, camera,
    beforeDraw() {
      framing(p)
      rig.rotation.y = base + p * Math.PI + yaw
      spread(segment(p, .25, .79))
      fit()
      return false
    },
    onFailure(error) { poster.hidden = false; console.warn(error) }
  })
  const sync = () => { poster.hidden = canvas.style.visibility === 'visible' }
  const watch = new MutationObserver(sync)
  watch.observe(canvas, { attributes: true, attributeFilter: ['style'] })
  sync()
  const scroll = scrollScene(section, (value, { reduced }) => {
    p = reduced ? 0 : value
    view.invalidate()
  }, { stage })
  const stop = dragTurn(grip, angle => { yaw = angle; view.invalidate() })
  return () => {
    watch.disconnect()
    scroll.destroy()
    stop()
    view.destroy()
    rig.rotation.y = base
    spread(0)
    poster.hidden = false
  }
}
```

`fitSubject` checks each visible mesh's bounding sphere after the camera path, rotation and lid movement. Use an unscaled perspective camera and a product-only group. Keep lighting, environment and floor outside it. Update bounds after changing vertices or instance poses. For complex animated assets pass a few simple proxy meshes covering their full motion. Check the framing with the lid open, including at the narrowest viewport.

For a deliberate close-up, author the tight camera keyframes in `fly` and replace `fit()` with `fit(1 - segment(p, .35, .48) + segment(p, .65, .78))`. This fades out the automatic pullback for the close-up, then restores it. `fit(0)` leaves the directed shot untouched. Always apply the absolute camera path first to avoid carrying a previous correction into another frame.

Provide a focusable, named rotation control and document arrow keys and Home. Preserve pinch zoom and native page scroll. For imported animation use `const clip = scrubClip(root, animation)`, then `clip.seek(progress)` inside the draw callback and `clip.destroy()` on teardown. Check loop seams in both directions. Use `disposeTree(root)` only when all geometry, materials and texture maps are exclusively owned by this scene. Dispose shader uniforms, environments, render targets, loaders and post-processing resources separately.

### Surface and lighting choices

- `material(name, overrides)` produces a physical material. The exported `finishes` include chrome, brushed, smokedGlass, frost, water, glaze, wax, foil, fabric, paint, rubber and clay. Apply brand colors with `{color: 0x297eab}` using an actual numeric hex value. Use licensed PBR maps with correct color spaces and UVs.
- `scene.add(lightRig({ key, fill, rim }))` sets up directional lights. For conductive surfaces add a real environment texture with a filtered reflection map. Transparent presets need background geometry. Review transmission and overdraw on low tiers.
- `mountScene` owns one WebGL renderer and redraws only when visible. Return true from `beforeDraw({time,dt,reduced,renderer,detail})` for continuing motion. Use seconds for time and dt. Let it sleep for a settled scene. External inputs call `view.invalidate()`.
- `onDetail(tier, {w,h,ratio})` receives the current pixel budget and dimensions. Use tier.name and tier.detail to select prebuilt LODs, switch transmission to a cheaper finish or thin particle counts. Avoid allocating assets in this callback. Orthographic camera bounds are the caller's responsibility. The four live tiers respond to measured frame intervals. Context errors leave the poster visible. Test device speed separately.

## Horizontal gallery

Use a section containing a viewport and a single long rail. Every immediate rail child is one focusable work or contains an accessible link. Keep arrows and index outside the moving rail. This example assumes left-to-right layout.

```css
.viewport { overflow-x: auto; scroll-snap-type: x proximity; }
.rail { display: flex; width: max-content; gap: 2rem; }
.rail > * { width: min(76vw, 46rem); scroll-snap-align: start; }
[data-pinned] > .viewport {
  position: sticky; top: 0; height: 100svh; overflow: clip;
  display: grid; align-items: center; grid-template-columns: minmax(0, 1fr);
}
```

```js
import { horizontalGallery } from './redisweb/motion.mjs'
const gallery = horizontalGallery(section, viewport, rail, {
  onProgress(p) { progressBar.style.transform = 'scaleX(' + p + ')' }
})
// In an indexed control handler call gallery.go(index).
// On route teardown call gallery.destroy().
```

Touch and reduced-motion layouts keep native overflow. Check focus order, wheel reversal, left and right clipping, and access to the first and last work. Use a standard grid or list when the rail would obscure checkout or compare controls.

## Smaller interactions and shaders

- `track([[0, 0], [.65, 1, outQuart], [1, .84]])` returns a reversible scalar curve. `segment(p, start, end)` maps a subrange to a smooth 0–1 envelope. `scrollScene(section, callback, {through:true})` measures viewport entry to exit. Call `.refresh()` after upstream layout changes. The callback receives a reduced-motion flag. Choose a readable stationary state.
- `transform(node, { x, y, z, rx, ry, rz, scale, opacity })` uses pixels and degrees. `maskReveal(node, p, 'bottom')` clips a visual. Restrict masks to noninteractive artwork. These functions own inline styles. Use dedicated wrappers and restore original values at unmount.
- `depthField(hit, [{ node: foreground, dx: 12, dy: 8, tilt: 4 }, { node: back, dx: -5 }])` offsets child layers. `magnetic(button, icon, 5)` moves the icon alone. `pointerField(hit, (x, y) => ...)` supplies normalized coordinates for lighting. Each returns a cleanup function.
- `const wipe = transition(textureA, textureB, { effect: 'ripple', fold: .07 })` creates a ShaderMaterial for a UV plane. Use `new THREE.Mesh(new THREE.PlaneGeometry(2, 1, 48, 16), wipe.material)` and update `wipe.seek(p, reduced)`. Fold needs mesh subdivisions. Use clamp-to-edge sampling, matched crops and color texture encoding. Dispose `wipe.destroy()` separately from texture ownership.
- The `transitions` export lists dissolve, curtain, iris, ink, liquid, ripple, prism, lens, mirage and vortex. Use masks for progressive reveals, displacement for optical transitions and prism only for short chromatic accents. Keep text and controls outside the distortion. Use a static image on shader rejection.

## Supplied audio

Pass local authorized Blobs, ArrayBuffers or AudioBuffers. Use short, gapless loop stems with matching sample rates and frame counts. Full decoded buffers cost memory. Long programs need a separately managed streaming player. Ensure stem gain sums leave headroom and test actual output.

```js
import { soundscape } from './redisweb/audio.mjs'
const bus = soundscape({
  loops: { base: baseFile, detail: textureFile },
  effects: { open: tapFile }, volume: .22, maxVoices: 4
})
await bus.ready
bus.mix({ base: .72, detail: .24 }, .7)
bus.cue('open', { gain: .3, pan: -.2 })
bus.cue('open', { point: [1, 0, -2] })
bus.duck(.08) // lower the bed beneath dialog or video
bus.duck(1)   // restore on close
// On teardown call bus.destroy().
```

The first loop starts at unit gain and others begin muted. `ready` reports decoding, while `playing` checks actual activation. Autoplay may wait for a trusted gesture. Never block navigation on audio. `bus.mute(true/false)`, `bus.volume(0.35)`, `bus.pause()` and `bus.play()` support user control. Wire an accessible documented shortcut or existing settings action and respect saved mute. Do not intercept typing or focus shortcuts. Trigger spatial cues at meaningful boundaries with a cooldown, and skip decorative audio in quiet mode.


