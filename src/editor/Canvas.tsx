import { useEffect, useLayoutEffect, useMemo, useReducer, useRef } from 'react'
import { fadeGeometry } from './fade'
import { FrameView } from './FrameView'
import { dragPointer, layerBox } from './geometry'
import { startMarquee } from './marquee'
import { evaluate, hasMotion, stepBeats, useClock } from './motion'
import { TextLayerView } from './TextLayerView'
import { uid, useStore } from './store'

export const viewportEl = () => document.getElementById('viewport') as HTMLDivElement

export function zoomTo(zoom: number, cx?: number, cy?: number) {
  const s = useStore.getState()
  const r = viewportEl().getBoundingClientRect()
  const px = cx ?? r.width / 2
  const py = cy ?? r.height / 2
  const z = Math.min(8, Math.max(0.05, zoom))
  const k = z / s.view.zoom
  s.setView({ zoom: z, x: px - (px - s.view.x) * k, y: py - (py - s.view.y) * k })
}

export function zoomToFit() {
  const s = useStore.getState()
  if (!s.frames.length) return
  const r = viewportEl().getBoundingClientRect()
  const sel = s.frames.filter((f) => s.frameSelection.includes(f.id))
  const fr = sel.length ? sel : s.frames
  const l = Math.min(...fr.map((f) => f.x))
  const t = Math.min(...fr.map((f) => f.y))
  const w = Math.max(...fr.map((f) => f.x + f.w)) - l
  const h = Math.max(...fr.map((f) => f.y + f.h)) - t
  const zoom = Math.min((r.width - 120) / w, (r.height - 120) / h, 2)
  s.setView({ zoom, x: (r.width - w * zoom) / 2 - l * zoom, y: (r.height - h * zoom) / 2 - t * zoom })
}

/** Selection box, resize handles and snap guides, drawn in screen space so they stay crisp at any zoom. */
function Overlay() {
  const selection = useStore((s) => s.selection)
  const editing = useStore((s) => s.editing)
  const guides = useStore((s) => s.guides)
  const view = useStore((s) => s.view)
  const raw = useStore((s) => s.layers)
  // Handles follow layers as the motion clock moves them.
  const beats = useClock((s) => (raw.some((l) => selection.includes(l.id) && hasMotion(l)) ? s.beats : 0))
  const bpm = useStore((s) => s.bpm)
  const layers = raw.map((l) => evaluate(l, stepBeats(beats, l.fps, bpm)))
  const frames = useStore((s) => s.frames)
  const [, bump] = useReducer((n: number) => n + 1, 0)
  const boxes = useRef<{ id: string; l: number; t: number; w: number; h: number }[]>([])

  const measure = () => {
    const vr = viewportEl()?.getBoundingClientRect()
    if (!vr) return []
    return selection.flatMap((id) => {
      const el = document.querySelector(`[data-layer-id="${id}"]`)
      if (!el) return []
      const r = el.getBoundingClientRect()
      return [{ id, l: r.left - vr.left, t: r.top - vr.top, w: r.width, h: r.height }]
    })
  }
  useLayoutEffect(() => {
    const next = measure()
    if (JSON.stringify(next) !== JSON.stringify(boxes.current)) {
      boxes.current = next
      bump()
    }
  })
  // Web fonts and panel resizes change text metrics without a store update.
  useEffect(() => {
    const ro = new ResizeObserver(() => bump())
    for (const id of selection) {
      const el = document.querySelector(`[data-layer-id="${id}"]`)
      if (el) ro.observe(el)
    }
    ro.observe(viewportEl())
    document.fonts.addEventListener('loadingdone', bump)
    return () => {
      ro.disconnect()
      document.fonts.removeEventListener('loadingdone', bump)
    }
  }, [selection])

  const onHandle = (e: React.PointerEvent, id: string, hx: number, hy: number) => {
    e.stopPropagation()
    const s = useStore.getState()
    const layer = s.layers.find((l) => l.id === id)!
    const b = layerBox(id, s.view.zoom)
    if (!b) return
    // The corner opposite the dragged handle stays put; everything scales around it.
    const fx = hx ? b.l : b.r
    const fy = hy ? b.t : b.b
    const sx = hx ? b.r : b.l
    const sy = hy ? b.b : b.t
    const d0 = Math.hypot(sx - fx, sy - fy) || 1
    const key = 'resize' + uid()
    if (layer.block) {
      // A fill block resizes as a box and refills itself; its type size stays put.
      const block = layer.block
      dragPointer(e, (dx, dy) => {
        const z = useStore.getState().view.zoom
        const px = sx + dx / z
        const py = sy + dy / z
        useStore.getState().updateLayers(
          [id],
          {
            x: Math.round(Math.min(fx, px)), y: Math.round(Math.min(fy, py)),
            block: { ...block, w: Math.max(40, Math.round(Math.abs(px - fx))), h: Math.max(20, Math.round(Math.abs(py - fy))) },
          },
          key,
        )
      })
      return
    }
    dragPointer(e, (dx, dy) => {
      const z = useStore.getState().view.zoom
      const k = Math.max(0.02, Math.hypot(sx + dx / z - fx, sy + dy / z - fy) / d0)
      useStore.getState().updateLayers(
        [id],
        { size: Math.max(4, Math.round(layer.size * k)), x: Math.round(fx + (layer.x - fx) * k), y: Math.round(fy + (layer.y - fy) * k) },
        key,
      )
    })
  }

  // Progressive blur direction: a line from the sharp end (ring) to the blurred end (dot).
  const fadeLayer = !editing && selection.length === 1 ? layers.find((l) => l.id === selection[0] && l.fade > 0 && l.visible) : undefined
  const fadeEl = fadeLayer && document.querySelector<HTMLElement>(`[data-layer-id="${fadeLayer.id}"]`)
  const vp = viewportEl()?.getBoundingClientRect()
  const fadeUi = (() => {
    if (!fadeLayer || !fadeEl || !vp) return null
    const geo = fadeGeometry(fadeLayer, fadeEl, view.zoom)
    const a = geo.stop(fadeLayer.fadeStart)
    const b = geo.stop(fadeLayer.fadeEnd)
    const sa = geo.toScreen(a.x, a.y)
    const sb = geo.toScreen(b.x, b.y)
    return { a: { x: sa.x - vp.left, y: sa.y - vp.top }, b: { x: sb.x - vp.left, y: sb.y - vp.top } }
  })()
  const onFadeHandle = (e: React.PointerEvent, end: 'a' | 'b') => {
    e.stopPropagation()
    if (!fadeLayer || !fadeEl) return
    const start = fadeGeometry(fadeLayer, fadeEl, view.zoom)
    const fixed = start.stop(end === 'a' ? fadeLayer.fadeEnd : fadeLayer.fadeStart)
    const key = 'fade-handle' + uid()
    dragPointer(e, (_dx, _dy, ev) => {
      const p = start.toLocal(ev.clientX, ev.clientY)
      const next = end === 'a' ? start.fromPoints(p, fixed, ev.shiftKey) : start.fromPoints(fixed, p, ev.shiftKey)
      useStore.getState().updateLayers([fadeLayer.id], next, key)
    })
  }

  const gf = guides && frames.find((f) => f.id === guides.frameId)
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {gf &&
        guides.v.map((x) => (
          <div key={`v${x}`} className="absolute w-px bg-pink-500" style={{ left: view.x + (gf.x + x) * view.zoom, top: view.y + gf.y * view.zoom, height: gf.h * view.zoom }} />
        ))}
      {gf &&
        guides.h.map((y) => (
          <div key={`h${y}`} className="absolute h-px bg-pink-500" style={{ top: view.y + (gf.y + y) * view.zoom, left: view.x + gf.x * view.zoom, width: gf.w * view.zoom }} />
        ))}
      {guides?.lines?.map(([x1, y1, x2, y2], i) => (
        <div
          key={`l${i}`} className="absolute bg-pink-500"
          style={{
            left: view.x + x1 * view.zoom, top: view.y + y1 * view.zoom,
            width: Math.max(1, (x2 - x1) * view.zoom), height: Math.max(1, (y2 - y1) * view.zoom),
          }}
        />
      ))}
      {boxes.current.map((b) => (
        <div key={b.id} className="absolute border border-sky-400" style={{ left: b.l, top: b.t, width: b.w, height: b.h }}>
          {!editing && selection.length === 1 &&
            [[0, 0], [1, 0], [0, 1], [1, 1]].map(([hx, hy]) => (
              <div
                key={`${hx}${hy}`}
                onPointerDown={(e) => onHandle(e, b.id, hx, hy)}
                className="pointer-events-auto absolute size-2 border border-sky-400 bg-white"
                style={{
                  left: hx ? '100%' : 0, top: hy ? '100%' : 0, transform: 'translate(-50%,-50%)',
                  cursor: hx === hy ? 'nwse-resize' : 'nesw-resize',
                }}
              />
            ))}
        </div>
      ))}
      {fadeUi && (
        <>
          <svg className="absolute inset-0 size-full overflow-visible">
            <line x1={fadeUi.a.x} y1={fadeUi.a.y} x2={fadeUi.b.x} y2={fadeUi.b.y} stroke="#000" strokeOpacity="0.5" strokeWidth="3" />
            <line x1={fadeUi.a.x} y1={fadeUi.a.y} x2={fadeUi.b.x} y2={fadeUi.b.y} stroke="#fff" strokeWidth="1" />
          </svg>
          <div
            title="Sharp until here"
            onPointerDown={(e) => onFadeHandle(e, 'a')}
            className="pointer-events-auto absolute size-3 -translate-x-1/2 -translate-y-1/2 cursor-move rounded-full border-2 border-white bg-black/60 shadow"
            style={{ left: fadeUi.a.x, top: fadeUi.a.y }}
          />
          <div
            title="Fully blurred from here"
            onPointerDown={(e) => onFadeHandle(e, 'b')}
            className="pointer-events-auto absolute size-3 -translate-x-1/2 -translate-y-1/2 cursor-move rounded-full border-2 border-black/60 bg-white shadow"
            style={{ left: fadeUi.b.x, top: fadeUi.b.y }}
          />
        </>
      )}
    </div>
  )
}

export function Canvas() {
  const view = useStore((s) => s.view)
  const frames = useStore((s) => s.frames)
  const layers = useStore((s) => s.layers)
  const tool = useStore((s) => s.tool)
  const ref = useRef<HTMLDivElement>(null)
  const space = useRef(false)
  const draft = useRef<HTMLDivElement>(null)

  const byFrame = useMemo(() => {
    const m = new Map<string, typeof layers>()
    // Layers whose frame doesn't exist sit on the open canvas and are grouped under ''.
    const real = new Set(frames.map((f) => f.id))
    for (const l of layers) {
      const id = real.has(l.frameId) ? l.frameId : ''
      m.set(id, [...(m.get(id) ?? []), l])
    }
    return m
  }, [layers, frames])

  useEffect(() => {
    const el = ref.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const s = useStore.getState()
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect()
        // A mouse wheel reports ~100 per notch and a trackpad pinch only a few units; capping the step keeps
        // a notch to about 20% while leaving pinch untouched.
        const d = Math.max(-20, Math.min(20, e.deltaMode ? e.deltaY * 16 : e.deltaY))
        zoomTo(s.view.zoom * Math.exp(-d * 0.01), e.clientX - r.left, e.clientY - r.top)
      } else if (e.shiftKey && !e.deltaX) s.setView({ x: s.view.x - e.deltaY })
      else s.setView({ x: s.view.x - e.deltaX, y: s.view.y - e.deltaY })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || (e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return
      space.current = e.type === 'keydown'
      el.style.cursor = space.current ? 'grab' : ''
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)
    if (!localStorage.getItem('title-designer:fitted')) {
      localStorage.setItem('title-designer:fitted', '1')
      zoomToFit()
    }
    return () => {
      el.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
    }
  }, [])

  const onDownCapture = (e: React.PointerEvent) => {
    const s = useStore.getState()
    const pan = e.button === 1 || (e.button === 0 && (s.tool === 'hand' || space.current))
    if (pan) {
      e.stopPropagation()
      e.preventDefault()
      const { x, y } = s.view
      dragPointer(e, (dx, dy) => useStore.getState().setView({ x: x + dx, y: y + dy }))
      return
    }
    if (e.button === 0 && s.tool === 'frame') {
      e.stopPropagation()
      const r = ref.current!.getBoundingClientRect()
      const z = s.view.zoom
      const wx = (e.clientX - r.left - s.view.x) / z
      const wy = (e.clientY - r.top - s.view.y) / z
      let box = { x: wx, y: wy, w: 0, h: 0 }
      dragPointer(
        e,
        (dx, dy) => {
          box = { x: Math.min(wx, wx + dx / z), y: Math.min(wy, wy + dy / z), w: Math.abs(dx / z), h: Math.abs(dy / z) }
          const d = draft.current!
          d.style.display = 'block'
          d.style.left = `${box.x}px`
          d.style.top = `${box.y}px`
          d.style.width = `${box.w}px`
          d.style.height = `${box.h}px`
        },
        (moved) => {
          draft.current!.style.display = 'none'
          const st = useStore.getState()
          if (moved && box.w > 20 && box.h > 20)
            st.addFrame({ x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) })
          else st.addFrame({ x: Math.round(wx), y: Math.round(wy) })
          st.setTool('select')
        },
      )
    }
  }

  return (
    <div
      id="viewport"
      ref={ref}
      onPointerDownCapture={onDownCapture}
      onPointerDown={(e) => {
        const s = useStore.getState()
        if (e.button === 0 && s.tool === 'select' && !s.editing) startMarquee(e, () => useStore.getState().select([]), true)
      }}
      className="relative h-full flex-1 overflow-hidden bg-neutral-900"
      style={{
        cursor: tool === 'hand' ? 'grab' : tool === 'text' ? 'text' : tool === 'frame' || tool === 'block' ? 'crosshair' : undefined,
        backgroundImage: 'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
        backgroundSize: `${24 * view.zoom * (view.zoom < 0.5 ? 4 : 1)}px ${24 * view.zoom * (view.zoom < 0.5 ? 4 : 1)}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
    >
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, ['--zoom' as string]: view.zoom }}
      >
        {frames.map((f) => (
          <FrameView key={f.id} frame={f} layers={byFrame.get(f.id) ?? EMPTY} />
        ))}
        {/* layers outside every frame: positioned in canvas coordinates, drawn above the frames */}
        <div data-frame-id="" className="absolute top-0 left-0 size-0">
          {(byFrame.get('') ?? EMPTY).map((l) => (
            <TextLayerView key={l.id} layer={l} />
          ))}
        </div>
        <div ref={draft} className="absolute hidden bg-sky-400/10" style={{ outline: 'calc(1px / var(--zoom)) solid #38bdf8' }} />
      </div>
      <Overlay />
      <div id="marquee" className="pointer-events-none absolute hidden border border-sky-400 bg-sky-400/10" />
    </div>
  )
}

const EMPTY: never[] = []
