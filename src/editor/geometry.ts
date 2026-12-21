import type { Frame } from './types'

export interface Box {
  l: number
  t: number
  r: number
  b: number
}

export function gridLines(f: Frame) {
  const g = f.grid
  const v: number[] = []
  const h: number[] = []
  const cols: [number, number][] = []
  const rows: [number, number][] = []
  if (g.cols > 0) {
    const cw = (f.w - g.margin * 2 - g.gutter * (g.cols - 1)) / g.cols
    for (let i = 0; i < g.cols; i++) {
      const l = g.margin + i * (cw + g.gutter)
      cols.push([l, l + cw])
      v.push(l, l + cw)
    }
  }
  if (g.rows > 0) {
    const rh = (f.h - g.margin * 2 - g.gutter * (g.rows - 1)) / g.rows
    for (let i = 0; i < g.rows; i++) {
      const t = g.margin + i * (rh + g.gutter)
      rows.push([t, t + rh])
      h.push(t, t + rh)
    }
  }
  if (g.margin > 0) {
    v.push(g.margin, f.w - g.margin)
    h.push(g.margin, f.h - g.margin)
  }
  if (g.pad) {
    const px = (f.w * g.pad) / 100
    const py = (f.h * g.pad) / 100
    v.push(px, f.w - px)
    h.push(py, f.h - py)
  }
  return { v, h, cols, rows }
}

/** Visual bounding box of a layer element in its frame's coordinate space. */
export function layerBox(id: string, zoom: number): Box | null {
  const el = document.querySelector<HTMLElement>(`[data-layer-id="${id}"]`)
  const fe = el?.closest<HTMLElement>('[data-frame-id]')
  if (!el || !fe) return null
  const r = el.getBoundingClientRect()
  const fr = fe.getBoundingClientRect()
  return { l: (r.left - fr.left) / zoom, t: (r.top - fr.top) / zoom, r: (r.right - fr.left) / zoom, b: (r.bottom - fr.top) / zoom }
}

/** Finds the smallest shift that lines one of `points` up with one of `lines`. */
export function snapAxis(points: number[], lines: number[], threshold: number) {
  let best = 0
  let dist = threshold
  for (const p of points)
    for (const l of lines) {
      const d = Math.abs(l - p)
      if (d < dist) {
        dist = d
        best = l - p
      }
    }
  return best
}

export const matches = (points: number[], lines: number[]) => [
  ...new Set(lines.filter((l) => points.some((p) => Math.abs(p - l) < 0.5))),
]

export function dragPointer(
  e: { clientX: number; clientY: number },
  onMove: (dx: number, dy: number, ev: PointerEvent) => void,
  onEnd?: (moved: boolean) => void,
) {
  const sx = e.clientX
  const sy = e.clientY
  let moved = false
  const move = (ev: PointerEvent) => {
    const dx = ev.clientX - sx
    const dy = ev.clientY - sy
    if (!moved && Math.hypot(dx, dy) < 3) return
    moved = true
    onMove(dx, dy, ev)
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    onEnd?.(moved)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

/**
 * Stand-in frame for layers that sit on the open canvas, outside every frame. Their x/y are canvas coordinates,
 * which is what a frame at the origin with no size gives.
 */
export const LOOSE = { id: '', name: 'Outside frames', x: 0, y: 0, w: 0, h: 0, grid: { snap: false, visible: false } } as unknown as Frame
/** The frame a layer belongs to, or LOOSE when it belongs to none. */
export const frameOf = (frames: Frame[], id: string) => frames.find((f) => f.id === id) ?? LOOSE
