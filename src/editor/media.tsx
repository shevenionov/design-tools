import { useEffect, useRef, useState } from 'react'
import { diskMediaIds, fetchMedia, saveMedia } from './disk'
import { stepSecs, useClock } from './motion'
import { uid, useStore } from './store'
import type { Media } from './types'

// Dropped images, GIFs and videos. The files themselves live in IndexedDB (they are far too big for the
// localStorage autosave); a layer only carries a reference and the file's natural size.

const DB = 'title-designer-media'
const STORE = 'files'

function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
async function putFile(id: string, file: Blob) {
  const d = await db()
  await new Promise<void>((res, rej) => {
    const t = d.transaction(STORE, 'readwrite')
    t.objectStore(STORE).put(file, id)
    t.oncomplete = () => res()
    t.onerror = () => rej(t.error)
  })
}
async function getFile(id: string): Promise<Blob | undefined> {
  const d = await db()
  return new Promise((res, rej) => {
    const r = d.transaction(STORE).objectStore(STORE).get(id)
    r.onsuccess = () => res(r.result as Blob | undefined)
    r.onerror = () => rej(r.error)
  })
}

type Loaded = { blob: Blob; url: string } | null
const cache = new Map<string, Promise<Loaded>>()
const load = (id: string) => {
  if (!cache.has(id))
    cache.set(
      id,
      getFile(id)
        .catch(() => undefined)
        // a browser that has lost the file asks the disk autosave folder, and keeps what it gets
        .then(async (blob) => {
          if (blob) return blob
          const back = await fetchMedia(id)
          if (back) await putFile(id, back).catch(() => {})
          return back
        })
        .then((blob) => (blob ? { blob, url: URL.createObjectURL(blob) } : null), () => null),
    )
  return cache.get(id)!
}

/** The stored file for a media layer: undefined while loading, null if this browser no longer has it. */
function useFile(id: string) {
  const [f, setF] = useState<Loaded | undefined>(undefined)
  useEffect(() => {
    let on = true
    load(id).then((v) => on && setF(v))
    return () => {
      on = false
    }
  }, [id])
  return f
}

/** Runs `fn` now and whenever the clock moves, without re-rendering React. */
function useClockEffect(fn: (c: { secs: number; playing: boolean }) => void, deps: unknown[]) {
  useEffect(() => {
    fn(useClock.getState())
    return useClock.subscribe(fn)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/** A video that follows the motion clock: it runs while the clock runs and shows the matching frame when stopped. */
function Video({ url, style, fps, live }: { url: string; style: React.CSSProperties; fps?: number; live: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  useClockEffect(
    ({ secs, playing }) => {
      const v = ref.current
      if (!v || !v.duration || !Number.isFinite(v.duration)) return
      // out of view while the clock runs: stop decoding and wait
      if (playing && !live) return void (!v.paused && v.pause())
      const want = stepSecs(secs, fps) % v.duration
      // with a dropped frame rate the video is never left running: it is held and moved one step at a time
      if (playing && !fps) {
        if (v.paused) {
          v.currentTime = want
          v.play().catch(() => {})
        } else {
          // let it run on its own and only step in when it has drifted, or wrapped the other way round
          const off = Math.abs(v.currentTime - want)
          if (Math.min(off, v.duration - off) > 0.3) v.currentTime = want
        }
      } else {
        if (!v.paused) v.pause()
        if (Math.abs(v.currentTime - want) > 0.02) v.currentTime = want
      }
    },
    [url, ready, fps, live],
  )
  return <video ref={ref} src={url} muted loop playsInline preload="auto" draggable={false} onLoadedMetadata={() => setReady(true)} style={style} />
}

type GifFrame = { img: ImageBitmap; end: number }

/** A GIF drawn frame by frame from the motion clock, so it stops when the clock stops. */
function Gif({ file, style, fps, live }: { file: { blob: Blob; url: string }; style: React.CSSProperties; fps?: number; live: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [frames, setFrames] = useState<GifFrame[] | null | undefined>(undefined)
  useEffect(() => {
    let on = true
    const Decoder = (window as unknown as { ImageDecoder?: new (o: object) => any }).ImageDecoder // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!Decoder) return setFrames(null)
    ;(async () => {
      const dec = new Decoder({ data: await file.blob.arrayBuffer(), type: 'image/gif' })
      await dec.tracks.ready
      const n = Math.min(dec.tracks.selectedTrack.frameCount, 600)
      const out: GifFrame[] = []
      let t = 0
      for (let i = 0; i < n && on; i++) {
        const { image } = await dec.decode({ frameIndex: i })
        t += Math.max(0.02, (image.duration ?? 100000) / 1e6)
        out.push({ img: await createImageBitmap(image), end: t })
        image.close()
      }
      if (on) setFrames(out.length ? out : null)
    })().catch(() => on && setFrames(null))
    return () => {
      on = false
    }
  }, [file])
  const shown = useRef(-1)
  useClockEffect(
    ({ secs, playing }) => {
      const c = ref.current
      if (!c || !frames || (playing && !live)) return
      const t = stepSecs(secs, fps) % frames[frames.length - 1].end
      let i = frames.findIndex((f) => t < f.end)
      if (i < 0) i = 0
      if (i === shown.current) return
      shown.current = i
      const ctx = c.getContext('2d')!
      ctx.clearRect(0, 0, c.width, c.height)
      ctx.drawImage(frames[i].img, 0, 0)
    },
    [frames, fps, live],
  )
  // Browsers without frame decoding fall back to a plain image, which always animates.
  if (frames === null) return <img src={file.url} alt="" draggable={false} style={style} />
  const first = frames?.[0].img
  return <canvas ref={ref} width={first?.width ?? 1} height={first?.height ?? 1} style={style} />
}

/** What a media layer draws. `scale` is the layer's size as a fraction of the file's natural size. */
/** `live` is false while the layer's frame is out of view: video and GIFs then wait instead of playing. */
export function MediaView({ media, scale, fps, live = true }: { media: Media; scale: number; fps?: number; live?: boolean }) {
  const file = useFile(media.id)
  const style: React.CSSProperties = { display: 'block', width: media.w * scale, height: media.h * scale, maxWidth: 'none', objectFit: 'fill' }
  if (!file)
    return (
      <div
        style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(128,128,128,0.25)', outline: '1px dashed rgba(128,128,128,0.8)', font: '14px sans-serif', color: '#999', whiteSpace: 'normal', textAlign: 'center' }}
      >
        {file === null ? `${media.name} is not stored in this browser. Drop the file again.` : ''}
      </div>
    )
  if (media.kind === 'video') return <Video url={file.url} style={style} fps={fps} live={live} />
  if (media.kind === 'gif') return <Gif file={file} style={style} fps={fps} live={live} />
  // A tinted SVG is used as a mask over the layer's colour, so the Color control (and its keyframes) recolour it.
  if (media.tint && isSvgMedia(media)) {
    const mask = `url("${file.url}") center / 100% 100% no-repeat`
    return <div style={{ ...style, background: 'currentColor', mask, WebkitMask: mask }} />
  }
  return <img src={file.url} alt="" draggable={false} style={style} />
}

/** Whether a media layer holds an SVG. */
export const isSvgMedia = (m: Media) => m.kind === 'image' && /\.svg$/i.test(m.name)

function measure(file: File, kind: Media['kind']): Promise<{ w: number; h: number }> {
  const url = URL.createObjectURL(file)
  return new Promise<{ w: number; h: number }>((res, rej) => {
    if (kind === 'video') {
      const v = document.createElement('video')
      v.preload = 'metadata'
      v.onloadedmetadata = () => res({ w: v.videoWidth, h: v.videoHeight })
      v.onerror = () => rej(new Error('unreadable video'))
      v.src = url
    } else {
      const i = new Image()
      i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight })
      i.onerror = () => rej(new Error('unreadable image'))
      i.src = url
    }
  }).finally(() => URL.revokeObjectURL(url))
}

const isSvg = (f: File) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name)
export const isMediaFile = (f: File) => f.type.startsWith('image/') || f.type.startsWith('video/') || isSvg(f)

/**
 * Size of an SVG from its own width/height or viewBox. Many SVGs carry only a viewBox, which browsers report
 * as no size at all or as a default 300×150.
 */
async function svgSize(file: File) {
  const root = new DOMParser().parseFromString(await file.text(), 'image/svg+xml').documentElement
  if (root.nodeName !== 'svg') throw new Error('not an svg')
  const px = (v: string | null) => (v && /^[\d.]+(px)?$/.test(v.trim()) ? parseFloat(v) : 0)
  const box = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number)
  const w = px(root.getAttribute('width')) || (box.length === 4 ? box[2] : 0)
  const h = px(root.getAttribute('height')) || (box.length === 4 ? box[3] : 0)
  return { w: w || 300, h: h || 150 }
}

/**
 * Adds dropped image, GIF and video files as layers. They go into the frame under the pointer, at the pointer;
 * dropped anywhere else (the timeline, empty canvas) they land centred in the frame being worked on.
 * Returns the names of files that could not be read.
 */
export async function dropMedia(files: File[], clientX: number, clientY: number) {
  const failed: string[] = []
  const s = useStore.getState()
  const under = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-frame-id]')
  const frame =
    s.frames.find((f) => f.id === under?.dataset.frameId) ??
    s.frames.find((f) => f.id === s.selectedFrame) ??
    s.frames.find((f) => f.id === s.layers.find((l) => l.id === s.selection[0])?.frameId) ??
    s.frames[0]
  if (!frame) return files.map((f) => f.name)
  const r = under?.getBoundingClientRect()
  let cx = r ? (clientX - r.left) / s.view.zoom : frame.w / 2
  let cy = r ? (clientY - r.top) / s.view.zoom : frame.h / 2
  for (const file of files.filter(isMediaFile)) {
    const kind: Media['kind'] = isSvg(file) ? 'image' : file.type.startsWith('video/') ? 'video' : file.type === 'image/gif' ? 'gif' : 'image'
    try {
      const svg = isSvg(file)
      const { w, h } = svg ? await svgSize(file) : await measure(file, kind)
      if (!w || !h) throw new Error('no size')
      const id = uid()
      // Some systems hand over SVGs with no type; without the right one the browser won't draw the file as an image.
      const blob = svg && file.type !== 'image/svg+xml' ? new Blob([file], { type: 'image/svg+xml' }) : file
      await putFile(id, blob)
      void saveMedia(id, blob, file.name)
      cache.set(id, Promise.resolve({ blob, url: URL.createObjectURL(blob) }))
      // Start no larger than 60% of the frame, and never enlarged.
      // Vectors have no real pixel size, so small ones (icons, logos) are brought up to a workable 240 px.
      const up = svg ? Math.max(1, 240 / Math.max(w, h)) : 1
      const size = Math.max(4, Math.round(100 * Math.min(up, (frame.w * 0.6) / w, (frame.h * 0.6) / h)))
      useStore.getState().addLayer({
        frameId: frame.id, media: { id, kind, name: file.name, w, h }, text: file.name, align: 'left', size,
        x: Math.round(cx - (w * size) / 200), y: Math.round(cy - (h * size) / 200),
      })
      cx += 40
      cy += 40
    } catch {
      failed.push(file.name)
    }
  }
  return failed
}

/** Copies to the disk autosave folder any media the document uses that the folder does not have yet. */
export async function backupMedia() {
  const have = await diskMediaIds()
  if (!have) return
  const seen = new Set(have)
  for (const l of useStore.getState().layers) {
    if (!l.media || seen.has(l.media.id)) continue
    seen.add(l.media.id)
    const blob = await getFile(l.media.id).catch(() => undefined)
    if (blob) await saveMedia(l.media.id, blob, l.media.name)
  }
}
