import { create } from 'zustand'
import { useStore } from './store'
import type { Doc } from './types'

// The page's half of disk autosave. The dev server offers a folder to keep the document and dropped media in
// (see server/disk-save.ts). Browser storage stays the working copy; the folder is the one that survives the
// browser forgetting. Without the dev server none of this does anything.

const BASE = '/__disk'
const STAMP = 'title-designer:savedAt'
const theirs = (r: Response) => r.headers.get('x-disk-save') === '1'

/** off: no folder to save to · saved / saving / failed: where the latest edit stands. */
export const useDisk = create<{ state: 'off' | 'saved' | 'saving' | 'failed'; restored: boolean }>(() => ({ state: 'off', restored: false }))

let on = false
let timer = 0
const stamp = () => Number(localStorage.getItem(STAMP)) || 0

async function save() {
  const { frames, layers, bpm } = useStore.getState()
  useDisk.setState({ state: 'saving' })
  try {
    const r = await fetch(`${BASE}/doc`, { method: 'PUT', body: JSON.stringify({ version: 1, savedAt: stamp() || Date.now(), bpm, frames, layers }) })
    useDisk.setState({ state: r.ok && theirs(r) ? 'saved' : 'failed' })
  } catch {
    useDisk.setState({ state: 'failed' })
  }
}

/**
 * Finds the folder, settles which copy is newer, and from then on saves every edit to it. A browser that has
 * lost its storage starts with no timestamp, so the folder's copy wins and the work comes back.
 */
export async function initDisk() {
  if (on) return
  let r: Response
  try {
    r = await fetch(`${BASE}/doc`, { cache: 'no-store' })
  } catch {
    return
  }
  if (!theirs(r) || on) return
  on = true
  let fresh = false
  if (r.ok) {
    const d = (await r.json()) as Doc & { savedAt?: number; bpm?: number }
    if (Array.isArray(d.frames) && Array.isArray(d.layers) && (d.savedAt ?? 0) > stamp()) {
      useStore.getState().loadDoc({ frames: d.frames, layers: d.layers })
      if (typeof d.bpm === 'number') useStore.getState().setBpm(d.bpm)
      localStorage.setItem(STAMP, String(d.savedAt))
      fresh = true
      useDisk.setState({ restored: true })
    }
  }
  useDisk.setState({ state: 'saved' })
  useStore.subscribe((s, p) => {
    if (s.frames === p.frames && s.layers === p.layers && s.bpm === p.bpm) return
    localStorage.setItem(STAMP, String(Date.now()))
    clearTimeout(timer)
    timer = window.setTimeout(save, 600)
  })
  // this browser's copy is the newer one, or the folder is empty: put it there now
  if (!fresh) {
    if (!stamp()) localStorage.setItem(STAMP, String(Date.now()))
    await save()
  }
}

/** The ids of the media files the folder already holds, or null when there is no folder. */
export async function diskMediaIds(): Promise<string[] | null> {
  if (!on) return null
  try {
    const r = await fetch(`${BASE}/media`, { cache: 'no-store' })
    return r.ok && theirs(r) ? ((await r.json()) as string[]) : null
  } catch {
    return null
  }
}

export async function saveMedia(id: string, file: Blob, name: string) {
  if (!on) return
  await fetch(`${BASE}/media/${id}`, {
    method: 'PUT', body: file,
    headers: { 'content-type': file.type || 'application/octet-stream', 'x-name': encodeURIComponent(name) },
  }).catch(() => {})
}

/** A media file from the folder, for a browser that no longer has it. Asked even before the folder is confirmed. */
export async function fetchMedia(id: string): Promise<Blob | undefined> {
  try {
    const r = await fetch(`${BASE}/media/${id}`)
    return r.ok && theirs(r) ? await r.blob() : undefined
  } catch {
    return undefined
  }
}
