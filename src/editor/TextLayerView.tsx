import { memo, useEffect, useMemo, useRef } from 'react'
import { fillItems, packMicro } from './filler'
import { Micro } from './micro'
import { loadFont } from './fonts'
import { CodeView } from './code'
import { LightView } from './light'
import { MediaView } from './media'
import { evaluate, hasMotion, stepBeats, useClock } from './motion'
import { inView, useVisible } from './visible'
import { dragPointer, frameOf, gridLines, layerBox, matches, snapAxis } from './geometry'
import { uid, useStore, withGroups } from './store'
import type { TextLayer } from './types'

const ANCHOR = { left: 0, center: 50, right: 100 }

function startDrag(e: React.PointerEvent, layer: TextLayer) {
  const s = useStore.getState()
  const ids = s.selection.includes(layer.id) ? s.selection : [layer.id]
  const zoom = s.view.zoom
  const beats = useClock.getState().beats
  // Everything is tracked in canvas coordinates, because the layers may change frame on the way.
  const start = new Map(
    s.layers.filter((l) => ids.includes(l.id)).map((l) => evaluate(l, beats)).map((l) => {
      const f = frameOf(s.frames, l.frameId)
      return [l.id, { x: f.x + l.x, y: f.y + l.y }]
    }),
  )
  const boxes = ids.flatMap((id) => {
    const b = layerBox(id, zoom)
    const f = frameOf(s.frames, s.layers.find((l) => l.id === id)?.frameId ?? '')
    return b ? [{ l: b.l + f.x, t: b.t + f.y, r: b.r + f.x, b: b.b + f.y }] : []
  })
  const box = {
    l: Math.min(...boxes.map((b) => b.l)), t: Math.min(...boxes.map((b) => b.t)),
    r: Math.max(...boxes.map((b) => b.r)), b: Math.max(...boxes.map((b) => b.b)),
  }
  // The frame the drag currently belongs to, and the lines in it that the selection can snap to.
  let home = frameOf(s.frames, layer.frameId)
  let vLines: number[] = []
  let hLines: number[] = []
  const lines = () => {
    const st = useStore.getState()
    const g = home.grid.snap ? gridLines(home) : { v: [], h: [] }
    vLines = home.id ? [0, home.w / 2, home.w, ...g.v] : []
    hLines = home.id ? [0, home.h / 2, home.h, ...g.h] : []
    for (const l of st.layers) {
      if (frameOf(st.frames, l.frameId).id !== home.id || ids.includes(l.id) || !l.visible) continue
      const b = layerBox(l.id, zoom)
      if (b) {
        vLines.push(b.l, (b.l + b.r) / 2, b.r)
        hLines.push(b.t, (b.t + b.b) / 2, b.b)
      }
    }
  }
  lines()
  // As in Figma, a layer dragged out of its frame leaves it and joins whatever is under the pointer: another
  // frame, or the open canvas. Holding Space keeps it in the frame it is in.
  let space = false
  const onKey = (ev: KeyboardEvent) => {
    if (ev.code === 'Space') space = ev.type === 'keydown'
  }
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  const key = 'drag' + uid()
  // Holding ⌥ when the drag starts duplicates: a copy stays behind and the selection moves away from it.
  let clone = e.altKey
  dragPointer(
    e,
    (mx, my, ev) => {
      const st = useStore.getState()
      if (clone) {
        clone = false
        st.leaveCopy({ layers: ids }, key)
      }
      if (!space) {
        const vr = document.getElementById('viewport')!.getBoundingClientRect()
        const wx = (ev.clientX - vr.left - st.view.x) / zoom
        const wy = (ev.clientY - vr.top - st.view.y) / zoom
        const over = st.frames.findLast((f) => wx >= f.x && wx <= f.x + f.w && wy >= f.y && wy <= f.y + f.h) ?? frameOf([], '')
        if (over.id !== home.id) {
          home = over
          st.reparent(ids, home.id, key)
          lines()
        }
      }
      let dx = mx / zoom
      let dy = my / zoom
      if (ev.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0
        else dx = 0
      }
      const xs = () => [box.l + dx - home.x, (box.l + box.r) / 2 + dx - home.x, box.r + dx - home.x]
      const ys = () => [box.t + dy - home.y, (box.t + box.b) / 2 + dy - home.y, box.b + dy - home.y]
      if (!ev.metaKey && !ev.ctrlKey) {
        const th = 6 / zoom
        dx += snapAxis(xs(), vLines, th)
        dy += snapAxis(ys(), hLines, th)
        st.setGuides({ frameId: home.id, v: matches(xs(), vLines), h: matches(ys(), hLines) })
      } else st.setGuides(null)
      st.setLayers((l) => {
        const p = start.get(l.id)
        if (!p) return l
        const f = frameOf(useStore.getState().frames, l.frameId)
        return { ...l, x: Math.round(p.x + dx - f.x), y: Math.round(p.y + dy - f.y) }
      }, key)
    },
    () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      useStore.getState().setGuides(null)
    },
  )
}

/**
 * Grain as an SVG filter, applied after the blur.
 * Dissolve compares the layer's own opacity against noise, so solid areas stay solid and soft (blurred)
 * areas break up into specks whose density follows the fade. Speckle cuts dots out everywhere.
 */
function GrainFilter({ id, amount, size, type }: { id: string; amount: number; size: number; type: string }) {
  const K = 9
  return (
    <filter id={id} x="-30%" y="-100%" width="160%" height="300%" colorInterpolationFilters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency={0.9 / size} numOctaves="2" seed="7" result="n" />
      {type !== 'speckle' && (
        <>
          {/* noise stretched to cover 0..1, kept in the alpha channel */}
          <feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3.4 0 0 0 -1.2" result="nz" />
          {/* mask = K * (opacity - 0.86 * noise): 1 inside, 0 outside, speckled in between */}
          <feComposite in="SourceAlpha" in2="nz" operator="arithmetic" k1="0" k2={K} k3={-K * 0.86} k4="0" result="mask" />
          {/* the layer at full opacity, so specks are solid rather than faint */}
          <feColorMatrix in="SourceGraphic" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 40 0" result="solid" />
          <feComposite in="solid" in2="mask" operator="in" result="diss" />
          <feComposite in="SourceGraphic" in2="diss" operator="arithmetic" k1="0" k2={1 - amount} k3={amount} k4="0" result="out" />
        </>
      )}
      {type !== 'dissolve' && (
        <>
          <feColorMatrix
            in="n"
            values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  7 0 0 0 ${type === 'film' ? -5.4 + amount * 1.2 : -5.1 + amount * 2.6}`}
            result="specks"
          />
          <feComposite in={type === 'film' ? 'out' : 'SourceGraphic'} in2="specks" operator="out" />
        </>
      )}
    </filter>
  )
}

const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' }

function MicroGrid({ layer }: { layer: TextLayer }) {
  const b = layer.block!
  const s = layer.size
  const { items, cols, rows, gx, gy } = useMemo(
    () => packMicro(b, layer.size, layer.lineHeight),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [b.w, b.h, b.seed, b.justify, b.big, layer.size, layer.lineHeight],
  )
  const slack = b.w - (cols * s + (cols - 1) * gx)
  const left = layer.align === 'center' ? slack / 2 : layer.align === 'right' ? slack : 0
  return (
    <div style={{ position: 'relative', width: b.w, height: rows * s + (rows - 1) * gy }}>
      {items.map((it, i) => {
        const h = it.ch * s + (it.ch - 1) * gy
        const [, id, text] = it.sym.split(':')
        return (
          <span
            key={i}
            style={{
              position: 'absolute', left: left + it.c * (s + gx), top: it.r * (s + gy), width: it.cw * s + (it.cw - 1) * gx,
              height: h, fontSize: h, display: 'flex', alignItems: 'center', justifyContent: 'center', fontStyle: 'normal',
              letterSpacing: 0,
            }}
          >
            <Micro id={id} text={text} scale={h / s} />
          </span>
        )
      })}
    </div>
  )
}

function BlockContent({ layer }: { layer: TextLayer }) {
  const b = layer.block!
  const rowH = layer.size * layer.lineHeight
  const items = useMemo(
    () => fillItems(b, layer.text, layer.size, layer.lineHeight),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [b.w, b.h, b.mode, b.seed, b.symbol, b.density, b.roleScale, b.gap, layer.text, layer.size, layer.lineHeight],
  )
  return (
    <div
      style={{
        // Only whole rows are shown; the surplus items wrap below and are clipped.
        width: b.w, height: Math.max(1, Math.floor(b.h / rowH)) * rowH, overflow: 'hidden', display: 'flex',
        flexWrap: 'wrap', alignContent: 'flex-start', columnGap: `${b.gap}em`,
        justifyContent: b.justify ? 'space-between' : JUSTIFY[layer.align],
      }}
    >
      {items.map((it, i) =>
        it.symbol?.startsWith('mg:') ? (
          <span key={i} style={{ height: rowH, display: 'flex', alignItems: 'center', fontStyle: 'normal' }}>
            <Micro id={it.symbol.split(':')[1]} text={it.symbol.split(':')[2]} />
          </span>
        ) : it.symbol ? (
          <span key={i} style={{ height: rowH, display: 'flex', alignItems: 'center', fontSize: '0.55em', letterSpacing: 0, fontStyle: 'normal' }}>
            {it.symbol}
          </span>
        ) : (
          <span key={i} style={{ height: rowH }}>
            {it.role && <span style={{ fontSize: `${b.roleScale}em`, opacity: 0.85, marginRight: '0.6em' }}>{it.role}</span>}
            {it.name}
          </span>
        ),
      )}
    </div>
  )
}

export const TextLayerView = memo(function TextLayerView({ layer: base }: { layer: TextLayer }) {
  // Only layers with motion follow the clock; the rest never re-render while it runs.
  const moving = hasMotion(base)
  // A layer with a dropped frame rate sees the clock in steps, so it also re-renders only once per step.
  const bpm = useStore((s) => s.bpm)
  // While the clock runs, a layer whose frame is out of view keeps the moment it was last seen at.
  const live = useVisible((v) => inView(v, base.frameId))
  const held = useRef(0)
  const beats = useClock((s) => {
    if (!moving) return 0
    if (live || !s.playing) held.current = stepBeats(s.beats, base.fps, bpm)
    return held.current
  })
  const layer = evaluate(base, beats)
  const editing = useStore((s) => s.editing === layer.id)
  const editRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    loadFont(layer.source, layer.family)
  }, [layer.source, layer.family])

  useEffect(() => {
    const el = editRef.current
    if (!editing || !el) return
    el.textContent = layer.text
    el.focus()
    const range = document.createRange()
    range.selectNodeContents(el)
    getSelection()?.removeAllRanges()
    getSelection()?.addRange(range)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  if (!layer.visible) return null
  const a = layer.block ? 0 : ANCHOR[layer.align]
  const motion = layer.blurX > 0 || layer.blurY > 0
  const grain = layer.grain ?? 0
  const chroma = layer.chroma ?? 0
  const halation = layer.halation ?? 0
  const filter = [
    motion ? `url(#mb-${layer.id})` : '', layer.blur > 0 ? `blur(${layer.blur}px)` : '',
    // lens effects come after the blurs and before grain, so the grain breaks up their glow and fringes too
    halation > 0 ? `url(#ha-${layer.id})` : '', chroma > 0 ? `url(#ca-${layer.id})` : '', grain > 0 ? `url(#gr-${layer.id})` : '',
  ].join(' ').trim()
  const plain = !layer.block && !layer.graphic && !layer.media && !layer.light && !layer.code
  // Letter spacing leaves a trailing gap after the last glyph; pull it back so the box hugs the text.
  const trail = plain ? `${-layer.tracking}em` : '0px'
  const inner: React.CSSProperties = { display: 'block', marginRight: trail, gridArea: '1 / 1' }
  const content = layer.code ? (
    <CodeView layer={layer} />
  ) : layer.light ? (
    <LightView layer={layer} />
  ) : layer.media ? (
    <MediaView media={layer.media} scale={layer.size / 100} fps={layer.fps} live={live} />
  ) : layer.block ? (
    layer.block.mode === 'micro' ? <MicroGrid layer={layer} /> : <BlockContent layer={layer} />
  ) : layer.graphic ? (
    <Micro id={layer.graphic} text={layer.text} />
  ) : (
    layer.text
  )
  const fade = layer.fade > 0 && !editing
  const pad = layer.fade * 3
  const spill: React.CSSProperties = {
    padding: pad, marginTop: -pad, marginBottom: -pad, marginLeft: -pad, marginRight: `calc(${-pad}px + ${trail})`,
  }
  // Progressive blur: a stack of copies, each a little blurrier than the last and masked to its own band
  // along the gradient. Neighbouring bands cross-fade, and plus-lighter makes their opacities add up to
  // exactly one, so the text ramps smoothly from sharp to blurred without ghosting or dimming.
  const steps = layer.block ? 5 : 9
  const flip = layer.fadeEnd < layer.fadeStart
  const angle = layer.fadeAngle + (flip ? 180 : 0)
  const from = flip ? 100 - layer.fadeStart : layer.fadeStart
  const to = Math.max(from + 0.01, flip ? 100 - layer.fadeEnd : layer.fadeEnd)
  const at = (k: number) => `${(from + ((to - from) * k) / (steps - 1)).toFixed(3)}%`
  const band = (i: number) => {
    const stops = [
      i > 0 ? `transparent ${at(i - 1)}` : '', `#000 ${at(i)}`, i < steps - 1 ? `transparent ${at(i + 1)}` : '',
    ].filter(Boolean)
    return `linear-gradient(${angle}deg, ${stops.join(', ')})`
  }

  const onPointerDown = (e: React.PointerEvent) => {
    const s = useStore.getState()
    if (e.button !== 0 || s.tool === 'hand' || s.tool === 'frame' || editing) return
    e.stopPropagation()
    if (s.tool === 'text') {
      s.select([layer.id])
      s.setEditing(layer.id)
      return
    }
    // A grouped layer stands for its whole group; holding ⌘ reaches in and takes just the layer.
    const deep = e.metaKey || e.ctrlKey
    const mine = deep ? [layer.id] : withGroups(s.layers, [layer.id])
    if (e.shiftKey) {
      s.select(s.selection.includes(layer.id) ? s.selection.filter((i) => !mine.includes(i)) : [...new Set([...s.selection, ...mine])])
      return
    }
    if (deep ? s.selection.length !== 1 || s.selection[0] !== layer.id : !s.selection.includes(layer.id)) s.select(mine)
    startDrag(e, layer)
  }

  const commit = (el: HTMLElement) => {
    const s = useStore.getState()
    const value = el.innerText.replace(/\n$/, '')
    s.setEditing(null)
    if (!value.trim()) {
      s.select([layer.id])
      s.removeSelected()
    } else if (value !== layer.text) s.updateLayers([layer.id], { text: value }, 'text' + uid())
    if (s.tool === 'text') s.setTool('select')
  }

  return (
    <div
      data-layer-id={layer.id}
      onPointerDown={onPointerDown}
      onDoubleClick={(e) => {
        e.stopPropagation()
        // as in Figma, double-clicking a group goes inside it: the layer under the pointer becomes the selection
        const sel = useStore.getState().selection
        if (layer.group && sel.length > 1) return useStore.getState().select([layer.id])
        if (layer.media || layer.light) return
        if (layer.code) return
        if (layer.block || layer.graphic) {
          window.dispatchEvent(new CustomEvent('focus-block-text'))
          return
        }
        useStore.getState().select([layer.id])
        useStore.getState().setEditing(layer.id)
      }}
      style={{
        // max-content keeps the box as wide as its text; otherwise it is squeezed to the space left of the frame's right edge.
        position: 'absolute', left: layer.x, top: layer.y, display: 'grid', whiteSpace: 'pre', width: 'max-content', minWidth: '0.2em', isolation: 'isolate', textAlign: layer.align,
        transform: `translateX(${-a}%) rotate(${layer.rotation}deg) scaleX(${layer.stretch}) skewX(${-layer.skew}deg)`,
        transformOrigin: `${a}% 50%`,
        fontFamily: `"${layer.family}", sans-serif`, fontWeight: layer.weight, fontStyle: layer.italic ? 'italic' : 'normal',
        fontSize: layer.size, letterSpacing: `${layer.tracking}em`, lineHeight: layer.lineHeight,
        textTransform: layer.uppercase ? 'uppercase' : 'none', color: layer.color, opacity: layer.opacity,
        filter: editing ? undefined : filter || undefined, cursor: editing ? 'text' : 'default',
        userSelect: editing ? 'text' : 'none',
        // a locked layer lets clicks fall through to whatever is underneath
        pointerEvents: layer.locked && !editing ? 'none' : undefined,
      }}
    >
      {(motion || grain > 0 || chroma > 0 || halation > 0) && !editing && (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
          {motion && (
            <filter id={`mb-${layer.id}`} x="-100%" y="-300%" width="300%" height="700%" colorInterpolationFilters="sRGB">
              <feGaussianBlur stdDeviation={`${layer.blurX} ${layer.blurY}`} />
            </filter>
          )}
          {halation > 0 && (
            // Halation: light that bounces back through the film and blooms warm. A wide blur of the layer is
            // turned red-orange in proportion to its brightness and added back on top.
            <filter id={`ha-${layer.id}`} x="-60%" y="-150%" width="220%" height="400%" colorInterpolationFilters="sRGB">
              <feGaussianBlur in="SourceGraphic" stdDeviation={layer.halationSize ?? 24} result="b" />
              <feColorMatrix in="b" values="0.7 0.6 0.2 0 0  0.2 0.18 0.06 0 0  0.05 0.04 0.02 0 0  0 0 0 1 0" result="warm" />
              <feComposite in="SourceGraphic" in2="warm" operator="arithmetic" k1="0" k2="1" k3={halation} k4="0" />
            </filter>
          )}
          {chroma > 0 && (
            // Chromatic aberration: red, green and blue are pulled apart sideways and added back together.
            <filter id={`ca-${layer.id}`} x="-30%" y="-100%" width="160%" height="300%" colorInterpolationFilters="sRGB">
              <feColorMatrix in="SourceGraphic" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
              <feOffset in="r" dx={chroma} result="r2" />
              <feColorMatrix in="SourceGraphic" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />
              <feColorMatrix in="SourceGraphic" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />
              <feOffset in="b" dx={-chroma} result="b2" />
              <feComposite in="r2" in2="g" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="rg" />
              <feComposite in="rg" in2="b2" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" />
            </filter>
          )}
          {grain > 0 && <GrainFilter id={`gr-${layer.id}`} amount={grain} size={layer.grainSize ?? 1.2} type={layer.grainType ?? 'dissolve'} />}
        </svg>
      )}
      {editing ? (
        <span
          ref={editRef}
          contentEditable="plaintext-only"
          suppressContentEditableWarning
          spellCheck={false}
          style={{ ...inner, outline: 'none' }}
          onBlur={(e) => commit(e.currentTarget)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) e.currentTarget.blur()
          }}
        />
      ) : fade ? (
        Array.from({ length: steps }, (_, i) => (
          <span
            key={i}
            aria-hidden={i > 0}
            style={{
              ...inner, ...spill, maskImage: band(i), WebkitMaskImage: band(i),
              filter: i ? `blur(${(layer.fade * i) / (steps - 1)}px)` : undefined,
              mixBlendMode: i ? 'plus-lighter' : undefined,
            }}
          >
            {content}
          </span>
        ))
      ) : (
        <span style={inner}>{content}</span>
      )}
    </div>
  )
})
