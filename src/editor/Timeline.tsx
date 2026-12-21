import { CaretDown, Diamond, Trash, X } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { dragPointer } from './geometry'
import { dropMedia, isMediaFile } from './media'
import { ANIMATABLE, BAR_OPTIONS, BEATS_PER_BAR, SAME, barLabel, editBeats, evaluate, hasMotion, newAnim, phaseOf, upsert, useClock, valueOf } from './motion'
import { regroup, uid, useStore } from './store'
import { seek, setMark } from './transport'
import type { Anim, AnimKey, Keyframe, TextLayer } from './types'

const EASES: [Anim['ease'], string][] = [['smooth', 'Smooth'], ['linear', 'Linear'], ['hold', 'Hold']]
const LABELS = 152

/** Timeline grid: how many steps a bar is divided into, 0 for no snapping. Shared by every layer's timeline. */
const GRIDS: [number, string][] = [[4, '1/4'], [8, '1/8'], [12, '1/8 triplet'], [16, '1/16'], [24, '1/16 triplet'], [32, '1/32'], [64, '1/64'], [0, 'Off']]
const useGrid = create<{ div: number }>(() => ({ div: Number(localStorage.getItem('title-designer:grid') ?? 16) || 0 }))

const fmt = (v: number | string, step: number) => (typeof v === 'string' ? v : step >= 1 ? String(Math.round(v)) : v.toFixed(step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3))

/** Copied keyframes: each keeps its property, value and distance (in loop fractions) after the earliest one. */
let clip: { k: AnimKey; dt: number; v: number | string }[] = []

/** Copied layers, and which kind of thing was copied last, so ⌘V knows whether to paste layers or keyframes. */
let layerClip: TextLayer[] = []
let lastCopy: 'layers' | 'keys' | null = null

function copyLayers() {
  const st = useStore.getState()
  const picked = st.layers.filter((l) => st.selection.includes(l.id))
  if (!picked.length) return false
  layerClip = picked
  lastCopy = 'layers'
  navigator.clipboard?.writeText('Design Tools layers').catch(() => {})
  return true
}

/**
 * Pastes the copied layers at the same position into the selected frame, or the frame of the selected layer,
 * or failing that their own. Pasted back into the frame they came from, they are nudged so the copy is visible.
 */
function pasteLayers() {
  const st = useStore.getState()
  if (!layerClip.length) return false
  const target = st.selectedFrame ?? st.layers.find((l) => l.id === st.selection[0])?.frameId
  st.touch('paste-layers' + uid())
  const copies = regroup(layerClip.map((l) => {
    const frameId = target ?? l.frameId
    const d = frameId === l.frameId ? 40 : 0
    return { ...l, id: uid(), frameId, x: l.x + d, y: l.y + d }
  }))
  useStore.setState((s) => ({ layers: [...s.layers, ...copies], selection: copies.map((c) => c.id), selectedFrame: null, frameSelection: [] }))
  return true
}

/** Pastes the copied keyframes onto the selected layers, the earliest one landing where edits are written. */
function pasteKeys() {
  const st = useStore.getState()
  if (!clip.length || !st.selection.length) return false
  const key = 'kf-paste' + uid()
  for (const id of st.selection) {
    st.setAnim(id, (a = newAnim()) => {
      const p = phaseOf(a, editBeats())
      const tracks = { ...a.tracks }
      // anything that runs past the end of the loop wraps round to its start
      for (const c of clip) tracks[c.k] = upsert(tracks[c.k] ?? [], (((p + c.dt) % 1) + 1) % 1, c.v)
      return { ...a, tracks }
    }, key)
  }
  return true
}

function Panel({ layer }: { layer: TextLayer }) {
  const anim = layer.anim
  const beats = useClock((s) => s.beats)
  const playing = useClock((s) => s.playing)
  useClock((s) => s.mark)
  const shown = evaluate(layer, beats)
  const area = useRef<HTMLDivElement>(null)
  const loop = anim ?? newAnim()
  const p = phaseOf(loop, beats)
  // where new keyframes land: the write marker while playing, the playhead when stopped
  const w = phaseOf(loop, editBeats())
  const atMark = evaluate(layer, editBeats())
  const total = loop.bars * BEATS_PER_BAR
  const div = useGrid((g) => g.div)
  // snapping steps across the whole loop; with the grid off, positions are free
  const steps = loop.bars * (div || 16)
  const tracks = (Object.keys(loop.tracks) as AnimKey[]).filter((k) => loop.tracks[k])
  const setAnim = (fn: (a: Anim) => Anim | undefined, key: string) =>
    useStore.getState().setAnim(layer.id, (a) => fn(a ?? newAnim()), key)

  /** Loop position under the pointer, snapped to sixteenth notes unless Alt is held. */
  const at = (clientX: number, alt: boolean) => {
    const free = alt || !div
    const r = area.current!.getBoundingClientRect()
    const t = Math.max(0, Math.min(1, (clientX - r.left) / r.width))
    return Math.min(free ? 0.999 : (steps - 1) / steps, free ? t : Math.round(t * steps) / steps)
  }
  /** Moves the playhead inside the current pass of this layer's loop. */
  const scrubTo = (t: number) => {
    // While the clock runs, clicking or dragging places the write marker and leaves time alone.
    if (useClock.getState().playing) return setMark(loop.offset + t * total)
    const now = useClock.getState().beats
    seek(now - phaseOf(loop, now) * total + t * total)
  }
  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    scrubTo(at(e.clientX, e.altKey))
    dragPointer(e, (_dx, _dy, ev) => scrubTo(at(ev.clientX, ev.altKey)))
  }

  const setTrack = (k: AnimKey, kfs: Keyframe[] | undefined, key: string) =>
    setAnim((a) => {
      const next = { ...a.tracks }
      if (kfs && kfs.length) next[k] = kfs
      else delete next[k]
      return { ...a, tracks: next }
    }, key)

  // Selected keyframes, as "property:index". Cleared whenever the tracks change shape under it.
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [box, setBox] = useState<{ l: number; t: number; w: number; h: number } | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const sid = (k: AnimKey, i: number) => `${k}:${i}`

  const removeSelected = () => {
    if (!sel.size) return
    setAnim((a) => {
      const next: Anim['tracks'] = {}
      for (const k of Object.keys(a.tracks) as AnimKey[]) {
        const left = a.tracks[k]!.filter((_, i) => !sel.has(sid(k, i)))
        if (left.length) next[k] = left
      }
      return { ...a, tracks: next }
    }, 'kf-del' + uid())
    setSel(new Set())
  }
  const copySelected = () => {
    const picked = (Object.keys(loop.tracks) as AnimKey[]).flatMap((k) =>
      loop.tracks[k]!.flatMap((f, i) => (sel.has(sid(k, i)) ? [{ k, t: f.t, v: f.v }] : [])),
    )
    if (!picked.length) return
    const first = Math.min(...picked.map((f) => f.t))
    clip = picked.map((f) => ({ k: f.k, dt: f.t - first, v: f.v }))
    lastCopy = 'keys'
    // Mark the system clipboard too, so older SVG code or an image on it doesn't get pasted instead.
    navigator.clipboard?.writeText('Design Tools keyframes').catch(() => {})
  }
  // Delete removes the selected keyframes, not the layer; a press anywhere outside the timeline drops the selection.
  const live = useRef({ sel, removeSelected, copySelected })
  live.current = { sel, removeSelected, copySelected }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!live.current.sel.size || (e.target as HTMLElement).closest?.('input, textarea, [contenteditable]')) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        e.stopImmediatePropagation()
        live.current.removeSelected()
      } else if (e.key === 'Escape') setSel(new Set())
      else if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 'c' || e.key === 'x')) {
        e.preventDefault()
        e.stopImmediatePropagation()
        live.current.copySelected()
        if (e.key === 'x') live.current.removeSelected()
      }
    }
    const down = (e: PointerEvent) => {
      if (live.current.sel.size && !root.current?.contains(e.target as Node)) setSel(new Set())
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', down, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointerdown', down, true)
    }
  }, [])

  /** Dragging a keyframe moves every selected one by the same amount. */
  const dragKey = (e: React.PointerEvent, k: AnimKey, i: number) => {
    if (e.button !== 0) return
    e.stopPropagation()
    if (e.shiftKey) {
      const next = new Set(sel)
      if (!next.delete(sid(k, i))) next.add(sid(k, i))
      return setSel(next)
    }
    const picked = sel.has(sid(k, i)) ? sel : new Set([sid(k, i)])
    if (picked !== sel) setSel(picked)
    const orig = loop.tracks
    const grabbed = orig[k]![i].t
    const all = (Object.keys(orig) as AnimKey[]).flatMap((tk) => orig[tk]!.filter((_, j) => picked.has(sid(tk, j))).map((f) => f.t))
    const lo = -Math.min(...all)
    const key = 'kf-move' + uid()
    dragPointer(
      e,
      (_dx, _dy, ev) => {
        const hi = (ev.altKey || !div ? 0.999 : (steps - 1) / steps) - Math.max(...all)
        const dt = Math.max(lo, Math.min(hi, at(ev.clientX, ev.altKey) - grabbed))
        const tracks: Anim['tracks'] = {}
        const nextSel = new Set<string>()
        for (const tk of Object.keys(orig) as AnimKey[]) {
          const moved = orig[tk]!.filter((_, j) => picked.has(sid(tk, j))).map((f) => ({ t: f.t + dt, v: f.v }))
          let kfs = orig[tk]!.filter((_, j) => !picked.has(sid(tk, j)))
          for (const m of moved) kfs = upsert(kfs, m.t, m.v)
          tracks[tk] = kfs
          for (const m of moved) {
            const at2 = kfs.findIndex((f) => Math.abs(f.t - m.t) < SAME)
            if (at2 >= 0) nextSel.add(sid(tk, at2))
          }
        }
        setAnim((a) => ({ ...a, tracks }), key)
        setSel(nextSel)
      },
      (moved) => {
        if (!moved && picked.size === 1) scrubTo(grabbed)
      },
    )
  }

  /** Press on an empty part of a row: a click moves the playhead, a drag draws a marquee that selects keyframes. */
  const rowDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const add = e.shiftKey ? sel : new Set<string>()
    const sx = e.clientX
    const sy = e.clientY
    dragPointer(
      e,
      (dx, dy) => {
        const l = Math.min(sx, sx + dx)
        const t = Math.min(sy, sy + dy)
        const w = Math.abs(dx)
        const h = Math.abs(dy)
        setBox({ l, t, w, h })
        const hit = new Set(add)
        root.current?.querySelectorAll<HTMLElement>('[data-kf]').forEach((el) => {
          const r = el.getBoundingClientRect()
          const cx = r.left + r.width / 2
          const cy = r.top + r.height / 2
          if (cx >= l && cx <= l + w && cy >= t && cy <= t + h) hit.add(el.dataset.kf!)
        })
        setSel(hit)
      },
      (moved) => {
        setBox(null)
        if (moved) return
        setSel(new Set())
        scrubTo(at(sx, e.altKey))
      },
    )
  }

  // Grid lines: one per step, with beats and bars drawn stronger. Too fine to draw, it falls back to beats.
  const per = div && loop.bars * div <= 256 ? div : BEATS_PER_BAR
  const count = Math.round(loop.bars * per)
  const ticks = Array.from({ length: count + 1 }, (_, i) => i)
  const isBar = (i: number) => i % per === 0
  const isBeat = (i: number) => (i * BEATS_PER_BAR) % per === 0

  return (
    <div ref={root} className="shrink-0 border-t bg-background text-xs">
      {box && (
        <div
          className="pointer-events-none fixed z-50 border border-sky-400 bg-sky-400/15"
          style={{ left: box.l, top: box.t, width: box.w, height: box.h }}
        />
      )}
      <div className="flex h-9 items-center gap-1 border-b px-2">
        <span className="mr-1 max-w-40 truncate text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Motion · {layer.code ? 'Code' : layer.light ? 'Light' : layer.media ? layer.media.name : layer.block ? 'Fill' : layer.graphic ? 'Graphic' : layer.text.replace(/\n/g, ' ') || 'Empty'}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" title="Loop length, in bars of the global tempo">
              Loop {barLabel(loop.bars)} <CaretDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-28">
            <DropdownMenuRadioGroup value={String(loop.bars)} onValueChange={(v) => setAnim((a) => ({ ...a, bars: Number(v) }), 'bars' + v)}>
              {BAR_OPTIONS.map((b) => (
                <DropdownMenuRadioItem key={b} value={String(b)} className="text-xs">{barLabel(b)}</DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" title="How values travel between keyframes">
              {EASES.find(([e]) => e === loop.ease)?.[1]} <CaretDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-28">
            <DropdownMenuRadioGroup value={loop.ease} onValueChange={(v) => setAnim((a) => ({ ...a, ease: v as Anim['ease'] }), 'ease' + v)}>
              {EASES.map(([e, label]) => (
                <DropdownMenuRadioItem key={e} value={e} className="text-xs">{label}</DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <label className="flex h-7 items-center gap-1 rounded-md px-2 text-muted-foreground" title="Beats to wait before this loop starts, to stagger it against others">
          Offset
          <input
            type="number" step={0.25} value={loop.offset}
            onChange={(e) => setAnim((a) => ({ ...a, offset: Number(e.target.value) || 0 }), 'offset')}
            onKeyDown={(e) => e.stopPropagation()}
            className="w-12 rounded bg-accent/60 px-1 py-0.5 text-right text-foreground tabular-nums outline-none select-text"
          />
          beats
        </label>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" title="Grid that the playhead and keyframes snap to. Hold Alt to ignore it.">
              Grid {GRIDS.find(([d]) => d === div)?.[1] ?? div} <CaretDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-32">
            <DropdownMenuRadioGroup
              value={String(div)}
              onValueChange={(v) => {
                localStorage.setItem('title-designer:grid', v)
                useGrid.setState({ div: Number(v) })
              }}
            >
              {GRIDS.map(([d, label]) => (
                <DropdownMenuRadioItem key={d} value={String(d)} className="text-xs">{label}</DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="flex-1" />
        <Button
          variant="ghost" size="icon-sm" className="size-7" aria-label="Remove animation" title="Remove all animation from this layer"
          onClick={() => useStore.getState().setAnim(layer.id, () => undefined, 'anim-rm' + uid())}
        >
          <Trash className="size-3.5" />
        </Button>
      </div>

      {(
        <div className="relative max-h-52 overflow-y-auto">
          {/* ruler */}
          <div className="flex h-5 border-b">
            <div style={{ width: LABELS }} className="shrink-0" />
            <div ref={area} className="relative flex-1 cursor-ew-resize" onPointerDown={scrub}>
              {ticks.map((i) => (
                <div key={i} className="absolute top-0 bottom-0" style={{ left: `${(i / count) * 100}%` }}>
                  <div className={cn('absolute bottom-0 w-px', isBar(i) ? 'top-0 bg-foreground/40' : isBeat(i) ? 'top-1.5 bg-foreground/25' : 'top-3 bg-foreground/15')} />
                  {i < count && isBar(i) && (
                    <span className="absolute top-0.5 left-1 text-[9px] leading-none text-muted-foreground">{i / per + 1}</span>
                  )}
                </div>
              ))}
            </div>
            <div className="w-3 shrink-0" />
          </div>
          {tracks.map((k) => {
            const meta = ANIMATABLE.find((a) => a.key === k)!
            const kfs = loop.tracks[k]!
            const here = kfs.findIndex((f) => Math.abs(f.t - w) < SAME)
            return (
              <div key={k} className="flex h-6 items-center border-b border-border/50">
                <div style={{ width: LABELS }} className="flex shrink-0 items-center gap-1 pr-1 pl-2">
                  <button
                    type="button" title={here >= 0 ? 'Remove the keyframe at the playhead' : 'Add a keyframe at the playhead'}
                    aria-label={here >= 0 ? `Remove ${meta.label} keyframe at playhead` : `Add ${meta.label} keyframe at playhead`}
                    onClick={() =>
                      setTrack(k, here >= 0 ? kfs.filter((_, j) => j !== here) : upsert(kfs, w, valueOf(atMark, k)), 'kf-toggle' + uid())
                    }
                    className={cn('flex size-4 cursor-pointer items-center justify-center', here >= 0 ? 'text-sky-400' : 'text-muted-foreground hover:text-foreground')}
                  >
                    <Diamond weight={here >= 0 ? 'fill' : 'regular'} className="size-3" />
                  </button>
                  <span className="min-w-0 flex-1 truncate">{meta.label}</span>
                  <span className="text-muted-foreground tabular-nums">{fmt(valueOf(shown, k), meta.step)}</span>
                  <button
                    type="button" title={`Stop animating ${meta.label}`} aria-label={`Stop animating ${meta.label}`}
                    onClick={() => setTrack(k, undefined, 'track-rm' + k)}
                    className="flex size-4 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3" />
                  </button>
                </div>
                <div className="relative h-full flex-1" onPointerDown={rowDown}>
                  {ticks.map((i) => (
                    <div
                      key={i} className={cn('absolute top-0 bottom-0 w-px', isBar(i) ? 'bg-foreground/20' : isBeat(i) ? 'bg-foreground/10' : 'bg-foreground/[0.04]')}
                      style={{ left: `${(i / count) * 100}%` }}
                    />
                  ))}
                  {kfs.map((f, i) => (
                    <div
                      key={i} role="button" data-kf={sid(k, i)} aria-pressed={sel.has(sid(k, i))}
                      aria-label={`${meta.label} keyframe, value ${fmt(f.v, meta.step)}`}
                      title={`${fmt(f.v, meta.step)} · drag to move, Shift-click to add to the selection, double-click to delete`}
                      onPointerDown={(e) => dragKey(e, k, i)}
                      onDoubleClick={(e) => {
                        e.stopPropagation()
                        setTrack(k, kfs.filter((_, j) => j !== i), 'kf-del' + uid())
                      }}
                      className={cn(
                        'absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-grab rounded-[2px]',
                        sel.has(sid(k, i)) ? 'bg-sky-400 ring-2 ring-sky-400/40' : i === here ? 'bg-sky-400' : 'bg-foreground/80 hover:bg-foreground',
                      )}
                      style={{ left: `${f.t * 100}%` }}
                    />
                  ))}
                </div>
                <div className="w-3 shrink-0" />
              </div>
            )
          })}
          {/* playhead */}
          <div className="pointer-events-none absolute top-0 bottom-0" style={{ left: LABELS, right: 12 }}>
            <div className="absolute top-0 bottom-0 w-px bg-sky-400" style={{ left: `${p * 100}%` }} />
            {playing && (
              <div className="absolute top-0 bottom-0 w-px bg-amber-400/80" style={{ left: `${w * 100}%` }} title="Write marker: new keyframes land here. Click the timeline to move it.">
                <div className="absolute top-0 left-1/2 size-2 -translate-x-1/2 rotate-45 bg-amber-400" />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** A layer's own loop: its length in bars, and keyframes for each animated property. Shown for a single selected, animated layer. */
export function Timeline() {
  const layer = useStore((s) => (s.selection.length === 1 ? s.layers.find((l) => l.id === s.selection[0]) : undefined))
  // ⌘V: SVG code or image files on the clipboard become a layer; otherwise copied keyframes go onto the
  // selection, even a layer with no animation yet (which has no timeline).
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, [contenteditable]')) return
      const text = e.clipboardData?.getData('text/plain').trim() ?? ''
      const files = [...(e.clipboardData?.files ?? [])].filter(isMediaFile)
      // SVG source, with or without an XML declaration, doctype or comments in front
      if (/^(<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[\s\S]*?>|\s)*<svg[\s>]/i.test(text) && /<\/svg>\s*$/i.test(text)) {
        files.push(new File([text], 'Pasted.svg', { type: 'image/svg+xml' }))
      }
      const vr = document.getElementById('viewport')?.getBoundingClientRect()
      if (files.length && vr && !text.startsWith('Design Tools ')) {
        e.preventDefault()
        dropMedia(files, vr.left + vr.width / 2, vr.top + vr.height / 2).then((failed) => {
          if (failed.length) window.alert(`Could not add: ${failed.join(', ')}.`)
        })
      } else if (lastCopy === 'layers' ? pasteLayers() : pasteKeys()) e.preventDefault()
    }
    // ⌘C / ⌘X on selected layers. Selected keyframes are handled first by the timeline and never reach this.
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || (e.key !== 'c' && e.key !== 'x')) return
      if ((e.target as HTMLElement).closest?.('input, textarea, [contenteditable]') || getSelection()?.toString()) return
      if (!copyLayers()) return
      e.preventDefault()
      if (e.key === 'x') useStore.getState().removeSelected()
    }
    window.addEventListener('paste', paste)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('paste', paste)
      window.removeEventListener('keydown', key)
    }
  }, [])
  return layer && hasMotion(layer) ? <Panel key={layer.id} layer={layer} /> : null
}
