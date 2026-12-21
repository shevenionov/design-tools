import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { glProgram, hexRgb } from './light'
import { BEATS_PER_BAR, stepBeats, stepSecs, useClock } from './motion'
import { useStore } from './store'
import { inView, useVisible } from './visible'
import type { TextLayer } from './types'

// A "code" layer: a canvas that runs code written in the panel. Two kinds:
//   shader - a GLSL fragment shader, for light, noise, fields and anything per-pixel
//   canvas - JavaScript drawing with the 2D canvas API, for shapes, particles and type
// Both get the motion clock (seconds, beats, position in the bar), the layer's colour and eight free
// parameters, p1..p8, which are ordinary layer properties and so can be keyframed.

/** What a shader gets before the user's code. */
const SHADER_HEAD = `precision highp float;
varying vec2 vUv;          // 0..1 across the layer, origin bottom-left
uniform vec2 uRes;         // size in pixels
uniform float uTime;       // seconds on the clock
uniform float uBeats;      // beats on the clock
uniform float uBar;        // 0..1 position inside the current bar
uniform vec3 uColor;       // the layer's colour
uniform float p1, p2, p3, p4, p5, p6, p7, p8;
`

export const STARTERS = {
  shader: `// Rings pulsing with the bar.
// p1 = count, p2 = sharpness, p3 = speed (middle = still), p4 = size, p5 = warp, p6 = colour fringe.
float rings(vec2 p) {
  float r = length(p);
  r += p5 * 0.25 * sin(atan(p.y, p.x) * 6.0 + uBar * 6.2831853);
  float v = 0.5 + 0.5 * cos(r * (4.0 + p1 * 40.0) - uBar * 6.2831853 * floor((p3 - 0.5) * 8.0 + 0.5));
  float size = p4 * 2.0;
  return pow(v, 1.0 + p2 * 30.0) * smoothstep(size, size * 0.6, r);
}
void main() {
  vec2 p = (vUv - 0.5) * 2.0 * uRes / min(uRes.x, uRes.y);
  float ab = p6 * 0.08;
  vec3 c = vec3(rings(p * (1.0 + ab)), rings(p), rings(p * (1.0 - ab))) * uColor;
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
}`,
  canvas: `// ctx: 2D canvas context · w, h: size · t: seconds · beats, bar (0..1)
// p: [p1 … p8], each 0..1 · color: the layer's colour
// p1 = count, p2 = width, p3 = inner radius, p4 = length, p5 = turn (middle = still), p6 = pulse
const n = 6 + Math.round(p[0] * 40)
const size = Math.min(w, h)
const turns = Math.round((p[4] - 0.5) * 8)
const pulse = 1 - p[5] * 0.6 * (0.5 + 0.5 * Math.cos(bar * Math.PI * 2))
ctx.strokeStyle = color
ctx.lineWidth = 1 + p[1] * 12
ctx.translate(w / 2, h / 2)
for (let i = 0; i < n; i++) {
  const a = (i / n) * Math.PI * 2 + bar * Math.PI * 2 * turns / n
  const r0 = size * p[2] * 0.2
  const r1 = r0 + size * p[3] * 0.72 * pulse
  ctx.beginPath()
  ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0)
  ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1)
  ctx.stroke()
}`,
}

/** The latest error per layer, so the panel can show it next to the code. */
export const useCodeErrors = create<Record<string, string>>(() => ({}))
const report = (id: string, msg: string | null) =>
  useCodeErrors.setState((s) => {
    if ((s[id] ?? null) === msg) return s
    const next = { ...s }
    if (msg) next[id] = msg
    else delete next[id]
    return next
  })

type Draw2d = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number, beats: number, bar: number, p: number[], color: string) => void

/** `preview` draws at screen resolution whatever the canvas zoom is, for thumbnails outside the canvas. */
export function CodeView({ layer, preview }: { layer: TextLayer; preview?: boolean }) {
  const code = layer.code!
  const ref = useRef<HTMLCanvasElement>(null)
  const latest = useRef(layer)
  latest.current = layer
  const prog = useRef<{ gl?: ReturnType<typeof glProgram>; fn?: Draw2d } | null>(null)
  const zoom = useStore((s) => s.view.zoom)
  const [, bump] = useState(0)
  useVisible((v) => inView(v, layer.frameId)) // redraw when the frame comes back into view
  const scale = layer.size / 100
  const w = code.w * scale
  const h = code.h * scale
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const res = preview ? dpr : Math.min(2, Math.max(0.25, zoom * dpr))
  const pw = Math.max(16, Math.min(2048, Math.round(w * res)))
  const ph = Math.max(16, Math.min(2048, Math.round(h * res)))

  const draw = () => {
    const cv = ref.current
    const pr = prog.current
    if (!cv || !pr) return
    const l = latest.current
    const clock = useClock.getState()
    // out of view while playing: leave the last frame up and do no work
    if (clock.playing && !preview && !inView(useVisible.getState(), l.frameId)) return
    const beats = stepBeats(clock.beats, l.fps, useStore.getState().bpm)
    const secs = stepSecs(clock.secs, l.fps)
    const bar = ((beats / BEATS_PER_BAR) % 1 + 1) % 1
    const p = [l.p1, l.p2, l.p3, l.p4, l.p5, l.p6, l.p7, l.p8].map((v) => v ?? 0.5)
    try {
      if (pr.gl) {
        const { gl, u } = pr.gl
        gl.viewport(0, 0, cv.width, cv.height)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.uniform2f(u('uRes'), cv.width, cv.height)
        gl.uniform1f(u('uTime'), secs)
        gl.uniform1f(u('uBeats'), beats)
        gl.uniform1f(u('uBar'), bar)
        gl.uniform3f(u('uColor'), ...hexRgb(l.color))
        p.forEach((v, i) => gl.uniform1f(u('p' + (i + 1)), v))
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      } else if (pr.fn) {
        const ctx = cv.getContext('2d')!
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, cv.width, cv.height)
        ctx.save()
        // the script works in layer pixels whatever resolution the canvas is drawn at
        ctx.scale(cv.width / (l.code!.w * (l.size / 100)), cv.height / (l.code!.h * (l.size / 100)))
        pr.fn(ctx, l.code!.w * (l.size / 100), l.code!.h * (l.size / 100), secs, beats, bar, p, l.color)
        ctx.restore()
      }
      report(l.id, null)
    } catch (e) {
      report(l.id, e instanceof Error ? e.message : String(e))
    }
  }

  // Compile whenever the code changes. A canvas can only ever be one kind (WebGL or 2D), so the element is
  // remounted, by key, when the kind switches.
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    try {
      prog.current =
        code.kind === 'shader'
          ? { gl: glProgram(cv, SHADER_HEAD + code.src) }
          : { fn: new Function('ctx', 'w', 'h', 't', 'beats', 'bar', 'p', 'color', code.src) as Draw2d }
      if (code.kind === 'shader' && !prog.current.gl) throw new Error('WebGL is not available')
      report(layer.id, null)
    } catch (e) {
      prog.current = null
      report(layer.id, e instanceof Error ? e.message : String(e))
    }
    draw()
    bump((n) => n + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code.kind, code.src])
  useEffect(() => useClock.subscribe(draw), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(draw)
  useEffect(() => () => report(layer.id, null), [layer.id])

  return <canvas key={code.kind} ref={ref} width={pw} height={ph} style={{ display: 'block', width: w, height: h }} />
}
