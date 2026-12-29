import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import * as T from 'three'
import { track, segment, damp } from '../skills/redisweb/assets/motion.mjs'
import { finishes, material, adaptiveDetail, fly, explode, scrubClip, disposeTree } from '../skills/redisweb/assets/scene.mjs'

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
        body{margin:0} #s{height:100vh;overflow:auto} [data-pinned] #s{position:sticky;top:0;overflow:clip}
        #r{display:flex;width:max-content} button{flex:none;width:900px;height:80px}
        canvas{position:fixed;left:0;bottom:0;width:64px;height:64px}
      </style>
      <script type="importmap">{"imports":{"three":"/three.mjs"}}</script>
      <section><div id="s"><div id="r"><button>1</button><button>2</button><button>3</button></div></div></section>
      <canvas></canvas>` })
  })
  await page.goto('https://effects.test/')
  await page.evaluate(async () => {
    const { horizontalGallery } = await import('/motion.mjs')
    const { dragTurn } = await import('/interactions.mjs')
    window.railController = horizontalGallery(document.querySelector('section'), document.querySelector('#s'), document.querySelector('#r'), {
      desktop: '(min-width: 800px)', onProgress(p) { window.progress = p }
    })
    window.release = dragTurn(document.querySelector('button'), a => { window.angle = a })
  })
  await page.mouse.move(80, 30)
  await page.mouse.down()
  await page.mouse.move(300, 30)
  await page.mouse.up()
  await page.waitForFunction(() => window.angle > 1)
  await page.evaluate(() => { release(); railController.go(1, false) })
  await page.waitForFunction(() => Math.abs(progress - .5) < .001)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForFunction(() => !document.querySelector('[data-pinned]'))
  await page.evaluate(() => railController.go(2, false))
  await page.waitForFunction(() => progress === 1)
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
