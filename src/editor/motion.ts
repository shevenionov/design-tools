import { create } from 'zustand'
import type { Anim, AnimKey, Keyframe, TextLayer } from './types'

/**
 * Motion model. One global clock counts beats and never ends. Each layer may own a loop: a length in bars and
 * keyframes placed at a position 0..1 inside that loop. Because every loop is measured in bars of the same
 * tempo, loops of different lengths stay locked to each other, like clips in a loop-based sequencer.
 */
export const BEATS_PER_BAR = 4

/**
 * The running clock. `beats` only moves while playing; it is not saved with the document.
 * `secs` is the same moment in real seconds, which is what videos and GIFs follow: it keeps running smoothly
 * when the tempo changes instead of jumping.
 * `mark` is the write marker, in beats: while the clock runs, new keyframes land there instead of at the moving
 * playhead, so a value can be set on the fly at a chosen spot in the loop. It stays put until it is moved.
 */
export const useClock = create<{ beats: number; playing: boolean; mark: number; secs: number }>(() => ({ beats: 0, playing: false, mark: 0, secs: 0 }))

/** The moment edits are written to: the write marker while playing, the playhead when stopped. */
export const editBeats = () => {
  const c = useClock.getState()
  return c.playing ? c.mark : c.beats
}

export const ANIMATABLE: { key: AnimKey; label: string; step: number }[] = [
  { key: 'x', label: 'X', step: 1 },
  { key: 'y', label: 'Y', step: 1 },
  { key: 'size', label: 'Size', step: 1 },
  { key: 'tracking', label: 'Tracking', step: 0.001 },
  { key: 'lineHeight', label: 'Line height', step: 0.01 },
  { key: 'stretch', label: 'Stretch', step: 0.01 },
  { key: 'skew', label: 'Slant', step: 0.1 },
  { key: 'rotation', label: 'Rotation', step: 0.1 },
  { key: 'color', label: 'Color', step: 1 },
  { key: 'opacity', label: 'Opacity', step: 0.01 },
  { key: 'blur', label: 'Soft blur', step: 0.1 },
  { key: 'blurX', label: 'Motion X', step: 0.1 },
  { key: 'blurY', label: 'Motion Y', step: 0.1 },
  { key: 'fade', label: 'Progressive blur', step: 0.1 },
  { key: 'fadeAngle', label: 'Progressive angle', step: 1 },
  { key: 'fadeStart', label: 'Sharp until', step: 1 },
  { key: 'fadeEnd', label: 'Blurred from', step: 1 },
  { key: 'chroma', label: 'Chromatic aberration', step: 0.1 },
  { key: 'halation', label: 'Halation', step: 0.01 },
  { key: 'halationSize', label: 'Halation size', step: 1 },
  { key: 'grain', label: 'Grain', step: 0.01 },
  { key: 'grainSize', label: 'Grain size', step: 0.1 },
  { key: 'p1', label: 'P1', step: 0.001 },
  { key: 'p2', label: 'P2', step: 0.001 },
  { key: 'p3', label: 'P3', step: 0.001 },
  { key: 'p4', label: 'P4', step: 0.001 },
  { key: 'p5', label: 'P5', step: 0.001 },
  { key: 'p6', label: 'P6', step: 0.001 },
  { key: 'p7', label: 'P7', step: 0.001 },
  { key: 'p8', label: 'P8', step: 0.001 },
  { key: 'burst', label: 'Burst', step: 0.01 },
  { key: 'rays', label: 'Rays', step: 1 },
  { key: 'rayWidth', label: 'Ray width', step: 0.01 },
  { key: 'dashes', label: 'Dashes', step: 0.01 },
  { key: 'core', label: 'Core', step: 0.01 },
  { key: 'glow', label: 'Glow', step: 0.01 },
  { key: 'aberration', label: 'Fringe', step: 0.01 },
  { key: 'spin', label: 'Spin', step: 0.001 },
  { key: 'twist', label: 'Twist', step: 0.01 },
  { key: 'flow', label: 'Flow', step: 0.01 },
]

export const BAR_OPTIONS = [0.25, 0.5, 1, 2, 3, 4, 5, 6, 7, 8, 16]
export const barLabel = (b: number) => (b === 0.25 ? '¼ bar' : b === 0.5 ? '½ bar' : b === 1 ? '1 bar' : `${b} bars`)

export const newAnim = (): Anim => ({ bars: 1, offset: 0, ease: 'smooth', tracks: {} })
export const hasMotion = (l: TextLayer) => !!l.anim && Object.keys(l.anim.tracks).length > 0

const mod = (a: number, n: number) => ((a % n) + n) % n

/** Where the layer's loop is right now, 0..1. */
export function phaseOf(anim: Anim, beats: number) {
  return mod((beats - anim.offset) / (anim.bars * BEATS_PER_BAR), 1)
}

/** Keyframes closer together than this count as the same moment. */
export const SAME = 0.004

/** Values a layer falls back to for properties it has never had set. */
const DEFAULTS: Partial<Record<AnimKey, number>> = {
  grain: 0, grainSize: 1.2, chroma: 0, halation: 0, halationSize: 24, p1: 0.5, p2: 0.5, p3: 0.5, p4: 0.5, p5: 0.5, p6: 0.5, p7: 0.5, p8: 0.5, rays: 28, rayWidth: 1, burst: 1.1, dashes: 0.8, core: 0.08, glow: 0.6, aberration: 0.3, spin: 0, twist: 0, flow: 1,
}
/** The layer's current value of an animatable property. */
export const valueOf = (l: TextLayer, k: AnimKey) => (l[k] ?? DEFAULTS[k] ?? 0) as number | string

function rgb(hex: string) {
  let h = hex.trim().replace('#', '')
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('')
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return null
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
/** Blends two hex colours; falls back to the first when either can't be read. */
function mixColor(a: string, b: string, u: number) {
  const x = rgb(a)
  const y = rgb(b)
  if (!x || !y) return a
  return '#' + x.map((c, i) => Math.round(c + (y[i] - c) * u).toString(16).padStart(2, '0')).join('')
}

/** Value of one track at loop position p. The loop is seamless: after the last keyframe it heads for the first. */
export function sample(kfs: Keyframe[], p: number, ease: Anim['ease']) {
  if (!kfs.length) return undefined
  if (kfs.length === 1) return kfs[0].v
  let i = kfs.findIndex((k) => k.t > p)
  if (i === -1) i = kfs.length
  const prev = i === 0 ? { t: kfs[kfs.length - 1].t - 1, v: kfs[kfs.length - 1].v } : kfs[i - 1]
  const next = i === kfs.length ? { t: kfs[0].t + 1, v: kfs[0].v } : kfs[i]
  if (ease === 'hold') return prev.v
  let u = (p - prev.t) / (next.t - prev.t || 1)
  if (ease === 'smooth') u = u * u * (3 - 2 * u)
  if (typeof prev.v === 'string' || typeof next.v === 'string') return mixColor(String(prev.v), String(next.v), u)
  return prev.v + (next.v - prev.v) * u
}

/** Clock time as a layer with a dropped frame rate sees it: held still until its next frame is due. */
export const stepSecs = (secs: number, fps?: number) => (fps && fps > 0 ? Math.floor(secs * fps + 1e-6) / fps : secs)
export const stepBeats = (beats: number, fps: number | undefined, bpm: number) =>
  fps && fps > 0 ? Math.floor((beats * 60 * fps) / bpm + 1e-6) * (bpm / (60 * fps)) : beats

/** The layer as it looks at this moment. Returns the same object when nothing on it is animated. */
export function evaluate(l: TextLayer, beats: number): TextLayer {
  if (!hasMotion(l)) return l
  const anim = l.anim!
  const p = phaseOf(anim, beats)
  const out = { ...l }
  for (const key of Object.keys(anim.tracks) as AnimKey[]) {
    const v = sample(anim.tracks[key]!, p, anim.ease)
    if (v !== undefined) (out as Record<string, unknown>)[key] = v
  }
  return out
}

/** Adds a keyframe at loop position t, or replaces the one already there. */
export function upsert(kfs: Keyframe[], t: number, v: number | string): Keyframe[] {
  const rest = kfs.filter((k) => Math.abs(k.t - t) >= SAME)
  return [...rest, { t, v }].sort((a, b) => a.t - b.t)
}

/**
 * Applies an edit made to the layer as shown. Properties that have a track get a keyframe at the playhead;
 * everything else changes the layer itself.
 */
export function writeShown(l: TextLayer, patch: Partial<TextLayer>, beats: number): TextLayer {
  if (!hasMotion(l)) return { ...l, ...patch }
  const anim = l.anim!
  const p = phaseOf(anim, beats)
  const base: Partial<TextLayer> = {}
  let tracks = anim.tracks
  for (const [k, v] of Object.entries(patch) as [keyof TextLayer, unknown][]) {
    const kfs = anim.tracks[k as AnimKey]
    if (kfs && (typeof v === 'number' || k === 'color')) tracks = { ...tracks, [k]: upsert(tracks[k as AnimKey] ?? kfs, p, v as number | string) }
    else (base as Record<string, unknown>)[k] = v
  }
  const next = { ...l, ...base }
  // A patch that replaces `anim` itself (undo of motion, paste) wins over keyframe writes.
  if (!('anim' in patch) && tracks !== anim.tracks) next.anim = { ...anim, tracks }
  return next
}

/** The keys on which two versions of a layer differ. */
export function changed(a: TextLayer, b: TextLayer): Partial<TextLayer> {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(b) as (keyof TextLayer)[]) if (a[k] !== b[k]) out[k] = b[k]
  return out as Partial<TextLayer>
}
