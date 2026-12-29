import * as T from 'three'
import { clamp, track } from './motion.mjs'

// Linear-light PBR starting points. Bring a PMREM environment for reflective surfaces.
const surfaces = {
  chrome: { color: 0xe7ebee, metalness: 1, roughness: .09 },
  brushed: { color: 0xbec5ce, metalness: .96, roughness: .37, anisotropy: .6 },
  smokedGlass: { color: 0x949fa5, transmission: .91, thickness: .26, roughness: .07, ior: 1.5 },
  frost: { color: 0xe3effc, transmission: .92, thickness: .18, roughness: .4, ior: 1.47 },
  water: { color: 0xcdf5ff, transmission: .97, thickness: .2, roughness: .06, ior: 1.333 },
  glaze: { color: 0xf3ebde, roughness: .32, clearcoat: .87, clearcoatRoughness: .15 },
  wax: { color: 0x98c434, roughness: .4, clearcoat: .64, clearcoatRoughness: .21 },
  foil: { color: 0xd3dce6, roughness: .18, metalness: .8, iridescence: .95, iridescenceIOR: 1.5 },
  fabric: { color: 0x273c48, roughness: .96, sheen: .76, sheenRoughness: .6, sheenColor: 0xa2b4c3 },
  paint: { color: 0xc72929, metalness: .57, roughness: .29, clearcoat: 1, clearcoatRoughness: .09 },
  rubber: { color: 0x292a2b, roughness: .86, ior: 1.46 },
  clay: { color: 0xc49b76, roughness: .78 }
}
export const finishes = Object.freeze(Object.keys(surfaces))
export function material(name, overrides = {}) {
  if (!finishes.includes(name)) throw new RangeError('Unknown finish: ' + name)
  return new T.MeshPhysicalMaterial({ ...surfaces[name], ...overrides })
}

export function lightRig({ key = 0xfff1de, fill = 0xe3f4ff, rim = 0xfffcf4 } = {}) {
  const group = new T.Group()
  const lights = [[key, 2.3, -3, 5, 4], [fill, .85, 4, 1, 1], [rim, 3, 1, 3, -5]]
  for (const [color, power, x, y, z] of lights) {
    const light = new T.DirectionalLight(color, power)
    light.position.set(x, y, z)
    group.add(light, light.target)
  }
  return group
}

// Offsets use the local axes of each part's parent. Every call starts at bind pose.
export function explode(parts) {
  const states = parts.map(({ node, delta, axis = [0, 1, 0], radians = 0 }) => ({
    node, direction: new T.Vector3(...delta), position: node.position.clone(), rotation: node.quaternion.clone(),
    axis: new T.Vector3(...axis).normalize(), radians
  }))
  return progress => {
    const p = clamp(progress)
    for (const { node, direction, position, rotation, axis, radians } of states) {
      node.position.copy(position).addScaledVector(direction, p)
      node.quaternion.copy(rotation)
      if (radians) node.rotateOnAxis(axis, p * radians)
    }
  }
}

export function fly(camera, keys) {
  const channel = read => track(keys.map(k => [k.at, read(k), k.ease]))
  const eye = [0, 1, 2].map(i => channel(k => k.eye[i]))
  const target = [0, 1, 2].map(i => channel(k => k.target[i]))
  const fov = camera.isPerspectiveCamera && channel(k => k.fov ?? camera.fov)
  return p => {
    camera.position.set(eye[0](p), eye[1](p), eye[2](p))
    camera.lookAt(target[0](p), target[1](p), target[2](p))
    if (fov && camera.fov !== fov(p)) { camera.fov = fov(p); camera.updateProjectionMatrix() }
  }
}

// Run after the absolute camera pose and articulation for each frame.
// Translating the eye backwards preserves the shot's direction and lens settings.
export function fitSubject(camera, subject, { padding = 1.06 } = {}) {
  if (!camera.isPerspectiveCamera || !subject?.isObject3D || !Number.isFinite(padding) || padding < 1) {
    throw new TypeError('Expected a perspective camera, a subject and padding >= 1')
  }
  const frustum = new T.Frustum(), sphere = new T.Sphere(), view = new T.Matrix4()
  let retreat, depth
  function measure(node) {
    if (!node.isMesh) return
    const source = node.isInstancedMesh || node.isSkinnedMesh ? node : node.geometry
    if (!source.boundingSphere) source.computeBoundingSphere()
    if (source.boundingSphere.isEmpty()) return
    view.multiplyMatrices(camera.matrixWorldInverse, node.matrixWorld)
    sphere.copy(source.boundingSphere).applyMatrix4(view)
    const radius = sphere.radius * padding
    depth = Math.max(depth, radius - sphere.center.z)
    for (const plane of frustum.planes) {
      // In camera space every plane except the far plane faces toward -Z.
      if (plane.normal.z >= 0) continue
      retreat = Math.max(retreat, (radius - plane.distanceToPoint(sphere.center)) / -plane.normal.z)
    }
  }
  return (strength = 1) => {
    if (strength <= 0) return 0
    retreat = depth = 0
    subject.updateWorldMatrix(true, true)
    camera.updateWorldMatrix(true, false)
    frustum.setFromProjectionMatrix(camera.projectionMatrix)
    subject.traverseVisible(measure)
    const offset = retreat * clamp(strength)
    if (depth + offset >= camera.far) {
      camera.far = (depth + offset) * 1.05
      camera.updateProjectionMatrix()
    }
    if (offset > 0) {
      camera.translateZ(offset)
      camera.updateWorldMatrix(true, false)
    }
    return offset
  }
}

export function scrubClip(root, clip) {
  const mixer = new T.AnimationMixer(root)
  const action = mixer.clipAction(clip)
  action.setLoop(T.LoopOnce, 1).play()
  action.clampWhenFinished = true
  action.paused = true
  return {
    seek(p) { action.time = clamp(p) * clip.duration; mixer.update(0) },
    destroy() { mixer.stopAllAction(); mixer.uncacheRoot(root) }
  }
}

// Hysteresis and conservative upgrades. Feed only consecutive frames while moving.
export const tiers = Object.freeze([
  { name: 'low', dpr: .8, pixelBudget: 600000, detail: .35 },
  { name: 'medium', dpr: 1, pixelBudget: 1250000, detail: .6 },
  { name: 'high', dpr: 1.5, pixelBudget: 2300000, detail: .85 },
  { name: 'ultra', dpr: 2, pixelBudget: 4100000, detail: 1 }
].map(Object.freeze))

export function adaptiveDetail(initial = 2) {
  let index = clamp(Math.floor(initial), 0, tiers.length - 1), slow = 0, fast = 0
  return {
    get value() { return tiers[index] },
    sample(ms) {
      if (!(ms > 0) || ms > 500) { slow = fast = 0; return false }
      slow = ms > 24 ? slow + 1 : Math.max(0, slow - 1)
      fast = ms < 18.5 ? fast + 1 : 0
      const next = clamp(index + (slow >= 10 ? -1 : fast >= 180 ? 1 : 0), 0, tiers.length - 1)
      if (next === index) return false
      index = next
      slow = fast = 0
      return true
    }
  }
}

// Give the canvas its own CSS size and place a poster immediately beneath it.
// Return true from beforeDraw only for short continuing motion.
export function mountScene(canvas, { scene, camera, beforeDraw = () => false,
  onDetail = () => {}, onFailure = console.warn, initial = 2, rendererOptions = {} }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const events = new AbortController()
  const detail = adaptiveDetail(initial)
  const original = canvas.style.visibility
  canvas.style.visibility = 'hidden'
  let renderer, ro, io, closed = false, inView = false, lost = false
  let dirty = true, raf = 0, last = 0, drawAgain = false, time = 0
  function fail(error) {
    destroy()
    canvas.style.visibility = 'hidden'
    onFailure(error)
  }
  function invalidate() {
    if (!closed && !lost && inView && !document.hidden && !raf) raf = requestAnimationFrame(frame)
  }
  function resize() { dirty = true; invalidate() }
  function frame(now) {
    raf = 0
    if (document.hidden || lost || closed || !inView) return
    try {
      const ms = last ? Math.max(0, now - last) : 0
      last = now
      // Ignore gaps between gestures. A scroll scrub may invalidate every
      // frame externally even when beforeDraw never requests another frame.
      if (detail.sample(!drawAgain && ms > 100 ? 0 : ms)) dirty = true
      const dt = reduced.matches ? 0 : Math.min(.05, ms / 1000)
      time += dt
      if (dirty) {
        const { clientWidth: w, clientHeight: h } = canvas
        if (!w || !h) { last = 0; return }
        const { dpr, pixelBudget } = detail.value
        const ratio = Math.min(dpr, window.devicePixelRatio || 1, Math.sqrt(pixelBudget / (w * h)))
        renderer.setSize(Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)), false)
        if (camera.isPerspectiveCamera) { camera.aspect = w / h; camera.updateProjectionMatrix() }
        dirty = false
        onDetail(detail.value, { w, h, ratio })
      }
      drawAgain = beforeDraw({ dt, time, reduced: reduced.matches, detail: detail.value, renderer })
      renderer.render(scene, camera)
      if (!renderer.getContext().isContextLost()) canvas.style.visibility = 'visible'
      if (drawAgain && !reduced.matches) invalidate()
    } catch (error) { fail(error) }
  }
  function destroy() {
    if (closed) return
    closed = true
    cancelAnimationFrame(raf)
    events.abort()
    ro?.disconnect()
    io?.disconnect()
    renderer?.dispose()
    canvas.style.visibility = original
  }
  try {
    renderer = new T.WebGLRenderer({ alpha: true, antialias: true, ...rendererOptions, canvas })
    renderer.debug.onShaderError = () => { throw new Error('Shader compile or link failed') }
    const options = { signal: events.signal }
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault()
      lost = true
      canvas.style.visibility = 'hidden'
      last = 0
    }, options)
    canvas.addEventListener('webglcontextrestored', () => { lost = false; resize() }, options)
    document.addEventListener('visibilitychange', () => { last = 0; invalidate() }, options)
    window.addEventListener('resize', resize, options)
    reduced.addEventListener('change', invalidate, options)
    ro = new ResizeObserver(resize)
    ro.observe(canvas)
    io = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; last = 0; invalidate() })
    io.observe(canvas)
  } catch (error) { fail(error) }
  return { invalidate, destroy, get available() { return !closed && !lost } }
}

// Only dispose resources exclusively owned by this tree. External environment,
// render targets, loaders and shared texture caches have separate lifetimes.
export function disposeTree(root) {
  const owned = new Set()
  root.traverse(node => {
    if (node.geometry) owned.add(node.geometry)
    if (node.isInstancedMesh) owned.add(node)
    if (node.skeleton) owned.add(node.skeleton)
    for (const m of [node.material].flat()) {
      if (!m) continue
      owned.add(m)
      for (const v of Object.values(m)) if (v?.isTexture) owned.add(v)
    }
  })
  owned.forEach(x => x.dispose())
}
