import { ShaderMaterial } from 'three'
import { clamp } from './motion.mjs'

// A transition on a UV-mapped plane. Use two textures with matching aspect ratios.
// At both endpoints the vertex deformation and UV displacement are exactly zero.
const effects = {
  dissolve: 'k = smoothstep(0.0, 0.18, p * 1.18 - noise(q * 36.0));',
  curtain: 'k = smoothstep(0.0, 0.12, p * 1.12 - abs(q.x) * 2.0);',
  iris: 'k = smoothstep(0.0, 0.16, p * 1.16 - length(q) * 1.414214);',
  ink: 'k = smoothstep(0.0, 0.22, p * 1.22 - st.y * .72 - noise(st * 8.0) * .28);',
  liquid: 'off = .08 * vec2(sin(st.y * 11.0 + p * 7.0), cos(st.x * 8.0 - p * 4.0));',
  ripple: 'off = q * sin(length(q) * 48.0 - p * 14.0) * .13;',
  prism: 'chroma = .026 * q; off = q * .08;',
  lens: 'off = q * (.28 - dot(q, q)) * .88;',
  mirage: 'off.x = (noise(vec2(q.x * 7.0, q.y * 21.0 + p * 6.0)) - .5) * .1;',
  vortex: 'float angle = (1.0 - smoothstep(.1,.7,length(q))) * 2.7; off = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * q - q;'
}
export const transitions = Object.freeze(Object.keys(effects))
export function transition(from, to, { effect = 'iris', amount = 1, fold = 0 } = {}) {
  if (!transitions.includes(effect)) throw new RangeError('Unknown transition: ' + effect)
  const uniforms = {
    imageA: { value: from }, imageB: { value: to },
    progress: { value: 0 }, gain: { value: amount }, fold: { value: fold }
  }
  const material = new ShaderMaterial({
    uniforms,
    toneMapped: false,
    vertexShader: `
      varying vec2 st;
      uniform float progress, fold;
      void main() {
        st = uv;
        vec3 pos = position;
        pos.z += fold * 4.0 * progress * (1.0-progress) * sin(uv.x * 6.2831853 - progress * 3.1415926);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos,1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D imageA, imageB;
      uniform float progress, gain;
      varying vec2 st;
      float hash21(vec2 a) {
        vec3 b = fract(a.xyx * .1073);
        b += dot(b, b.yzx + 31.7);
        return fract((b.x + b.y) * b.z);
      }
      float noise(vec2 a) {
        vec2 i = floor(a), f = fract(a);
        f = f*f*(3.0-2.0*f);
        return mix(mix(hash21(i), hash21(i+vec2(1.,0.)), f.x),
                   mix(hash21(i+vec2(0.,1.)), hash21(i+1.), f.x), f.y);
      }
      vec4 lookup(sampler2D image, vec2 u, vec2 chroma) {
        vec4 col = texture2D(image,u);
        #ifdef SPLIT_RGB
          col.r = texture2D(image,u+chroma).r;
          col.b = texture2D(image,u-chroma).b;
        #endif
        return col;
      }
      void main() {
        float p = progress;
        float k = p;
        vec2 q = st - .5, off = vec2(0.), chroma = vec2(0.);
        ${effects[effect]}
        float lift = 4.0 * p * (1.0-p) * gain;
        if (p <= 0.0 || p >= 1.0) k = p;
        gl_FragColor = mix(lookup(imageA,st + off*lift,chroma*lift),
                           lookup(imageB,st - off*lift,-chroma*lift),k);
        #include <colorspace_fragment>
      }
    `,
    defines: effect === 'prism' ? { SPLIT_RGB: 1 } : {}
  })
  return {
    material,
    seek(value, reduced = false) {
      uniforms.progress.value = reduced ? Number(value >= 0.5) : clamp(value)
    },
    destroy() { material.dispose() }
  }
}
