import { ColorControl, Folder, SelectControl, Slider, Toggle } from 'dialkit'
import 'dialkit/styles.css'
import { TextAlignCenter as AlignCenter, TextAlignLeft as AlignLeft, TextAlignRight as AlignRight, ArrowDown, ArrowUp, ClipboardText as ClipboardPaste, Copy, ImageSquare as ImagePlus, Shuffle, Trash as Trash2, ArrowCounterClockwise, Diamond, CaretDown, Check, Code } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { SYMBOLS, WORD_SETS } from './filler'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { copyEffects, hasEffects, pasteEffects } from './fade'
import { WEIGHT_NAMES, findFont } from './fonts'
import { useCodeErrors } from './code'
import { copyFrameForAgent, copyFrameHtml } from './exporting'
import { isSvgMedia } from './media'
import { MICRO } from './micro'
import { SAME, editBeats, evaluate, hasMotion, newAnim, phaseOf, upsert, useClock, valueOf as propValue } from './motion'
import { useStore } from './store'
import { cn } from '@/lib/utils'
import type { AnimKey, Block, Frame, Grid, TextLayer } from './types'

/**
 * Keyframe button for one property. Empty: not animated. Outlined blue: animated, no keyframe at the playhead.
 * Filled: a keyframe sits at the playhead. Clicking adds a keyframe there, or removes the one that is there.
 */
function KeyBtn({ layers, k, label, className }: { layers: TextLayer[]; k: AnimKey; label: string; className?: string }) {
  const beats = editBeats()
  const at = (l: TextLayer) => {
    const kfs = l.anim?.tracks[k]
    return kfs ? kfs.findIndex((f) => Math.abs(f.t - phaseOf(l.anim!, beats)) < SAME) : -1
  }
  const animated = !!layers[0].anim?.tracks[k]
  const here = at(layers[0]) >= 0
  const toggle = () => {
    const key = 'kf-panel' + k + Math.random()
    for (const shown of layers) {
      useStore.getState().setAnim(shown.id, (a = newAnim()) => {
        const kfs = a.tracks[k] ?? []
        const p = phaseOf(a, beats)
        const next = here ? kfs.filter((f) => Math.abs(f.t - p) >= SAME) : upsert(kfs, p, propValue(evaluate(shown, beats), k))
        const tracks = { ...a.tracks }
        if (next.length) tracks[k] = next
        else delete tracks[k]
        return { ...a, tracks }
      }, key)
    }
  }
  const title = here ? `Remove the ${label} keyframe at the playhead` : `Add a ${label} keyframe at the playhead`
  return (
    <button
      type="button" aria-label={title} title={title} aria-pressed={here} onClick={toggle}
      className={cn(
        'flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm',
        animated ? 'text-sky-400' : 'text-muted-foreground/60 hover:text-foreground',
        className,
      )}
    >
      <Diamond weight={here ? 'fill' : 'regular'} className="size-3" />
    </button>
  )
}

/** A panel row with its keyframe button on the right. */
const Keyed = ({ children, btn }: { children: React.ReactNode; btn: React.ReactNode }) => (
  <div className="flex items-center gap-1">
    <div className="min-w-0 flex-1">{children}</div>
    {btn}
  </div>
)

function Num({ label, value, onChange, after }: { label: string; value: number; onChange: (v: number) => void; after?: React.ReactNode }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const n = Number(text)
    if (text.trim() && Number.isFinite(n) && n !== value) onChange(n)
    else setText(String(value))
  }
  return (
    <label className="relative flex-1">
      <span className="absolute top-1/2 left-2 -translate-y-1/2 text-[11px] text-muted-foreground">{label}</span>
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()}
        className={cn('h-8 border-0! shadow-none! ring-0! outline-none! bg-accent/60! pl-6 text-xs tabular-nums', after && 'pr-6')}
      />
      {after && <span className="absolute top-1/2 right-0.5 -translate-y-1/2">{after}</span>}
    </label>
  )
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="space-y-2 border-b p-3">
    <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{title}</div>
    {children}
  </div>
)

// DialKit only lets you type a slider's value after hovering the number for 0.8 s. Here a plain click on the
// number opens the field straight away: the press is kept from starting a drag, and the click is turned into
// the slider's own "edit" key.
const valueOf = (e: React.SyntheticEvent) => (e.target as HTMLElement).closest?.('.dialkit-slider-value') as HTMLElement | null
const Dials = ({ children }: { children: React.ReactNode }) => (
  <div
    className="dialkit-root dials" data-theme="dark"
    onPointerDownCapture={(e) => {
      if (valueOf(e)) e.stopPropagation()
    }}
    onClickCapture={(e) => {
      const track = valueOf(e)?.parentElement
      if (!track) return
      e.stopPropagation()
      track.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
    }}
  >
    {children}
  </div>
)

/** Frame sizes in pixels. Cinema sizes follow the DCI containers and the common scope and flat ratios. */
const SIZES: { group: string; items: { name: string; w: number; h: number }[] }[] = [
  { group: 'Video', items: [
    { name: 'HD 16:9', w: 1920, h: 1080 },
    { name: '4K UHD 16:9', w: 3840, h: 2160 },
    { name: 'Vertical 9:16', w: 1080, h: 1920 },
    { name: 'Square 1:1', w: 1080, h: 1080 },
    { name: 'Portrait 4:5', w: 1080, h: 1350 },
    { name: 'Classic 4:3', w: 1440, h: 1080 },
  ] },
  { group: 'Cinema', items: [
    { name: 'Scope 2.39:1 · 2K DCI', w: 2048, h: 858 },
    { name: 'Scope 2.39:1 · 4K DCI', w: 4096, h: 1716 },
    { name: 'Flat 1.85:1 · 2K DCI', w: 1998, h: 1080 },
    { name: 'Flat 1.85:1 · 4K DCI', w: 3996, h: 2160 },
    { name: 'Full container 1.90:1 · 2K', w: 2048, h: 1080 },
    { name: 'Full container 1.90:1 · 4K', w: 4096, h: 2160 },
    { name: 'Scope 2.39:1 · HD width', w: 1920, h: 804 },
    { name: 'Widescreen 2.35:1 · HD width', w: 1920, h: 817 },
    { name: 'Univisium 2:1', w: 1920, h: 960 },
    { name: 'Ultra Panavision 2.76:1', w: 1920, h: 696 },
    { name: 'Academy 1.375:1', w: 1485, h: 1080 },
    { name: 'IMAX 1.43:1', w: 1544, h: 1080 },
    { name: 'IMAX digital 1.90:1', w: 2052, h: 1080 },
  ] },
  { group: 'Poster', items: [
    { name: 'One sheet 27×40 in', w: 2025, h: 3000 },
    { name: 'Poster 2:3', w: 2000, h: 3000 },
    { name: 'A-series portrait', w: 2121, h: 3000 },
  ] },
]

const GRID_PRESETS: Record<string, Partial<Grid>> = {
  'Padding guides': { cols: 0, rows: 0, margin: 0, gutter: 0, center: false, pad: 10 },
  '12 columns': { cols: 12, rows: 0, margin: 96, gutter: 24, pad: 0 },
  '6 columns': { cols: 6, rows: 0, margin: 96, gutter: 32, pad: 0 },
  '4 columns': { cols: 4, rows: 0, margin: 120, gutter: 40, pad: 0 },
  'Thirds': { cols: 3, rows: 3, margin: 0, gutter: 0, pad: 0 },
  'Modular 6×4': { cols: 6, rows: 4, margin: 80, gutter: 24, pad: 0 },
  'Title safe': { cols: 0, rows: 0, margin: 192, gutter: 0, pad: 0 },
  'Center only': { cols: 0, rows: 0, margin: 0, gutter: 0, center: true, pad: 0 },
}

function BlockSection({ l }: { l: TextLayer }) {
  const b = l.block!
  const st = useStore.getState
  const set = (patch: Partial<Block>, key: string) => st().updateLayers([l.id], { block: { ...b, ...patch } }, 'block' + key)
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const focus = () => area.current?.focus()
    window.addEventListener('focus-block-text', focus)
    return () => window.removeEventListener('focus-block-text', focus)
  }, [])
  return (
    <Section title="Fill">
      <div className="flex gap-2">
        <Num label="W" value={b.w} onChange={(w) => set({ w: Math.max(40, w) }, 'w')} />
        <Num label="H" value={b.h} onChange={(h) => set({ h: Math.max(20, h) }, 'h')} />
        <Button variant="secondary" size="sm" onClick={() => set({ seed: Math.floor(Math.random() * 1e6) }, 'seed' + Math.random())}>
          <Shuffle /> Shuffle
        </Button>
      </div>
      <Dials>
        <SelectControl
          label="Words"
          value={b.mode}
          options={[...Object.entries(WORD_SETS).map(([value, label]) => ({ value, label })), { value: 'text', label: 'My text' }]}
          onChange={(mode) => set({ mode: mode as Block['mode'] }, 'mode' + mode)}
        />
      </Dials>
      {b.mode === 'text' && (
        <textarea
          ref={area}
          value={l.text}
          onChange={(e) => st().updateLayers([l.id], { text: e.target.value }, 'block-text')}
          placeholder={'Paste words, names or lines.\nSeparate phrases with new lines or commas.\n"Role: Name" gets two-tone styling.'}
          className="h-28 w-full resize-y rounded-md bg-accent/60 p-2 text-xs leading-5 outline-none select-text placeholder:text-muted-foreground"
        />
      )}
      {b.mode === 'micro' && (
        <Dials>
          <Slider label="Big marks" value={b.big ?? 0.35} min={0} max={1} step={0.05} onChange={(big) => set({ big }, 'big')} />
          <Toggle label="Justify columns" checked={b.justify} onChange={(justify) => set({ justify }, 'justify' + justify)} />
        </Dials>
      )}
      {b.mode !== 'micro' && <Dials>
        <SelectControl label="Symbol" value={b.symbol} options={['None', ...Object.keys(SYMBOLS)]} onChange={(symbol) => set({ symbol }, 'sym' + symbol)} />
        <Slider label="Symbol amount" value={b.density} min={0} max={1} step={0.05} onChange={(density) => set({ density }, 'density')} />
        <Slider label="Spacing" value={b.gap} min={0.1} max={4} step={0.05} unit="em" onChange={(gap) => set({ gap }, 'gap')} />
        <Slider label="Role size" value={b.roleScale} min={0.3} max={1} step={0.01} onChange={(roleScale) => set({ roleScale }, 'role')} />
        <Toggle label="Justify rows" checked={b.justify} onChange={(justify) => set({ justify }, 'justify' + justify)} />
      </Dials>}
    </Section>
  )
}

function GraphicSection({ l }: { l: TextLayer }) {
  const st = useStore.getState
  const g = MICRO[l.graphic!]
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const focus = () => input.current?.select()
    window.addEventListener('focus-block-text', focus)
    return () => window.removeEventListener('focus-block-text', focus)
  }, [])
  return (
    <Section title="Micrographic">
      <Dials>
        <SelectControl
          label="Mark"
          value={l.graphic!}
          options={Object.entries(MICRO).map(([value, m]) => ({ value, label: m.label }))}
          onChange={(graphic) => st().updateLayers([l.id], { graphic, text: MICRO[graphic]?.text ?? '' }, 'graphic' + graphic)}
        />
      </Dials>
      {g?.text !== undefined && (
        <Input
          ref={input}
          value={l.text}
          placeholder={g.text}
          onChange={(e) => st().updateLayers([l.id], { text: e.target.value }, 'graphic-text')}
          className="h-8 border-0! shadow-none! ring-0! outline-none! bg-accent/60! text-xs select-text"
        />
      )}
    </Section>
  )
}

/** Every effect switched off, with direction and grain settings back to their defaults. */
const NO_EFFECTS: Partial<TextLayer> = {
  blur: 0, blurX: 0, blurY: 0, fade: 0, fadeAngle: 90, fadeStart: 30, fadeEnd: 80, grain: 0, grainSize: undefined, grainType: undefined,
  chroma: 0, halation: 0, halationSize: undefined, fps: 0,
}

function EffectsClipboard({ layers }: { layers: TextLayer[] }) {
  const [, refresh] = useState(0)
  return (
    <div className="flex gap-2 border-b p-3">
      <Button
        variant="secondary" size="sm" className="flex-1" title="Copy blur, progressive blur and grain (⌥⌘C)"
        onClick={() => { copyEffects(layers[0]); refresh((n) => n + 1) }}
      >
        <Copy /> Copy effects
      </Button>
      <Button
        variant="secondary" size="sm" className="flex-1" disabled={!hasEffects()} title="Paste effects onto the selection (⌥⌘V)"
        onClick={() => pasteEffects(layers.map((l) => l.id), useStore.getState().updateLayers)}
      >
        <ClipboardPaste /> Paste
      </Button>
      <Button
        variant="secondary" size="icon-sm" aria-label="Reset effects" title="Reset effects: remove blur, progressive blur, lens effects and grain"
        disabled={!layers.some((l) => l.blur || l.blurX || l.blurY || l.fade || l.grain || l.chroma || l.halation || l.fps)}
        onClick={() => useStore.getState().updateLayers(layers.map((l) => l.id), NO_EFFECTS, 'fx-reset' + Math.random())}
      >
        <ArrowCounterClockwise />
      </Button>
    </div>
  )
}

/** A code layer's knobs, with its source kept out of sight: copy it out to edit elsewhere, paste to replace it. */
function CodeSection({ l, slider }: { l: TextLayer; slider: (k: AnimKey, label: string, min: number, max: number, step: number) => React.ReactNode }) {
  const code = l.code!
  const error = useCodeErrors((e) => e[l.id])
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(code.src)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }
  const paste = async () => {
    const src = await navigator.clipboard.readText().catch(() => '')
    if (!src.trim()) return
    // a shader always has a main(); anything else is taken as a canvas script
    const kind = /void\s+main\s*\(/.test(src) ? 'shader' : 'canvas'
    useStore.getState().updateLayers([l.id], { code: { ...code, kind, src, names: undefined } }, 'code-paste' + Math.random())
  }
  const names = code.names ?? []
  return (
    <Section title={code.kind === 'shader' ? 'Shader' : 'Canvas script'}>
      <Dials>
        {/* a generator shows a knob for each one it names; other code gets the first four */}
        {(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'] as const).slice(0, Math.max(4, names.length)).map((k, i) => (
          <div key={k}>{slider(k, names[i] ?? k.toUpperCase(), 0, 1, 0.001)}</div>
        ))}
      </Dials>
      {error && <div className="rounded-md bg-red-500/15 p-2 font-mono text-[11px] whitespace-pre-wrap text-red-300">{error}</div>}
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" className="flex-1" onClick={copy} title="Copy this layer's source code">
          {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy code'}
        </Button>
        <Button variant="secondary" size="sm" className="flex-1" onClick={paste} title="Replace this layer's source with code from the clipboard">
          <ClipboardPaste /> Paste code
        </Button>
      </div>
    </Section>
  )
}

function TextInspector({ layers }: { layers: TextLayer[] }) {
  const l = layers[0]
  const ids = layers.map((x) => x.id)
  const set = (patch: Partial<TextLayer>, key: string) => useStore.getState().updateLayers(ids, patch, key)
  const font = findFont(l.source, l.family)
  const weights = font?.w ?? [l.weight]
  /**
   * Changes alignment without moving the type. A layer's x/y is its anchor (left edge, centre or right edge), so
   * the anchor is moved along the layer's own baseline to where the new one already sits on the canvas.
   */
  const realign = (align: TextLayer['align']) => {
    const at = { left: 0, center: 0.5, right: 1 }
    useStore.getState().setLayers((x) => {
      if (!ids.includes(x.id) || x.align === align) return x
      const el = document.querySelector<HTMLElement>(`[data-layer-id="${x.id}"]`)
      if (x.block || !el) return { ...x, align }
      const d = (at[align] - at[x.align]) * el.offsetWidth * x.stretch
      const r = (x.rotation * Math.PI) / 180
      return { ...x, align, x: Math.round((x.x + d * Math.cos(r)) * 10) / 10, y: Math.round((x.y + d * Math.sin(r)) * 10) / 10 }
    }, 'align' + align)
  }
  const svg = !!l.media && isSvgMedia(l.media)
  // Picking a colour for an SVG switches it to a single flat colour; "Recolour SVG" off brings its own colours back.
  const recolor = (color: string) =>
    useStore.getState().setLayers((x) => {
      if (!ids.includes(x.id)) return x
      return x.media && isSvgMedia(x.media) && !x.media.tint ? { ...x, color, media: { ...x.media, tint: true } } : { ...x, color }
    }, 'color')
  const kf = (k: AnimKey, label: string) => <KeyBtn layers={layers} k={k} label={label} />
  const slider = (k: AnimKey, label: string, min: number, max: number, step: number, unit?: string) => (
    <Keyed btn={kf(k, label)}>
      <Slider label={label} value={propValue(l, k) as number} min={min} max={max} step={step} unit={unit} onChange={(v) => set({ [k]: v }, k)} />
    </Keyed>
  )
  return (
    <>
      <Section title="Position">
        <div className="flex gap-2">
          <Num label="X" value={l.x} onChange={(x) => set({ x }, 'x')} after={kf('x', 'X')} />
          <Num label="Y" value={l.y} onChange={(y) => set({ y }, 'y')} after={kf('y', 'Y')} />
          <Num label="°" value={l.rotation} onChange={(rotation) => set({ rotation }, 'rot')} after={kf('rotation', 'Rotation')} />
        </div>
        <div className="flex gap-2">
          <ToggleGroup
            type="single" size="sm" spacing={0} className="flex-1 rounded-md bg-accent/60"
            value={l.align}
            onValueChange={(a) => a && realign(a as TextLayer['align'])}
          >
            {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([a, Icon]) => (
              <ToggleGroupItem key={a} value={a} aria-label={`Align ${a}`} className="flex-1"><Icon /></ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button variant="secondary" size="icon-sm" aria-label="Bring forward" onClick={() => useStore.getState().reorder(l.id, 1)}>
            <ArrowUp />
          </Button>
          <Button variant="secondary" size="icon-sm" aria-label="Send backward" onClick={() => useStore.getState().reorder(l.id, -1)}>
            <ArrowDown />
          </Button>
        </div>
      </Section>
      {l.block && layers.length === 1 && <BlockSection l={l} />}
      {l.graphic && layers.length === 1 && <GraphicSection l={l} />}
      {l.code && layers.length === 1 && <CodeSection l={l} slider={slider} />}
      {l.light && (
        <Section title="Light">
          <Dials>
            {slider('burst', 'Burst', 0, 2, 0.01)}
            {slider('rays', 'Rays', 3, 120, 1)}
            {slider('rayWidth', 'Ray width', 0.1, 6, 0.05)}
            {slider('dashes', 'Dashes', 0, 1, 0.01)}
            {slider('core', 'Core', 0, 1, 0.01)}
            {slider('glow', 'Glow', 0, 2, 0.01)}
            {slider('aberration', 'Fringe', 0, 2, 0.01)}
            {slider('spin', 'Spin', -2, 2, 0.005, ' turns')}
            {slider('twist', 'Twist', -1, 1, 0.01)}
            {slider('flow', 'Flow', -4, 4, 0.05)}
          </Dials>
          <Button
            variant="secondary" size="sm" className="w-full"
            onClick={() => useStore.getState().setLayers((x) => (ids.includes(x.id) && x.light ? { ...x, light: { ...x.light, seed: Math.round(Math.random() * 999) } } : x), 'seed' + Math.random())}
          >
            <Shuffle /> New variation
          </Button>
        </Section>
      )}
      {!l.media && !l.light && !l.code && (
      <Section title="Type">
        <Button variant="secondary" className="h-10 w-full justify-between px-3" onClick={() => window.dispatchEvent(new CustomEvent('open-fonts'))}>
          <span className="truncate text-lg" style={{ fontFamily: `"${l.family}"`, fontWeight: l.weight }}>{l.family}</span>
          <span className="text-[11px] font-normal text-muted-foreground">{l.source === 'g' ? 'Google' : l.source === 'f' ? 'Fontshare' : 'Open source'}</span>
        </Button>
        <Dials>
          <SelectControl
            label="Weight"
            value={String(l.weight)}
            options={weights.map((w) => ({ value: String(w), label: `${WEIGHT_NAMES[w] ?? w} ${w}` }))}
            onChange={(v) => set({ weight: Number(v) }, 'weight' + v)}
          />
          {!!font?.i && <Toggle label="Italic" checked={l.italic} onChange={(italic) => set({ italic }, 'italic' + italic)} />}
          <Toggle label="Uppercase" checked={l.uppercase} onChange={(uppercase) => set({ uppercase }, 'upper' + uppercase)} />
          {slider('size', 'Size', 8, 800, 1, 'px')}
          {slider('tracking', 'Tracking', -0.2, 1, 0.005, 'em')}
          {slider('lineHeight', 'Line height', 0.6, 2, 0.01)}
          {slider('stretch', 'Stretch', 0.3, 3, 0.01)}
          {slider('skew', 'Slant', -45, 45, 0.5, '°')}
        </Dials>
      </Section>
      )}
      <Section title="Fill">
        <Dials>
          {svg && (
            <Toggle
              label="Recolour SVG" checked={!!l.media!.tint}
              onChange={(tint) => useStore.getState().setLayers((x) => (ids.includes(x.id) && x.media ? { ...x, media: { ...x.media, tint } } : x), 'tint' + tint)}
            />
          )}
          <Keyed btn={kf('color', 'Color')}>
            <ColorControl label="Color" value={l.color} allowGradient={false} onChange={recolor} />
          </Keyed>
          {slider('opacity', 'Opacity', 0, 1, 0.01)}
        </Dials>
      </Section>
      <Section title="Blur">
        <Dials>
          {slider('blur', 'Soft', 0, 60, 0.1, 'px')}
          {slider('blurX', 'Motion X', 0, 120, 0.5, 'px')}
          {slider('blurY', 'Motion Y', 0, 120, 0.5, 'px')}
          <Folder title="Progressive" inline defaultOpen={l.fade > 0}>
            {slider('fade', 'Amount', 0, 60, 0.5, 'px')}
            {slider('fadeAngle', 'Angle', 0, 360, 1, '°')}
            {slider('fadeStart', 'Sharp until', -50, 150, 1, '%')}
            {slider('fadeEnd', 'Blurred from', -50, 150, 1, '%')}
          </Folder>
        </Dials>
      </Section>
      <Section title="Frame drop">
        <Dials>
          <Slider label="Frame rate" value={l.fps ?? 0} min={0} max={30} step={1} unit={l.fps ? ' fps' : ' · off'} onChange={(fps) => set({ fps }, 'fps')} />
        </Dials>
      </Section>
      <Section title="Lens">
        <Dials>
          {slider('chroma', 'Chromatic aberration', 0, 40, 0.1, 'px')}
          {slider('halation', 'Halation', 0, 2, 0.01)}
          {slider('halationSize', 'Halation size', 2, 120, 1, 'px')}
        </Dials>
      </Section>
      <EffectsClipboard layers={layers} />
      <Section title="Grain">
        <Dials>
          <SelectControl
            label="Style"
            value={l.grainType ?? 'dissolve'}
            options={[{ value: 'dissolve', label: 'Dissolve edges' }, { value: 'speckle', label: 'Speckle' }, { value: 'film', label: 'Both' }]}
            onChange={(v) => set({ grainType: v as TextLayer['grainType'] }, 'grainType' + v)}
          />
          {slider('grain', 'Grain amount', 0, 1, 0.01)}
          {slider('grainSize', 'Grain size', 0.5, 6, 0.1, 'px')}
        </Dials>
      </Section>
    </>
  )
}

function FrameInspector({ f }: { f: Frame }) {
  const s = useStore.getState
  const set = (patch: Partial<Frame>, key: string) => s().updateFrame(f.id, patch, key)
  const grid = (patch: Partial<Grid>, key: string) => s().updateGrid(f.id, patch, 'grid' + key)
  const g = f.grid
  const onImage = (file?: File) => {
    if (!file) return
    const r = new FileReader()
    r.onload = () => set({ image: String(r.result) }, 'image')
    r.readAsDataURL(file)
  }
  const [copied, setCopied] = useState('')
  const copy = (what: 'agent' | 'html') =>
    (what === 'agent' ? copyFrameForAgent(f.id) : copyFrameHtml(f.id)).then(
      () => {
        setCopied(what)
        setTimeout(() => setCopied(''), 1500)
      },
      (err) => alert(`Could not copy: ${err.message}`),
    )
  return (
    <>
      <Section title="Frame">
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" className="flex-1" onClick={() => copy('agent')} title="Copies a picture of the frame together with a written description of everything in it">
            {copied === 'agent' ? <Check /> : <Copy />} {copied === 'agent' ? 'Copied' : 'For agent'}
          </Button>
          <Button variant="secondary" size="sm" className="flex-1" onClick={() => copy('html')} title="Copies the frame as a standalone HTML page: the same elements, styles and filters it is drawn with here">
            {copied === 'html' ? <Check /> : <Code />} {copied === 'html' ? 'Copied' : 'HTML'}
          </Button>
        </div>
        <Input value={f.name} onChange={(e) => set({ name: e.target.value }, 'name')} className="h-8 border-0! shadow-none! ring-0! outline-none! bg-accent/60! text-xs" />
        <div className="flex gap-2">
          <Num label="X" value={f.x} onChange={(x) => set({ x }, 'fx')} />
          <Num label="Y" value={f.y} onChange={(y) => set({ y }, 'fy')} />
        </div>
        <div className="flex gap-2">
          <Num label="W" value={f.w} onChange={(w) => set({ w: Math.max(16, w) }, 'fw')} />
          <Num label="H" value={f.h} onChange={(h) => set({ h: Math.max(16, h) }, 'fh')} />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="sm" className="w-full justify-between px-2.5 text-xs font-normal">
              <span className="truncate">{SIZES.flatMap((g) => g.items).find((p) => p.w === f.w && p.h === f.h)?.name ?? 'Size presets'}</span>
              <CaretDown className="size-3 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-[70vh] w-64 overflow-y-auto">
            {SIZES.map((g, i) => (
              <div key={g.group}>
                {i > 0 && <DropdownMenuSeparator />}
                <DropdownMenuLabel className="text-[11px] tracking-wide text-muted-foreground uppercase">{g.group}</DropdownMenuLabel>
                {g.items.map((p) => (
                  <DropdownMenuItem key={p.name} className="justify-between gap-3 text-xs" onClick={() => set({ w: p.w, h: p.h }, 'size' + p.name)}>
                    <span className="truncate">{p.name}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">{p.w}×{p.h}</span>
                  </DropdownMenuItem>
                ))}
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </Section>
      <Section title="Background">
        <Dials>
          <ColorControl label="Color" value={f.bg} onChange={(bg) => set({ bg }, 'bg')} />
          <Slider label="Grain" value={f.grain} min={0} max={0.6} step={0.01} onChange={(grain) => set({ grain }, 'grain')} />
          {f.image && <Slider label="Image dim" value={f.imageDim} min={0} max={1} step={0.01} onChange={(imageDim) => set({ imageDim }, 'dim')} />}
        </Dials>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" className="flex-1" asChild>
            <label>
              <ImagePlus /> {f.image ? 'Replace image' : 'Add image'}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => onImage(e.target.files?.[0])} />
            </label>
          </Button>
          {f.image && (
            <Button variant="secondary" size="icon-sm" aria-label="Remove image" onClick={() => set({ image: '' }, 'image-rm')}>
              <Trash2 />
            </Button>
          )}
        </div>
      </Section>
      <Section title="Grid">
        <Dials>
          <Toggle label="Show grid" checked={g.visible} onChange={(visible) => grid({ visible }, 'vis' + visible)} />
          <Toggle label="Snap to grid" checked={g.snap} onChange={(snap) => grid({ snap }, 'snap' + snap)} />
          <Slider label="Padding" value={g.pad ?? 0} min={0} max={40} step={0.5} unit="%" onChange={(pad) => grid({ pad, visible: true }, 'pad')} />
          <SelectControl
            label="Preset"
            value={Object.keys(GRID_PRESETS).find((k) => Object.entries(GRID_PRESETS[k]).every(([p, v]) => (p === 'pad' ? !!g.pad === !!v : g[p as keyof Grid] === v))) ?? 'Custom'}
            options={[...Object.keys(GRID_PRESETS), 'Custom']}
            onChange={(k) => GRID_PRESETS[k] && grid({ ...GRID_PRESETS[k], visible: true }, 'preset' + k)}
          />
          <Slider label="Columns" value={g.cols} min={0} max={24} step={1} onChange={(cols) => grid({ cols }, 'cols')} />
          <Slider label="Rows" value={g.rows} min={0} max={24} step={1} onChange={(rows) => grid({ rows }, 'rows')} />
          <Slider label="Margin" value={g.margin} min={0} max={Math.round(Math.min(f.w, f.h) / 2.5)} step={1} unit="px" onChange={(margin) => grid({ margin }, 'margin')} />
          <Slider label="Gutter" value={g.gutter} min={0} max={200} step={1} unit="px" onChange={(gutter) => grid({ gutter }, 'gutter')} />
          <Toggle label="Center lines" checked={g.center} onChange={(center) => grid({ center }, 'center' + center)} />
          <ColorControl label="Grid color" value={g.color} allowGradient={false} onChange={(color) => grid({ color }, 'color')} />
        </Dials>
      </Section>
    </>
  )
}

export function Inspector() {
  const layers = useStore((s) => s.layers)
  const selection = useStore((s) => s.selection)
  const frame = useStore((s) => s.frames.find((f) => f.id === s.selectedFrame))
  const picked = layers.filter((l) => selection.includes(l.id))
  // Show animated values as they are where edits land: the playhead when stopped, the amber write marker while
  // playing. So the panel holds still during playback and reads the value at the spot a keyframe would go.
  const beats = useClock((s) => (picked.some(hasMotion) ? (s.playing ? s.mark : s.beats) : 0))
  const selected = picked.map((l) => evaluate(l, beats))
  return (
    <div className="h-full overflow-y-auto">
      {selected.length ? (
        <TextInspector key={selected[0].id} layers={selected} />
      ) : frame ? (
        <FrameInspector key={frame.id} f={frame} />
      ) : null}
    </div>
  )
}
