import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import * as T from 'three'
import { track, segment, damp } from '../skills/redisweb/assets/motion.mjs'
import { finishes, material, adaptiveDetail, fly, fitSubject, explode, scrubClip, disposeTree } from '../skills/redisweb/assets/scene.mjs'

test('motion scrubs backwards and damping is independent of sample rate', () => {
  const pos = track([[0, -3], [.6, 9], [1, 0]])
  assert.equal(pos(.3), 3)
  assert.equal(pos(2), 0)
  assert.equal(pos(-1), -3)
  assert.equal(segment(.1, .2, 0), .5)
  assert.throws(() => track([[0,1],[0,2]]))
  assert.ok(Math.abs(damp(damp(1,4,50,80),4,50,80) - damp(1,4,100,80)) < 1e-8)
})

test('camera, part transforms and clips restore the initial state', () => {
  const camera = new T.PerspectiveCamera()
  const cameraAt = fly(camera, [{ at: 0, eye: [1,2,3], target: [0,0,0] }, { at: 1, eye: [3,0,3], target: [0,0,0], fov: 34 }])
  cameraAt(1)
  assert.equal(camera.fov, 34)
  cameraAt(.5)
  assert.deepEqual(camera.position.toArray(), [2,1,3])
  const part = new T.Group()
  part.position.x = 2
  const spread = explode([{ node: part, delta: [2, 0, 0], radians: Math.PI }])
  spread(1); spread(.5); spread(0)
  assert.deepEqual(part.position.toArray(), [2,0,0])
  assert.deepEqual(part.quaternion.toArray(), [0,0,0,1])
  const clip = new T.AnimationClip('open', 1, [new T.NumberKeyframeTrack('.position[x]', [0,1], [1,5])])
  const turn = scrubClip(part, clip)
  turn.seek(1); assert.equal(part.position.x, 5)
  turn.seek(.5); assert.equal(part.position.x, 3)
  turn.destroy()
  const materials = finishes.map(name => material(name))
  let count = 0
  materials.forEach(m => m.addEventListener('dispose', () => count++))
  disposeTree(new T.Mesh(new T.BoxGeometry(), materials))
  assert.equal(count, finishes.length)
  const detail = adaptiveDetail()
  for (let i=0; i<10; i++) detail.sample(28)
  assert.equal(detail.value.name, 'medium')
  for (let i=0; i<180; i++) detail.sample(16)
  assert.equal(detail.value.name, 'high')
})

test('phone framing covers an opening lid, keeps reverse poses and permits directed closeups', () => {
  const camera = new T.PerspectiveCamera(40, 1, .1, 8)
  const rig = new T.Group()
  const body = new T.Mesh(new T.BoxGeometry(2, 2, 2))
  const lid = new T.Mesh(new T.BoxGeometry(2, .2, 2))
  lid.position.y = 1.1
  rig.add(body, lid)
  const flyTo = fly(camera, [
    { at: 0, eye: [0, .3, 5], target: [0, 0, 0], fov: 40 },
    { at: .6, eye: [3, 2, 4], target: [0, .3, 0], fov: 36 },
    { at: 1, eye: [0, .6, 6], target: [0, .4, 0], fov: 38 }
  ])
  const open = explode([{ node: lid, delta: [0, 1, 0], radians: Math.PI / 3 }])
  const fit = fitSubject(camera, rig, { padding: 1.08 })
  for (const [width, height] of [[320,568], [390,844], [1440,900]]) {
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    const poses = new Map()
    for (const p of [0, .6, 1, .6, 0]) {
      flyTo(p)
      rig.rotation.y = Math.PI * p
      open(segment(p, .25, .79))
      const authored = camera.position.clone()
      assert.equal(fit(0), 0)
      assert.ok(camera.position.equals(authored))
      const distance = fit()
      if (width < 400) assert.ok(distance > 0)
      if (poses.has(p)) assert.ok(camera.position.distanceTo(poses.get(p)) < 1e-8)
      poses.set(p, camera.position.clone())
      for (const mesh of [body, lid]) {
        const vertices = mesh.geometry.attributes.position
        for (let i=0; i<vertices.count; i++) {
          const point = new T.Vector3().fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrixWorld).project(camera)
          assert.ok(point.toArray().every(n=>Math.abs(n)<1), 'clipped product at '+width+'px and '+p)
        }
      }
    }
  }
  disposeTree(rig)
})

test('browser integration with local modules and synthetic silent audio', async t => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 900, height: 600 }, reducedMotion: 'no-preference' })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const files = new Map()
  files.set('/three.mjs', await readFile(new URL(import.meta.resolve('three'))))
  for (const name of ['interactions','audio','motion','scene','shaders']) {
    files.set('/' + name + '.mjs', await readFile(new URL('../skills/redisweb/assets/' + name + '.mjs', import.meta.url)))
  }
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname
    if (files.has(path)) return route.fulfill({ contentType: 'text/javascript', body: files.get(path) })
    if (path !== '/') return route.abort()
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html>
      <style>
        body{margin:0;overflow-anchor:none} #s{height:100vh;overflow:auto} [data-pinned] #s{position:sticky;top:0;overflow:clip}
        #r{display:flex;width:max-content} button{flex:none;width:100vw;height:80px}
        #hit{position:fixed;left:0;top:200px;width:200px;height:80px}
        #layer{position:absolute;left:50%;width:200px;transform:translateX(-50%)}
        canvas{position:fixed;left:0;bottom:0;width:64px;height:64px}
      </style>
      <script type="importmap">{"imports":{"three":"/three.mjs"}}</script>
      <section><div id="s"><div id="r"><button>1</button><button>2</button><button>3</button></div></div></section>
      <footer style="height:200vh"></footer>
      <div id="hit"><span id="layer">Layer</span></div>
      <canvas></canvas>` })
  })
  await page.goto('https://effects.test/')
  await page.evaluate(async () => {
    const { horizontalGallery } = await import('/motion.mjs')
    const { dragTurn, depthField } = await import('/interactions.mjs')
    window.railController = horizontalGallery(document.querySelector('section'), document.querySelector('#s'), document.querySelector('#r'), {
      desktop: '(min-width: 800px)', onProgress(p) { window.progress = p }
    })
    window.release = dragTurn(document.querySelector('button'), a => { window.angle = a })
    window.clearDepth = depthField(document.querySelector('#hit'), [{ node: document.querySelector('#layer'), dx: 10 }])
  })
  await page.mouse.move(195, 220)
  await page.waitForFunction(() => document.querySelector('#layer').getBoundingClientRect().left > 8)
  assert.ok((await page.locator('#layer').boundingBox()).x <= 10)
  await page.mouse.move(350, 220)
  await page.waitForFunction(() => document.querySelector('#layer').style.transform === '')
  await page.mouse.move(195, 220)
  await page.waitForFunction(() => document.querySelector('#layer').getBoundingClientRect().left > 8)
  await page.evaluate(() => clearDepth())
  assert.equal((await page.locator('#layer').boundingBox()).x, 0)
  await page.mouse.move(80, 30)
  await page.mouse.down()
  await page.mouse.move(300, 30)
  await page.mouse.up()
  await page.waitForFunction(() => window.angle > 1)
  await page.evaluate(() => { release(); railController.go(1, false) })
  await page.waitForFunction(() => progress === .5)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForFunction(() => !document.querySelector('[data-pinned]'))
  await page.waitForFunction(() => document.querySelector('#s').scrollLeft === 900)
  assert.equal(await page.evaluate(() => window.scrollY), 0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.waitForFunction(() => document.querySelector('[data-pinned]') && window.scrollY === 900)
  await page.waitForFunction(() => Math.abs(document.querySelectorAll('button')[1].getBoundingClientRect().left) < 1)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(() => !document.querySelector('[data-pinned]') && document.querySelector('#s').scrollLeft === 390)
  await page.setViewportSize({ width: 900, height: 600 })
  await page.waitForFunction(() => document.querySelector('[data-pinned]') && window.scrollY === 900)
  await page.waitForFunction(() => Math.abs(document.querySelectorAll('button')[1].getBoundingClientRect().left) < 1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForFunction(() => !document.querySelector('[data-pinned]'))
  await page.evaluate(() => railController.go(2, false))
  await page.waitForFunction(() => progress === 1)
  await page.evaluate(() => { document.querySelector('section').style.marginTop = '150vh' })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.waitForFunction(() => document.querySelector('[data-pinned]'))
  assert.equal(await page.evaluate(() => window.scrollY), 0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForFunction(() => !document.querySelector('[data-pinned]'))
  assert.equal(await page.evaluate(() => window.scrollY), 0)
  await page.evaluate(() => railController.destroy())

  const report = await page.evaluate(async () => {
    const T = await import('three')
    const { mountScene } = await import('/scene.mjs')
    const { transition, transitions } = await import('/shaders.mjs')
    const scene = new T.Scene(), camera = new T.OrthographicCamera(-1,1,1,-1,.1,10)
    camera.position.z = 2
    const make = color => {
      const tex = new T.DataTexture(new Uint8Array(color), 1, 1)
      tex.needsUpdate = true
      return tex
    }
    const a = make([255,0,0,255]), b = make([0,255,0,255])
    const renderer = new T.WebGLRenderer({ antialias: false })
    renderer.setSize(16, 16)
    renderer.debug.onShaderError = (gl, p, vs, fs) => { throw Error(gl.getShaderInfoLog(vs) + gl.getShaderInfoLog(fs)) }
    const geo = new T.PlaneGeometry(2,2,8,8)
    const gl = renderer.getContext()
    const pix = new Uint8Array(4)
    for (const effect of transitions) {
      const wipe = transition(a,b,{effect,fold:.05})
      const mesh = new T.Mesh(geo,wipe.material)
      scene.add(mesh)
      for (const p of [0,.5,1]) {
        wipe.seek(p)
        renderer.render(scene,camera)
        gl.readPixels(8,8,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pix)
        if ((p === 0 && pix[0] < 250) || (p === 1 && pix[1] < 250) || !pix[3]) throw Error(effect + ' failed ' + pix)
      }
      scene.remove(mesh)
      wipe.destroy()
    }
    geo.dispose(); a.dispose(); b.dispose(); renderer.dispose()
    const canvas = document.querySelector('canvas')
    let draws = 0
    const view = mountScene(canvas, { scene, camera, beforeDraw() { draws++; return true } })
    await new Promise(resolve => setTimeout(resolve,300))
    const result = [draws, canvas.style.visibility, view.available]
    view.destroy()
    return result
  })
  assert.deepEqual(report,[1,'visible',true])
  const audio = await page.evaluate(async () => {
    const { soundscape } = await import('/audio.mjs')
    const silent = new AudioBuffer({ length: 48000, sampleRate: 48000 })
    const bus = soundscape({ loops: { base: silent, detail: silent }, effects: { tap: silent }, maxVoices: 2 })
    if (!await bus.ready) throw Error('Audio initialization failed')
    bus.play()
    await new Promise(resolve => setTimeout(resolve,100))
    bus.mix({base:.4, detail:.6})
    const spatial = bus.cue('tap', {point:[1,0,-1]})
    const stereo = bus.cue('tap', {pan:-.5})
    const limited = bus.cue('tap')
    bus.mute()
    const quiet = bus.playing
    bus.destroy()
    return [spatial, stereo, limited, quiet]
  })
  assert.deepEqual(audio,[true,true,false,false])
  assert.deepEqual(errors,[])
})
