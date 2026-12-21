import { useEffect, useRef } from 'react'
import { stepBeats, useClock } from './motion'
import { useStore } from './store'
import { inView, useVisible } from './visible'
import type { TextLayer } from './types'

// A "light" layer: a radial burst drawn by a fragment shader. Kept so documents that already hold one still
// draw; new work of this kind goes in a code layer (see code.tsx), where the shader is editable.
// Rays shoot out from a core, with finer dashes
// streaming between them, a soft glow and colour fringing. Every control is a plain layer property, so each
// can be keyframed like blur or opacity; the dashes flow with the motion clock.

/** The controls and their starting values. Also what older layers fall back to. */
export const LIGHT_DEFAULTS = {
  rays: 28, rayWidth: 1, burst: 1.1, dashes: 0.8, core: 0.08, glow: 0.6, aberration: 0.3, spin: 0, twist: 0, flow: 1,
}
export type LightKey = keyof typeof LIGHT_DEFAULTS

const VERT = `attribute vec2 p; varying vec2 vUv; void main(){ vUv = p*0.5+0.5; gl_Position = vec4(p,0.,1.); }`

const FRAG = `precision highp float;
varying vec2 vUv;
uniform vec2 uRes;
uniform vec3 uColor;
uniform float uTime, uRays, uWidth, uBurst, uDashes, uCore, uGlow, uAb, uSpin, uTwist, uSeed;
const float TAU = 6.2831853;

float hash(float n){ return fract(sin(n*127.1 + uSeed*31.7)*43758.5453); }

// Brightness at a point; p runs -1..1 across the shorter side, centre at 0.
float field(vec2 p){
  float r = length(p);
  float a = atan(p.y, p.x)/TAU + 0.5 + uSpin + uTwist*r;
  float inner = uCore*0.6 + 0.02;
  float I = 0.0;

  // Rays: the circle is cut into angular cells, and a cell may hold one straight line of its own
  // thickness and reach. Distance is measured along the arc so lines keep their width all the way out.
  float n = max(1.0, floor(uRays));
  float ca = a*n;
  float id = mod(floor(ca), n);
  float d = abs(fract(ca) - 0.5)/n*TAU*r;
  float rnd = hash(id), rnd2 = hash(id + 57.0);
  float lw = uWidth*0.012*(0.35 + rnd*1.3) + 0.0008;
  float reach = uBurst*(0.4 + 0.9*rnd2);
  float span = smoothstep(inner, inner + 0.04, r)*(1.0 - smoothstep(reach*0.8, reach, r));
  float lit = step(0.3, hash(id + 9.0));
  I += smoothstep(lw, lw*0.4, d)*span*lit;
  I += uGlow*0.3*smoothstep(lw*7.0 + 0.03, 0.0, d)*span*lit;

  // Dashes: finer cells holding short strokes that travel outward over time.
  float m = n*4.0;
  float cb = a*m;
  float jd = mod(floor(cb), m);
  float dd = abs(fract(cb) - 0.5)/m*TAU*r;
  float q = hash(jd + 11.0), q2 = hash(jd + 3.0);
  float dw = uWidth*0.004*(0.5 + q) + 0.0006;
  float ph = fract(r*(2.0 + q*7.0) - uTime*(0.3 + q*0.7) + q*7.0);
  float seg = smoothstep(0.0, 0.03, ph)*(1.0 - smoothstep(0.08 + 0.25*q2, 0.12 + 0.25*q2, ph));
  float ext = smoothstep(inner, inner + 0.05, r)*(1.0 - smoothstep(uBurst*0.9, uBurst*1.25, r));
  I += uDashes*smoothstep(dw, dw*0.3, dd)*seg*ext*step(0.25, q2);

  // Core: a solid disc with a halo.
  float cr = uCore*0.5;
  I += step(0.0005, uCore)*(smoothstep(cr, cr - 0.012, r) + uGlow*0.6*exp(-r*r/(cr*cr*3.0 + 0.0005)));
  return I;
}

void main(){
  vec2 p = (vUv - 0.5)*2.0*uRes/min(uRes.x, uRes.y);
  float ab = uAb*0.035;
  // The three colour channels are sampled at slightly different scales, which fringes the bright edges.
  vec3 c = vec3(field(p*(1.0 + ab)), field(p), field(p*(1.0 - ab)))*uColor;
  c = clamp(c, 0.0, 1.0);
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
}`

export function hexRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '')
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  const n = parseInt(h.slice(0, 6), 16)
  return Number.isNaN(n) ? [1, 1, 1] : [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/**
 * Compiles a fragment shader onto a full-canvas quad. Reuses the program already on this canvas's context when
 * called again, so code can be recompiled as it is edited. Throws with the compiler's message on bad GLSL.
 */
export function glProgram(canvas: HTMLCanvasElement, frag: string) {
  // preserveDrawingBuffer keeps the picture readable for PNG export.
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: true })
  if (!gl) return null
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error((gl.getShaderInfoLog(s) || 'shader failed').trim())
    return s
  }
  const prog = gl.createProgram()!
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT))
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag))
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link failed')
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'p')
  gl.enableVertexAttribArray(loc)
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  const u = (name: string) => gl.getUniformLocation(prog, name)
  return { gl, u }
}

export function LightView({ layer }: { layer: TextLayer }) {
  const light = layer.light!
  const ref = useRef<HTMLCanvasElement>(null)
  const ctx = useRef<ReturnType<typeof glProgram>>(null)
  const latest = useRef(layer)
  latest.current = layer
  const zoom = useStore((s) => s.view.zoom)
  const scale = layer.size / 100
  const w = light.w * scale
  const h = light.h * scale
  // Drawn at screen resolution, within reason: sharp when zoomed in, cheap when small.
  const res = Math.min(2, Math.max(0.25, zoom * Math.min(2, window.devicePixelRatio || 1)))
  const pw = Math.max(16, Math.min(2048, Math.round(w * res)))
  const ph = Math.max(16, Math.min(2048, Math.round(h * res)))

  const draw = () => {
    const c = ctx.current
    const cv = ref.current
    if (!c || !cv) return
    const l = latest.current
    if (useClock.getState().playing && !inView(useVisible.getState(), l.frameId)) return
    const v = (k: LightKey) => (l[k] ?? LIGHT_DEFAULTS[k]) as number
    const { gl, u } = c
    gl.viewport(0, 0, cv.width, cv.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform2f(u('uRes'), cv.width, cv.height)
    gl.uniform3f(u('uColor'), ...hexRgb(l.color))
    // the dashes follow the beat, so they speed up and slow down with the tempo
    gl.uniform1f(u('uTime'), stepBeats(useClock.getState().beats, l.fps, useStore.getState().bpm) * 0.5 * v('flow'))
    gl.uniform1f(u('uRays'), v('rays'))
    gl.uniform1f(u('uWidth'), v('rayWidth'))
    gl.uniform1f(u('uBurst'), v('burst'))
    gl.uniform1f(u('uDashes'), v('dashes'))
    gl.uniform1f(u('uCore'), v('core'))
    gl.uniform1f(u('uGlow'), v('glow'))
    gl.uniform1f(u('uAb'), v('aberration'))
    gl.uniform1f(u('uSpin'), v('spin'))
    gl.uniform1f(u('uTwist'), v('twist'))
    gl.uniform1f(u('uSeed'), l.light!.seed)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  useEffect(() => {
    try {
      ctx.current = ref.current ? glProgram(ref.current, FRAG) : null
    } catch (e) {
      console.error('Light layer shader failed', e)
      ctx.current = null
    }
    draw()
    const unsub = useClock.subscribe(draw)
    // The context is left for the browser to free with the canvas: losing it by hand breaks React's
    // development double-mount, which sets up the same canvas twice.
    return unsub
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Redraw whenever a control, the colour or the size changes.
  useEffect(draw)

  return <canvas ref={ref} width={pw} height={ph} style={{ display: 'block', width: w, height: h }} />
}
