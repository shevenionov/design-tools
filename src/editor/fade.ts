import type { TextLayer } from './types'

const ANCHOR = { left: 0, center: 0.5, right: 1 }

/**
 * Geometry of a layer's progressive blur, matching the CSS gradient that drives it.
 * Local space is the layer's own untransformed box with the origin at its top-left; the gradient box
 * is that box grown by the blur spill on every side, and the gradient line runs through its center.
 */
export function fadeGeometry(layer: TextLayer, el: HTMLElement, zoom: number) {
  const w = el.offsetWidth
  const h = el.offsetHeight
  const frame = el.closest<HTMLElement>('[data-frame-id]')!.getBoundingClientRect()
  const m = new DOMMatrix(getComputedStyle(el).transform)
  const ox = (layer.block ? 0 : ANCHOR[layer.align]) * w
  const oy = h / 2
  const toScreen = (x: number, y: number) => {
    const p = m.transformPoint(new DOMPoint(x - ox, y - oy))
    return { x: frame.left + (layer.x + ox + p.x) * zoom, y: frame.top + (layer.y + oy + p.y) * zoom }
  }
  const inv = m.inverse()
  const toLocal = (sx: number, sy: number) => {
    const p = inv.transformPoint(new DOMPoint((sx - frame.left) / zoom - layer.x - ox, (sy - frame.top) / zoom - layer.y - oy))
    return { x: p.x + ox, y: p.y + oy }
  }
  const pad = layer.fade * 3
  const W = w + pad * 2
  const H = h + pad * 2
  const length = (deg: number) => {
    const t = (deg * Math.PI) / 180
    return { dx: Math.sin(t), dy: -Math.cos(t), L: Math.abs(W * Math.sin(t)) + Math.abs(H * Math.cos(t)) }
  }
  /** Local position of a gradient stop given in percent. */
  const stop = (pct: number) => {
    const { dx, dy, L } = length(layer.fadeAngle)
    const d = (pct / 100 - 0.5) * L
    return { x: w / 2 + dx * d, y: h / 2 + dy * d }
  }
  /** Angle and stops for a gradient running from local point a (sharp) to b (blurred). */
  const fromPoints = (a: { x: number; y: number }, b: { x: number; y: number }, snap = false) => {
    let deg = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI
    if (snap) deg = Math.round(deg / 15) * 15
    deg = (deg + 360) % 360
    const { dx, dy, L } = length(deg)
    const pct = (p: { x: number; y: number }) =>
      Math.round(Math.min(150, Math.max(-50, (((p.x - w / 2) * dx + (p.y - h / 2) * dy) / L + 0.5) * 100)))
    return { fadeAngle: Math.round(deg), fadeStart: pct(a), fadeEnd: pct(b) }
  }
  return { toScreen, toLocal, stop, fromPoints }
}

export const FX_KEYS = [
  'blur', 'blurX', 'blurY', 'fade', 'fadeAngle', 'fadeStart', 'fadeEnd', 'grain', 'grainSize', 'grainType',
  'chroma', 'halation', 'halationSize', 'fps',
] as const

let clipboard: Partial<TextLayer> | null = null
export const hasEffects = () => !!clipboard
export function copyEffects(layer: TextLayer) {
  clipboard = Object.fromEntries(FX_KEYS.map((k) => [k, layer[k]])) as Partial<TextLayer>
}
export const pastedEffects = () => clipboard

/** Applies the copied effects to the given layers as one undo step. Returns false if nothing was copied. */
export function pasteEffects(ids: string[], update: (ids: string[], patch: Partial<TextLayer>, key: string) => void) {
  if (!clipboard || !ids.length) return false
  update(ids, clipboard, 'paste-fx' + Math.random())
  return true
}
