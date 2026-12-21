import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { demoDoc } from './demo'
import { frameOf, layerBox } from './geometry'
import { changed, editBeats, evaluate, useClock, writeShown } from './motion'
import type { Anim, Block, Doc, Frame, Grid, Guides, TextLayer, Tool, View } from './types'

export const uid = () => Math.random().toString(36).slice(2, 10)

export const defaultGrid = (): Grid => ({
  visible: false, snap: true, cols: 12, rows: 0, margin: 96, gutter: 24, center: true, color: '#ffe652',
})

export const makeFrame = (p: Partial<Frame> = {}): Frame => ({
  id: uid(), name: 'Frame', x: 0, y: 0, w: 1920, h: 1080, bg: '#000000', image: '', imageDim: 0, grain: 0.12,
  grid: defaultGrid(), ...p,
})

export const makeLayer = (p: Partial<TextLayer> & { frameId: string }): TextLayer => ({
  id: uid(), text: 'TITLE', x: 0, y: 0, align: 'left', family: 'Archivo Black', source: 'g', weight: 400,
  italic: false, size: 160, tracking: 0, lineHeight: 1, uppercase: false, color: '#ffffff', opacity: 1, rotation: 0,
  stretch: 1, skew: 0, blur: 0, blurX: 0, blurY: 0, fade: 0, fadeAngle: 90, fadeStart: 30, fadeEnd: 80, visible: true,
  ...p,
})

export const defaultBlock = (p: Partial<Block> = {}): Block => ({
  w: 900, h: 160, mode: 'specs', seed: 7, symbol: 'Square', density: 0.6, roleScale: 0.6, gap: 0.9, justify: true, ...p,
})

interface State extends Doc {
  view: View
  tool: Tool
  selection: string[]
  selectedFrame: string | null
  /** Every selected frame. `selectedFrame` is the first of them, the one the panel edits. */
  frameSelection: string[]
  editing: string | null
  guides: Guides | null
  favs: string[]
  past: Doc[]
  future: Doc[]
  /** tempo of the motion clock */
  bpm: number
  setBpm: (bpm: number) => void

  setTool: (t: Tool) => void
  setView: (v: Partial<View>) => void
  setGuides: (g: Guides | null) => void
  select: (ids: string[], frameId?: string | null) => void
  selectFrame: (id: string | null) => void
  selectFrames: (ids: string[]) => void
  setEditing: (id: string | null) => void
  /** Record an undo step. Calls sharing a key within a short window collapse into one step. */
  touch: (key: string) => void
  updateLayers: (ids: string[], patch: Partial<TextLayer>, key?: string) => void
  setLayers: (fn: (l: TextLayer) => TextLayer, key: string) => void
  /** Replaces a layer's motion loop; returning undefined removes it. */
  setAnim: (id: string, fn: (a: Anim | undefined, l: TextLayer) => Anim | undefined, key: string) => void
  updateFrame: (id: string, patch: Partial<Frame>, key?: string) => void
  updateGrid: (id: string, patch: Partial<Grid>, key?: string) => void
  addFrame: (p?: Partial<Frame>) => Frame
  addLayer: (p: Partial<TextLayer> & { frameId: string }) => TextLayer
  removeSelected: () => void
  groupSelected: () => void
  ungroupSelected: () => void
  duplicateSelected: () => void
  /** Moves layers into another frame ('' for the open canvas) without moving them on screen, and puts them on top there. */
  reparent: (ids: string[], frameId: string, key: string) => void
  /**
   * For ⌥-drag: leaves a copy of the given layers, or of a frame with its layers, where they are now, underneath
   * the originals. The originals then carry on being dragged, in the same undo step when `key` matches the drag's.
   */
  leaveCopy: (target: { layers: string[] } | { frame: string }, key: string) => void
  reorder: (id: string, dir: 1 | -1) => void
  toggleFav: (key: string) => void
  loadDoc: (d: Doc) => void
  undo: () => void
  redo: () => void
}

/** The selected frames: the whole set, or just the one when only `selectedFrame` was set. */
const picked = (s: { selectedFrame: string | null; frameSelection: string[] }) =>
  s.frameSelection.length ? s.frameSelection : s.selectedFrame ? [s.selectedFrame] : []

/** Result of the latest autosave to localStorage, shown in the top bar. */
export const useSaveStatus = create<{ ok: boolean; at: number }>(() => ({ ok: true, at: 0 }))

/** Which padding guide each layer rests on: x/y are +1 for the left/top guide, -1 for the right/bottom one, 0 for none. */
type Pins = Map<string, { x: number; y: number }>
let pins: Pins = new Map()
let pinPad = -1
let pinAt = 0

/**
 * Finds the layers whose edges sit on a padding guide. Measured from the canvas once when a padding change
 * starts, then reused while the slider keeps moving, so layers stay attached through the whole drag.
 */
function pinned(s: { frames: Frame[]; layers: TextLayer[]; view: View }, pad: number): Pins {
  if (pinPad === pad && Date.now() - pinAt < 1500) return pins
  pins = new Map()
  for (const l of s.layers) {
    const f = s.frames.find((x) => x.id === l.frameId)
    const b = f && layerBox(l.id, s.view.zoom)
    if (!f || !b) continue
    const px = (f.w * pad) / 100
    const py = (f.h * pad) / 100
    const near = (a: number, v: number) => Math.abs(a - v) < 1.5
    const x = near(b.l, px) ? 1 : near(b.r, f.w - px) ? -1 : 0
    const y = near(b.t, py) ? 1 : near(b.b, f.h - py) ? -1 : 0
    if (x || y) pins.set(l.id, { x, y })
  }
  return pins
}

let lastKey = ''
let lastT = 0
const snap = (s: Doc): Doc => ({ frames: s.frames, layers: s.layers })

/** The given layers plus everyone grouped with them, in the order they were asked for. */
export function withGroups(layers: TextLayer[], ids: string[]) {
  const groups = new Set(layers.filter((l) => l.group && ids.includes(l.id)).map((l) => l.group))
  if (!groups.size) return ids
  return [...new Set([...ids, ...layers.filter((l) => l.group && groups.has(l.group)).map((l) => l.id)])]
}

/** Copies of grouped layers form groups of their own instead of joining the originals'. */
export function regroup<T extends { group?: string }>(copies: T[]): T[] {
  const fresh = new Map<string, string>()
  return copies.map((c) => {
    if (!c.group) return c
    if (!fresh.has(c.group)) fresh.set(c.group, uid())
    return { ...c, group: fresh.get(c.group) }
  })
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...demoDoc(),
      view: { x: 80, y: 80, zoom: 0.3 },
      tool: 'select',
      selection: [],
      selectedFrame: null,
      frameSelection: [],
      editing: null,
      guides: null,
      favs: [],
      past: [],
      future: [],
      bpm: 120,
      setBpm: (bpm) => set({ bpm: Math.max(20, Math.min(300, Math.round(bpm))) }),

      setTool: (tool) => set({ tool }),
      setView: (v) => set((s) => ({ view: { ...s.view, ...v } })),
      setGuides: (guides) => set({ guides }),
      select: (selection, frameId = null) => set({ selection, selectedFrame: frameId, frameSelection: frameId ? [frameId] : [] }),
      selectFrame: (id) => set({ selectedFrame: id, frameSelection: id ? [id] : [], selection: [] }),
      selectFrames: (ids) => set({ selectedFrame: ids[0] ?? null, frameSelection: ids, selection: [] }),
      setEditing: (editing) => {
        // Fill blocks and micrographics are edited from the inspector, not in place.
        const target = editing && get().layers.find((l) => l.id === editing)
        if (target && (target.block || target.graphic || target.media || target.light || target.code)) return
        set({ editing })
      },

      touch: (key) => {
        const now = Date.now()
        if (key === lastKey && now - lastT < 800) {
          lastT = now
          return
        }
        lastKey = key
        lastT = now
        set((s) => ({ past: [...s.past.slice(-99), snap(s)], future: [] }))
      },
      updateLayers: (ids, patch, key) => {
        if (key) get().touch(key)
        // Edits are made to the layer as shown: animated properties get a keyframe at the playhead.
        const at = editBeats()
        set((s) => ({ layers: s.layers.map((l) => (ids.includes(l.id) ? writeShown(l, patch, at) : l)) }))
      },
      setLayers: (fn, key) => {
        get().touch(key)
        const beats = useClock.getState().beats
        set((s) => ({
          layers: s.layers.map((l) => {
            const shown = evaluate(l, beats)
            const next = fn(shown)
            return next === shown ? l : writeShown(l, changed(shown, next), editBeats())
          }),
        }))
      },
      setAnim: (id, fn, key) => {
        get().touch(key)
        set((s) => ({
          layers: s.layers.map((l) => {
            if (l.id !== id) return l
            const anim = fn(l.anim, l)
            const { anim: _old, ...rest } = l
            return anim ? { ...rest, anim } : rest
          }),
        }))
      },
      updateFrame: (id, patch, key) => {
        if (key) get().touch(key)
        set((s) => ({ frames: s.frames.map((f) => (f.id === id ? { ...f, ...patch } : f)) }))
      },
      updateGrid: (id, patch, key) => {
        if (key) get().touch(key)
        // One grid for the whole document: every frame takes the edited frame's grid.
        set((s) => {
          const src = s.frames.find((f) => f.id === id) ?? s.frames[0]
          if (!src) return s
          const grid = { ...src.grid, ...patch }
          const frames = s.frames.map((f) => ({ ...f, grid: { ...grid } }))
          const from = src.grid.pad ?? 0
          const to = grid.pad ?? 0
          if (!from || !to || from === to) return { frames }
          // Layers resting on a padding guide ride along with it.
          const pins = pinned(s, from)
          pinPad = to
          pinAt = Date.now()
          const layers = s.layers.map((l) => {
            const pin = pins.get(l.id)
            const f = pin && s.frames.find((x) => x.id === l.frameId)
            if (!pin || !f) return l
            const dx = ((to - from) / 100) * f.w * pin.x
            const dy = ((to - from) / 100) * f.h * pin.y
            return { ...l, x: Math.round((l.x + dx) * 100) / 100, y: Math.round((l.y + dy) * 100) / 100 }
          })
          return { frames, layers }
        })
      },
      addFrame: (p) => {
        get().touch('add-frame' + uid())
        const s = get()
        const right = s.frames.reduce((m, f) => Math.max(m, f.x + f.w), -120)
        const shared = s.frames[0] ? { grid: { ...s.frames[0].grid } } : {}
        const f = makeFrame({ name: `Frame ${s.frames.length + 1}`, x: right + 120, y: 0, ...shared, ...p })
        set({ frames: [...s.frames, f], selectedFrame: f.id, frameSelection: [f.id], selection: [] })
        return f
      },
      addLayer: (p) => {
        get().touch('add-layer' + uid())
        const l = makeLayer(p)
        set((s) => ({ layers: [...s.layers, l], selection: [l.id], selectedFrame: null, frameSelection: [] }))
        return l
      },
      removeSelected: () => {
        const s = get()
        if (s.selection.length) {
          s.touch('remove' + uid())
          set({ layers: s.layers.filter((l) => !s.selection.includes(l.id)), selection: [] })
        } else if (s.selectedFrame) {
          s.touch('remove' + uid())
          const gone = picked(s)
          set({
            frames: s.frames.filter((f) => !gone.includes(f.id)),
            layers: s.layers.filter((l) => !gone.includes(l.frameId)),
            selectedFrame: null,
            frameSelection: [],
          })
        }
      },
      groupSelected: () => {
        const s = get()
        const ids = withGroups(s.layers, s.selection)
        // a group lives in one frame: the one its frontmost layer is in
        const front = s.layers.findLast((l) => ids.includes(l.id))
        const members = s.layers.filter((l) => ids.includes(l.id) && l.frameId === front?.frameId)
        if (members.length < 2) return
        s.touch('group' + uid())
        const group = uid()
        // members are gathered where the frontmost one sits, in the frame it is in, so the group stacks as one
        const top = members[members.length - 1]
        const rest = s.layers.filter((l) => !members.includes(l) || l === top)
        const at = rest.indexOf(top)
        const moved = members.map((l) => ({ ...l, group }))
        set({ layers: [...rest.slice(0, at), ...moved, ...rest.slice(at + 1)], selection: members.map((l) => l.id) })
      },
      ungroupSelected: () => {
        const s = get()
        const ids = withGroups(s.layers, s.selection)
        if (!s.layers.some((l) => l.group && ids.includes(l.id))) return
        s.touch('ungroup' + uid())
        set({ layers: s.layers.map((l) => (l.group && ids.includes(l.id) ? { ...l, group: undefined } : l)), selection: ids })
      },
      duplicateSelected: () => {
        const s = get()
        if (s.selection.length) {
          s.touch('dup' + uid())
          const copies = regroup(
            s.layers.filter((l) => s.selection.includes(l.id)).map((l) => ({ ...l, id: uid(), x: l.x + 40, y: l.y + 40 })),
          )
          set({ layers: [...s.layers, ...copies], selection: copies.map((c) => c.id) })
        } else if (s.selectedFrame) {
          // each copy goes to the right of everything, in the order the originals sit, as one undo step
          s.touch('dup' + uid())
          const made: string[] = []
          for (const src of s.frames.filter((f) => picked(s).includes(f.id)).sort((a, b) => a.x - b.x)) {
            const right = get().frames.reduce((m, fr) => Math.max(m, fr.x + fr.w), 0)
            const f = { ...src, grid: { ...src.grid }, id: uid(), name: `${src.name} copy`, x: right + 120 }
            const copies = regroup(s.layers.filter((l) => l.frameId === src.id).map((l) => ({ ...l, id: uid(), frameId: f.id })))
            set((st) => ({ frames: [...st.frames, f], layers: [...st.layers, ...copies] }))
            made.push(f.id)
          }
          get().selectFrames(made)
        }
      },
      reparent: (ids, frameId, key) => {
        get().touch(key)
        set((s) => {
          const to = frameOf(s.frames, frameId)
          const moved: TextLayer[] = []
          const rest = s.layers.filter((l) => {
            if (!ids.includes(l.id) || l.frameId === to.id) return true
            const from = frameOf(s.frames, l.frameId)
            const dx = from.x - to.x
            const dy = from.y - to.y
            // keyframed positions are frame-relative too, so they shift with the layer
            const shift = (k: 'x' | 'y', d: number) => {
              const kfs = l.anim?.tracks[k]
              return kfs ? { [k]: kfs.map((f) => ({ ...f, v: (f.v as number) + d })) } : {}
            }
            const anim = l.anim && { ...l.anim, tracks: { ...l.anim.tracks, ...shift('x', dx), ...shift('y', dy) } }
            moved.push({ ...l, frameId: to.id, x: l.x + dx, y: l.y + dy, ...(anim && { anim }) })
            return false
          })
          return moved.length ? { layers: [...rest, ...moved] } : s
        })
      },
      leaveCopy: (target, key) => {
        get().touch(key)
        set((s) => {
          if ('layers' in target) {
            // the copy that stays behind takes the place of the original, so it is the one that gets a new group
            const fresh = new Map<string, string>()
            const left = (l: TextLayer) => {
              if (l.group && !fresh.has(l.group)) fresh.set(l.group, uid())
              return { ...l, id: uid(), ...(l.group && { group: fresh.get(l.group) }) }
            }
            return { layers: s.layers.flatMap((l) => (target.layers.includes(l.id) ? [left(l), l] : [l])) }
          }
          const src = s.frames.find((f) => f.id === target.frame)
          if (!src) return s
          const copy = { ...src, grid: { ...src.grid }, id: uid() }
          return {
            frames: s.frames.flatMap((f) => (f.id === src.id ? [copy, f] : [f])),
            layers: [...regroup(s.layers.filter((l) => l.frameId === src.id).map((l) => ({ ...l, id: uid(), frameId: copy.id }))), ...s.layers],
          }
        })
      },
      reorder: (id, dir) => {
        const s = get()
        const layer = s.layers.find((l) => l.id === id)
        if (!layer) return
        const sib = s.layers.filter((l) => l.frameId === layer.frameId)
        const other = sib[sib.indexOf(layer) + dir]
        if (!other) return
        s.touch('reorder' + uid())
        const layers = [...s.layers]
        const a = layers.indexOf(layer)
        const b = layers.indexOf(other)
        layers[a] = other
        layers[b] = layer
        set({ layers })
      },
      toggleFav: (key) => set((s) => ({ favs: s.favs.includes(key) ? s.favs.filter((k) => k !== key) : [...s.favs, key] })),
      loadDoc: (d) => {
        get().touch('load' + uid())
        set({ frames: d.frames, layers: d.layers, selection: [], selectedFrame: null, frameSelection: [], editing: null })
      },
      undo: () => {
        const s = get()
        const prev = s.past[s.past.length - 1]
        if (!prev) return
        lastKey = ''
        set({ ...prev, past: s.past.slice(0, -1), future: [snap(s), ...s.future], selection: [], editing: null })
      },
      redo: () => {
        const s = get()
        const next = s.future[0]
        if (!next) return
        lastKey = ''
        set({ ...next, past: [...s.past, snap(s)], future: s.future.slice(1), selection: [], editing: null })
      },
    }),
    {
      name: 'title-designer:v1',
      version: 1,
      // v1: the default grid colour changed from red to yellow; grids still on the old default follow it.
      migrate: (state) => {
        const st = state as { frames?: Frame[] }
        st.frames?.forEach((f) => { if (f.grid?.color === '#ff3b30') f.grid.color = '#ffe652' })
        return st
      },
      storage: createJSONStorage(() => ({
        getItem: (k) => localStorage.getItem(k),
        setItem: (k, v) => {
          try {
            localStorage.setItem(k, v)
            useSaveStatus.setState({ ok: true, at: Date.now() })
          } catch {
            // Quota exceeded (large background images): keep working in memory and say so.
            useSaveStatus.setState({ ok: false, at: Date.now() })
          }
        },
        removeItem: (k) => localStorage.removeItem(k),
      })),
      partialize: (s) => ({ frames: s.frames, layers: s.layers, view: s.view, favs: s.favs, bpm: s.bpm }),
    },
  ),
)
