// Progress and native scroll control. Time values are milliseconds.
export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v))
export const mix = (a, b, t) => a + (b - a) * t
export const damp = (a, b, dt, tau) => tau > 0 ? mix(a, b, 1 - Math.exp(-dt / tau)) : b
export const smooth = t => t * t * (3 - 2 * t)
export const outQuart = t => 1 - (1 - t) ** 4
export const segment = (p, from = 0, to = 1, ease = smooth) =>
  from === to ? Number(p >= from) : ease(clamp((p - from) / (to - from)))

// Key times may be nonuniform. Each interval can use its own arrival easing.
export function track(keys) {
  if (!keys.length || keys.some(([at, value], i) => !Number.isFinite(at) ||
    !Number.isFinite(value) || (i && at <= keys[i - 1][0]))) {
    throw new TypeError('Expected ascending [time, value, optionalEase] keys')
  }
  return p => {
    for (let i = 1; i < keys.length; i++) {
      const [to, b, ease] = keys[i]
      if (p <= to) {
        const [from, a] = keys[i - 1]
        return mix(a, b, segment(p, from, to, ease))
      }
    }
    return keys[keys.length - 1][1]
  }
}

export function transform(element, { x = 0, y = 0, z = 0, scale = 1, rx = 0, ry = 0, rz = 0, opacity }) {
  element.style.transform = 'translate3d(' + x + 'px,' + y + 'px,' + z + 'px) rotateX(' + rx +
    'deg) rotateY(' + ry + 'deg) rotateZ(' + rz + 'deg) scale(' + scale + ')'
  if (opacity != null) element.style.opacity = String(clamp(opacity))
}

export function maskReveal(element, p, edge = 'left') {
  const hidden = (1 - clamp(p)) * 100 + '%'
  const edges = { left: 1, right: 3, top: 2, bottom: 0 }
  const insets = ['0', '0', '0', '0']
  insets[edges[edge] ?? 1] = hidden
  element.style.clipPath = 'inset(' + insets.join(' ') + ')'
}

// Start when the section reaches 'top'. End when the sticky stage leaves it.
// Pass through:true for full viewport entry-to-exit progress on non-sticky sections.
export function scrollScene(section, render, { stage, top = 0, through = false, smoothing = 80 } = {}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const events = new AbortController()
  let at, length, value, last, raf = 0, dirty = true, closed = false
  function measure() {
    const rect = section.getBoundingClientRect()
    at = rect.top + window.scrollY - (through ? window.innerHeight : top)
    length = Math.max(1, through ? rect.height + window.innerHeight :
      rect.height - (stage?.offsetHeight ?? window.innerHeight))
    dirty = false
  }
  function frame(now) {
    raf = 0
    const reset = dirty
    if (dirty) measure()
    const target = clamp((window.scrollY - at) / length)
    const dt = last == null ? 16 : clamp(now - last, 1, 50)
    last = now
    const next = reset || reduced.matches || value == null ? target : damp(value, target, dt, smoothing)
    const old = value
    value = Math.abs(next - target) < .0002 ? target : next
    if (reset || old !== value) render(value, { target, reduced: reduced.matches, direction: Math.sign(value - (old ?? value)) })
    if (value !== target) queue()
    else last = undefined
  }
  function queue() {
    if (!closed && !raf && !document.hidden) raf = requestAnimationFrame(frame)
  }
  function refresh() { dirty = true; queue() }
  const ro = new ResizeObserver(refresh)
  ro.observe(section)
  ro.observe(document.documentElement)
  if (stage) ro.observe(stage)
  for (const [el, type, fn] of [[window, 'scroll', queue], [window, 'resize', refresh],
    [window, 'pageshow', refresh], [document, 'visibilitychange', refresh], [reduced, 'change', refresh]]) {
    el.addEventListener(type, fn, { passive: true, signal: events.signal })
  }
  queue()
  return {
    refresh,
    seek(p, animate = true) {
      if (closed) return
      if (dirty) measure()
      window.scrollTo({ top: at + clamp(p) * length, behavior: animate && !reduced.matches ? 'smooth' : 'instant' })
    },
    destroy() {
      closed = true
      events.abort()
      ro.disconnect()
      cancelAnimationFrame(raf)
    }
  }
}

// The stage uses CSS sticky and overflow:clip on desktop. Touch and reduced
// motion use native horizontal overflow, including keyboard and trackpad input.
export function horizontalGallery(section, stage, rail, {
  desktop = '(min-width: 800px) and (hover: hover) and (pointer: fine)',
  onProgress = () => {}
} = {}) {
  const wide = matchMedia(desktop)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const events = new AbortController()
  const original = [section.style.height, rail.style.transform, section.getAttribute('data-pinned')]
  let sequence, span = 0, progress = 0, mounted = false, disposed = false, initialized = false
  function report(value) { progress = value; onProgress(value) }
  function measureSpan() { return Math.max(0, rail.scrollWidth - stage.clientWidth) }
  function restore() {
    sequence?.destroy()
    sequence = null
    section.style.height = original[0]
    rail.style.transform = original[1]
    if (original[2] == null) section.removeAttribute('data-pinned')
    else section.setAttribute('data-pinned', original[2])
  }
  function update() {
    if (disposed) return
    span = measureSpan()
    const active = span > 1 && wide.matches && !reduced.matches
    // Transfer the visible item only while the reader is at the sticky stage.
    // A media change above or below the viewport must never navigate the page.
    const switching = initialized && active !== mounted
    const rect = switching && stage.getBoundingClientRect()
    const anchored = switching && Math.abs(rect.top) <= 1 && rect.bottom > 0
    initialized = true
    if (active && !mounted) {
      stage.scrollLeft = 0
      section.setAttribute('data-pinned', '')
      sequence = scrollScene(section, p => {
        rail.style.transform = 'translate3d(' + (-span * p) + 'px,0,0)'
        report(p)
      }, { stage })
    } else if (!active && mounted) {
      restore()
      span = measureSpan()
      stage.scrollTo({ left: span * progress, behavior: 'instant' })
      if (anchored) window.scrollBy({ top: stage.getBoundingClientRect().top - rect.top, behavior: 'instant' })
    }
    mounted = active
    if (mounted) {
      section.style.height = (stage.offsetHeight + span) + 'px'
      sequence.refresh()
      if (anchored) sequence.seek(progress, false)
    } else nativeProgress()
  }
  function nativeProgress() {
    if (!mounted) report(span ? clamp(stage.scrollLeft / span) : 0)
  }
  function go(index, animate = true) {
    if (disposed) return
    const child = rail.children[index]
    if (!child || !span) return
    const x = clamp(child.offsetLeft - rail.children[0].offsetLeft, 0, span)
    if (mounted) sequence.seek(x / span, animate)
    else stage.scrollTo({ left: x, behavior: animate && !reduced.matches ? 'smooth' : 'instant' })
  }
  function focus(e) {
    if (!mounted || !e.target.matches(':focus-visible')) return
    const box = e.target.getBoundingClientRect()
    const frame = stage.getBoundingClientRect()
    if (box.left < frame.left || box.right > frame.right || box.top < 0 || box.bottom > innerHeight) {
      go(Array.from(rail.children).findIndex(child => child.contains(e.target)), false)
    }
  }
  const ro = new ResizeObserver(update)
  ro.observe(rail)
  ro.observe(stage)
  for (const [el, type, fn] of [[wide,'change',update], [reduced,'change',update], [stage,'scroll',nativeProgress], [rail,'focusin',focus]]) {
    el.addEventListener(type, fn, { passive: true, signal: events.signal })
  }
  update()
  return { go, refresh: update, destroy() { disposed = true; events.abort(); ro.disconnect(); restore() } }
}
