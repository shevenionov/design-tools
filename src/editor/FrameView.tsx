import { memo, useState, useRef } from 'react'
import { dragPointer, gridLines } from './geometry'
import { startMarquee } from './marquee'
import { defaultBlock, uid, useStore } from './store'
import { TextLayerView } from './TextLayerView'
import type { Frame, TextLayer } from './types'

const NOISE = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  2.4 0 0 0 -0.7'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`,
)}")`

function GridOverlay({ frame }: { frame: Frame }) {
  const g = frame.grid
  const { cols, rows } = gridLines(frame)
  const fill = `color-mix(in srgb, ${g.color} 14%, transparent)`
  const line = `color-mix(in srgb, ${g.color} 70%, transparent)`
  const px = 'calc(1px / var(--zoom))'
  return (
    <div data-export-hide className="pointer-events-none absolute inset-0">
      {cols.map(([l, r], i) => (
        <div key={`c${i}`} style={{ position: 'absolute', left: l, width: r - l, top: 0, bottom: 0, background: fill }} />
      ))}
      {rows.map(([t, b], i) => (
        <div key={`r${i}`} style={{ position: 'absolute', top: t, height: b - t, left: 0, right: 0, background: fill }} />
      ))}
      {g.margin > 0 && (
        <div style={{ position: 'absolute', inset: g.margin, outline: `${px} solid ${line}` }} />
      )}
      {!!g.pad && (
        <>
          {[g.pad, 100 - g.pad].map((p) => (
            <div key={`pv${p}`} style={{ position: 'absolute', left: `${p}%`, top: 0, bottom: 0, width: px, background: g.color }} />
          ))}
          {[g.pad, 100 - g.pad].map((p) => (
            <div key={`ph${p}`} style={{ position: 'absolute', top: `${p}%`, left: 0, right: 0, height: px, background: g.color }} />
          ))}
        </>
      )}
      {g.center && (
        <>
          <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: px, background: line }} />
          <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: px, background: line }} />
        </>
      )}
    </div>
  )
}

export const FrameView = memo(function FrameView({ frame, layers }: { frame: Frame; layers: TextLayer[] }) {
  const selected = useStore((s) => s.frameSelection.includes(frame.id))
  // Double-clicking the label turns the name into a field.
  const [renaming, setRenaming] = useState(false)
  // Enter commits, and the field's blur as it closes must not commit a second time.
  const open = useRef(false)
  const rename = (value: string) => {
    if (!open.current) return
    open.current = false
    const name = value.trim()
    if (name && name !== frame.name) useStore.getState().updateFrame(frame.id, { name }, 'rename' + uid())
    setRenaming(false)
  }

  const onLabelDown = (e: React.PointerEvent) => {
    const s = useStore.getState()
    if (e.button !== 0 || s.tool === 'hand') return
    e.stopPropagation()
    // Shift adds or removes this frame; a press on one of several selected frames keeps them all, to move together.
    const had = s.frameSelection
    if (e.shiftKey) {
      s.selectFrames(had.includes(frame.id) ? had.filter((id) => id !== frame.id) : [...had, frame.id])
      if (had.includes(frame.id)) return
    } else if (!had.includes(frame.id)) s.selectFrame(frame.id)
    const group = useStore.getState().frameSelection
    const mates = s.frames.filter((f) => f.id !== frame.id && group.includes(f.id))
    const key = 'frame-move' + uid()
    const zoom = s.view.zoom
    const others = s.frames.filter((f) => !group.includes(f.id))
    // Spacings to snap to when placing a frame beside another: the default gap plus any gap already in use.
    // Only real neighbours count: side by side for horizontal gaps, stacked for vertical ones.
    const gapsX = new Set([120])
    const gapsY = new Set([120])
    for (const a of others)
      for (const b of others) {
        if (b.x >= a.x + a.w && b.y < a.y + a.h && a.y < b.y + b.h) gapsX.add(b.x - (a.x + a.w))
        if (b.y >= a.y + a.h && b.x < a.x + a.w && a.x < b.x + b.w) gapsY.add(b.y - (a.y + a.h))
      }
    // Each candidate is [where an edge of the moving frame is, where it would snap to].
    const nearest = (pairs: [number, number][], th: number) => {
      let best = 0
      let dist = th
      for (const [p, l] of pairs)
        if (Math.abs(l - p) < dist) {
          dist = Math.abs(l - p)
          best = l - p
        }
      return best
    }
    // Holding ⌥ when the drag starts duplicates the frame: a copy stays behind, and the moving frame snaps to it too.
    let clone = e.altKey
    dragPointer(
      e,
      (mx, my, ev) => {
        if (clone) {
          clone = false
          useStore.getState().leaveCopy({ frame: frame.id }, key)
          others.push({ ...frame })
        }
        let dx = mx / zoom
        let dy = my / zoom
        if (ev.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0
          else dx = 0
        }
        let x = frame.x + dx
        let y = frame.y + dy
        const st = useStore.getState()
        if (!ev.metaKey && !ev.ctrlKey && others.length) {
          const th = 8 / zoom
          const xs: [number, number][] = []
          const ys: [number, number][] = []
          for (const o of others) {
            // edges and centres line up
            for (const l of [o.x, o.x + o.w / 2, o.x + o.w]) for (const p of [x, x + frame.w / 2, x + frame.w]) xs.push([p, l])
            for (const l of [o.y, o.y + o.h / 2, o.y + o.h]) for (const p of [y, y + frame.h / 2, y + frame.h]) ys.push([p, l])
            // sit beside or below with a known gap
            for (const g of gapsX) xs.push([x, o.x + o.w + g], [x + frame.w, o.x - g])
            for (const g of gapsY) ys.push([y, o.y + o.h + g], [y + frame.h, o.y - g])
          }
          x += nearest(xs, th)
          y += nearest(ys, th)
          // Each guide runs from the frame being matched through to the moving frame.
          const lines: [number, number, number, number][] = []
          const on = (a: number, b: number) => Math.abs(a - b) < 0.5
          for (const px of [x, x + frame.w / 2, x + frame.w]) {
            const m = others.filter((o) => [o.x, o.x + o.w / 2, o.x + o.w].some((l) => on(l, px)))
            if (m.length) lines.push([px, Math.min(y, ...m.map((o) => o.y)), px, Math.max(y + frame.h, ...m.map((o) => o.y + o.h))])
          }
          for (const py of [y, y + frame.h / 2, y + frame.h]) {
            const m = others.filter((o) => [o.y, o.y + o.h / 2, o.y + o.h].some((l) => on(l, py)))
            if (m.length) lines.push([Math.min(x, ...m.map((o) => o.x)), py, Math.max(x + frame.w, ...m.map((o) => o.x + o.w)), py])
          }
          st.setGuides({ frameId: frame.id, v: [], h: [], lines })
        } else st.setGuides(null)
        st.updateFrame(frame.id, { x: Math.round(x), y: Math.round(y) }, key)
        for (const m of mates) st.updateFrame(m.id, { x: Math.round(m.x + x - frame.x), y: Math.round(m.y + y - frame.y) }, key)
      },
      () => useStore.getState().setGuides(null),
    )
  }

  const onDown = (e: React.PointerEvent) => {
    const s = useStore.getState()
    if (e.button !== 0 || s.tool === 'hand' || s.tool === 'frame') return
    if (s.editing) return
    e.stopPropagation()
    if (s.tool === 'block') {
      const r = e.currentTarget.getBoundingClientRect()
      const z = s.view.zoom
      const vr = document.getElementById('viewport')!.getBoundingClientRect()
      const draft = document.getElementById('marquee')!
      const x0 = (e.clientX - r.left) / z
      const y0 = (e.clientY - r.top) / z
      let box = { x: x0, y: y0, w: 0, h: 0 }
      dragPointer(
        e,
        (dx, dy) => {
          box = { x: Math.min(x0, x0 + dx / z), y: Math.min(y0, y0 + dy / z), w: Math.abs(dx / z), h: Math.abs(dy / z) }
          Object.assign(draft.style, {
            display: 'block', left: `${r.left - vr.left + box.x * z}px`, top: `${r.top - vr.top + box.y * z}px`,
            width: `${box.w * z}px`, height: `${box.h * z}px`,
          })
        },
        (moved) => {
          draft.style.display = 'none'
          const st = useStore.getState()
          // A plain click fills the frame inside its grid margins.
          const m = frame.grid.margin
          if (!moved || box.w < 20 || box.h < 10) box = { x: m, y: m, w: frame.w - m * 2, h: frame.h - m * 2 }
          const last = st.layers.findLast((l) => l.frameId === frame.id && !l.block)
          st.addLayer({
            frameId: frame.id, text: '', x: Math.round(box.x), y: Math.round(box.y), align: 'center', uppercase: true,
            size: 22, lineHeight: 1.5, tracking: 0.04, weight: 700,
            ...(last && { family: last.family, source: last.source, weight: last.weight, italic: last.italic, color: last.color }),
            block: defaultBlock({ w: Math.round(box.w), h: Math.round(box.h), seed: Math.floor(Math.random() * 1e6) }),
          })
          st.setTool('select')
        },
      )
      return
    }
    if (s.tool === 'text') {
      e.preventDefault()
      const r = e.currentTarget.getBoundingClientRect()
      const last = s.layers.findLast((l) => l.frameId === frame.id) ?? s.layers.at(-1)
      const size = last?.size ?? 160
      const l = s.addLayer({
        frameId: frame.id, text: '',
        x: Math.round((e.clientX - r.left) / s.view.zoom), y: Math.round((e.clientY - r.top) / s.view.zoom - size / 2),
        ...(last && { family: last.family, source: last.source, weight: last.weight, italic: last.italic, size, color: last.color }),
      })
      s.setEditing(l.id)
      return
    }
    startMarquee(e, () => useStore.getState().selectFrame(frame.id))
  }

  return (
    <div style={{ position: 'absolute', left: frame.x, top: frame.y, width: frame.w, height: frame.h }}>
      <div
        onPointerDown={(e) => (renaming ? e.stopPropagation() : onLabelDown(e))}
        onDoubleClick={() => {
          open.current = true
          setRenaming(true)
        }}
        className={`absolute bottom-full left-0 mb-1 origin-bottom-left cursor-default whitespace-nowrap text-xs select-none ${selected ? 'text-sky-400' : 'text-muted-foreground hover:text-foreground'}`}
        style={{ transform: 'scale(calc(1 / var(--zoom)))' }}
      >
        {renaming ? (
          <input
            autoFocus defaultValue={frame.name} size={Math.max(4, frame.name.length)} aria-label="Frame name"
            onFocus={(e) => e.target.select()}
            onChange={(e) => (e.target.size = Math.max(4, e.target.value.length))}
            onBlur={(e) => rename(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') rename(e.currentTarget.value)
              if (e.key === 'Escape') {
                open.current = false
                setRenaming(false)
              }
            }}
            className="rounded-none bg-black/60 px-0.5 text-foreground outline-none select-text"
          />
        ) : (
          frame.name
        )}
      </div>
      <div
        data-frame-id={frame.id}
        onPointerDown={onDown}
        onMouseDown={(e) => {
          // Keep focus on the text being created or edited.
          if (useStore.getState().tool === 'text') e.preventDefault()
        }}
        className="absolute inset-0 overflow-hidden"
        style={{ background: frame.bg, outline: selected ? 'calc(1.5px / var(--zoom)) solid #38bdf8' : undefined }}
      >
        {frame.image && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ backgroundImage: `url(${frame.image})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
          />
        )}
        {frame.image && frame.imageDim > 0 && (
          <div className="pointer-events-none absolute inset-0" style={{ background: '#000', opacity: frame.imageDim }} />
        )}
        {layers.map((l) => (
          <TextLayerView key={l.id} layer={l} />
        ))}
        {frame.grain > 0 && (
          <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: NOISE, opacity: frame.grain }} />
        )}
        {frame.grid.visible && <GridOverlay frame={frame} />}
      </div>
    </div>
  )
})
