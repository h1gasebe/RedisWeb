import { clamp, damp } from './motion.mjs'

// Move a child layer while measuring the stationary hit target. A transformed
// hit target can oscillate between pointerenter and pointerleave.
export function pointerField(hit, render, { smoothing = 95 } = {}) {
  const fine = matchMedia('(hover: hover) and (pointer: fine)')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const events = new AbortController()
  let tx = 0, ty = 0, x = 0, y = 0, last, raf = 0
  function frame(now) {
    raf = 0
    const dt = last ? Math.min(50, now - last) : 16
    last = now
    x = damp(x, tx, dt, smoothing)
    y = damp(y, ty, dt, smoothing)
    if (Math.abs(tx - x) + Math.abs(ty - y) < .001) { x = tx; y = ty; last = 0 }
    render(x, y)
    if (last && !events.signal.aborted) queue()
  }
  function queue() { if (!raf) raf = requestAnimationFrame(frame) }
  function clear() { tx = ty = 0; queue() }
  function reset() { cancelAnimationFrame(raf); raf = last = x = y = tx = ty = 0; render(0, 0) }
  function move(e) {
    if (!fine.matches || reduced.matches || e.pointerType === 'touch') return
    const r = hit.getBoundingClientRect()
    tx = clamp((e.clientX - r.left) * 2 / Math.max(1, r.width) - 1, -1, 1)
    ty = clamp((e.clientY - r.top) * 2 / Math.max(1, r.height) - 1, -1, 1)
    queue()
  }
  for (const [el, type, fn] of [[hit,'pointermove',move],[hit,'pointerleave',clear],[hit,'pointercancel',clear],
    [window,'blur',clear],[fine,'change',reset],[reduced,'change',reset]]) {
    el.addEventListener(type, fn, { passive: true, signal: events.signal })
  }
  return () => { events.abort(); reset() }
}

export function depthField(hit, layers) {
  const states = layers.map(({ node, dx = 0, dy = 0, tilt = 0 }) => {
    let base, inline, priority
    return (x, y) => {
      if (!x && !y) {
        if (base != null) node.style.setProperty('transform', inline, priority)
        base = undefined
        return
      }
      if (base == null) {
        inline = node.style.transform
        priority = node.style.getPropertyPriority('transform')
        const computed = getComputedStyle(node).transform
        base = computed === 'none' ? '' : computed
      }
      // Apply displacement in screen space, keeping the authored alignment.
      node.style.setProperty('transform', 'translate3d(' + x * dx + 'px,' + y * dy + 'px,0) ' +
        base + ' rotateX(' + -y * tilt + 'deg) rotateY(' + x * tilt + 'deg)', priority)
    }
  })
  return pointerField(hit, (x, y) => states.forEach(render => render(x, y)))
}
export const magnetic = (hit, child, pull = 6) =>
  depthField(hit, [{ node: child, dx: pull, dy: pull }])

// Attach only to a dedicated interactive target. Touch-action keeps vertical
// scrolling and pinch zoom native. Supply a keyboard-focusable control.
export function dragTurn(hit, render, { angle = 0, turns = 1, friction = 170, step = Math.PI / 12 } = {}) {
  const events = new AbortController()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const previous = hit.style.touchAction
  hit.style.touchAction = 'pan-y pinch-zoom'
  let active, raf = 0, velocity = 0, last, dirty = true
  const queue = () => { if (!raf) raf = requestAnimationFrame(frame) }
  function frame(now) {
    raf = 0
    const dt = Math.min(40, Math.max(0, now - last || 0))
    last = now
    if (!active && !reduced.matches && Math.abs(velocity) > .00003) {
      const after = damp(velocity, 0, dt, friction)
      angle += (velocity - after) * friction
      velocity = after
      dirty = true
      queue()
    }
    if (dirty) { dirty = false; render(angle) }
  }
  function stop() {
    const id = active?.id
    active = null
    if (id != null && hit.hasPointerCapture(id)) hit.releasePointerCapture(id)
    velocity = 0
  }
  function down(e) {
    if (active || !e.isPrimary || e.button !== 0) return
    velocity = 0
    active = { id: e.pointerId, x: e.clientX, time: e.timeStamp, ratio: 2 * Math.PI * turns / Math.max(1, hit.clientWidth) }
    hit.setPointerCapture(e.pointerId)
  }
  function move(e) {
    if (active?.id !== e.pointerId) return
    const change = (e.clientX - active.x) * active.ratio
    velocity = clamp(change / Math.max(8, e.timeStamp - active.time), -.017, .017)
    active.x = e.clientX
    active.time = e.timeStamp
    angle += change
    dirty = true
    queue()
  }
  function end(e) {
    if (active?.id !== e.pointerId) return
    if (e.type !== 'pointerup' || e.timeStamp - active.time > 80) velocity = 0
    active = null
    last = performance.now()
    queue()
  }
  function key(e) {
    if (e.altKey || e.ctrlKey || e.metaKey || !['ArrowLeft','ArrowRight','Home'].includes(e.key)) return
    e.preventDefault()
    stop()
    angle = e.key === 'Home' ? 0 : angle + (e.key === 'ArrowRight' ? step : -step)
    dirty = true
    queue()
  }
  for (const [el, type, fn] of [[hit,'pointerdown',down],[hit,'pointermove',move],[hit,'pointerup',end],
    [hit,'pointercancel',end],[hit,'lostpointercapture',end],[hit,'keydown',key],
    [window,'blur',stop],[reduced,'change',stop],[document,'visibilitychange',stop]]) {
    el.addEventListener(type, fn, { signal: events.signal })
  }
  queue()
  return () => { events.abort(); stop(); cancelAnimationFrame(raf); hit.style.touchAction = previous }
}
