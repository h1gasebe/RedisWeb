import { clamp } from './motion.mjs'

// The caller supplies authorized audio as AudioBuffers, ArrayBuffers or Blobs.
// No network access, synthesis, song transcription or external media providers.
// A single context keeps decoded, equal-length loop stems sample-aligned.
export function soundscape({ loops = {}, effects = {}, volume = .35, maxVoices = 6,
  muted = false, autoStart = true, onFailure = console.warn } = {}) {
  const events = new AbortController()
  let ctx, output, bed, closed = false, running = false, primed = false
  let wantsPlay = autoStart
  const tracks = new Map(), clips = new Map(), voices = new Set()
  const levels = new Map()
  function fade(param, value, seconds) {
    if (!param || closed) return
    const now = ctx.currentTime
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now)
    else {
      const current = param.value
      param.cancelScheduledValues(now)
      param.setValueAtTime(current, now)
    }
    param.linearRampToValueAtTime(clamp(value), now + Math.max(.005, seconds))
  }
  async function decode(data) {
    if (data instanceof AudioBuffer) return data
    const copy = data instanceof Blob ? await data.arrayBuffer() : data.slice(0)
    return ctx.decodeAudioData(copy)
  }
  function arm() {
    if (closed || running || !primed || !wantsPlay || document.hidden || muted || ctx.state !== 'running') return
    const when = ctx.currentTime + .04
    for (const [name, track] of tracks) {
      const src = ctx.createBufferSource()
      src.buffer = track.buffer
      src.loop = true
      track.gain.gain.value = levels.get(name) ?? 0
      src.connect(track.gain)
      src.start(when)
      track.source = src
    }
    running = true
  }
  function resume() {
    if (closed || muted || !wantsPlay || document.hidden) return
    if (ctx.state === 'running') arm()
    else if (!events.signal.aborted) {
      // Autoplay denial can leave this promise pending. Loading does not wait on it.
      ctx.resume().then(arm).catch(error => { if (!closed) onFailure(error) })
    }
  }
  function visibility() {
    if (closed) return
    if (document.hidden || muted || !wantsPlay) {
      if (ctx.state === 'running') ctx.suspend().catch(error => { if (!closed) onFailure(error) })
    } else resume()
  }
  function destroy() {
    if (closed) return
    closed = true
    events.abort()
    for (const track of tracks.values()) track.source?.stop()
    for (const voice of voices) voice.stop()
    voices.clear()
    tracks.clear()
    clips.clear()
    ctx?.close().catch(onFailure)
  }
  async function prepare() {
    try {
      ctx = new AudioContext()
      output = ctx.createGain()
      output.gain.value = muted ? 0 : clamp(volume)
      bed = ctx.createGain()
      bed.connect(output)
      output.connect(ctx.destination)
      const opts = { signal: events.signal }
      ctx.addEventListener('statechange', arm, opts)
      for (const event of ['pointerdown', 'touchend', 'click', 'keydown']) {
        document.addEventListener(event, resume, { ...opts, capture: true, passive: true })
      }
      document.addEventListener('visibilitychange', visibility, opts)
      visibility()
      const names = Object.keys(loops)
      if (names.length) levels.set(names[0], 1)
      const beds = await Promise.all(names.map(name => decode(loops[name])))
      if (closed) return false
      if (beds.some(buffer => buffer.length !== beds[0].length || buffer.sampleRate !== beds[0].sampleRate)) {
        throw new Error('Loop layers must share a sample rate and frame count')
      }
      names.forEach((name, i) => {
        const gain = ctx.createGain()
        gain.connect(bed)
        tracks.set(name, { buffer: beds[i], gain })
      })
      for (const [name, file] of Object.entries(effects)) {
        try {
          const clip = await decode(file)
          if (closed) return false
          clips.set(name, clip)
        } catch (error) { if (!closed) onFailure(error) }
      }
      primed = true
      arm()
      return true
    } catch (error) {
      if (!closed) { destroy(); onFailure(error) }
      return false
    }
  }
  return {
    ready: prepare(),
    get playing() { return Boolean(!closed && running && ctx?.state === 'running' && wantsPlay && !muted) },
    play() { wantsPlay = true; resume() },
    pause() { wantsPlay = false; visibility() },
    volume(gain) { volume = clamp(gain); if (!muted) fade(output?.gain, volume, .06) },
    mute(value = true) {
      muted = Boolean(value)
      fade(output?.gain, muted ? 0 : volume, .06)
      visibility()
    },
    duck(gain = .16, seconds = .24) { fade(bed?.gain, gain, seconds) },
    mix(targets, seconds = .45) {
      for (const [name, value] of Object.entries(targets)) {
        levels.set(name, clamp(value))
        fade(tracks.get(name)?.gain.gain, value, seconds)
      }
    },
    cue(name, { gain = .55, pan = 0, point, rate = 1 } = {}) {
      if (!this.playing || !clips.has(name) || voices.size >= maxVoices || document.hidden) return false
      const src = ctx.createBufferSource()
      src.buffer = clips.get(name)
      src.playbackRate.value = clamp(rate, .5, 2)
      const level = ctx.createGain()
      level.gain.value = clamp(gain)
      const spatial = point ? ctx.createPanner() : ctx.createStereoPanner()
      if (point) {
        const [x, y, z] = point
        spatial.positionX.value = x
        spatial.positionY.value = y
        spatial.positionZ.value = z
      } else spatial.pan.value = clamp(pan, -1, 1)
      src.connect(level).connect(spatial).connect(output)
      src.onended = () => {
        voices.delete(src)
        src.disconnect()
        level.disconnect()
        spatial.disconnect()
      }
      voices.add(src)
      src.start()
      return true
    },
    destroy
  }
}
