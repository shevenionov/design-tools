import { create } from 'zustand'
import { useStore } from './store'

// Which frames can be seen in the canvas right now. While the clock runs, layers in frames that are scrolled or
// zoomed out of view are held still, so only what is on screen costs anything. Layers outside frames always play.

const key = (ids: string[]) => ids.join(' ')
export const useVisible = create<{ ids: Set<string>; key: string }>(() => ({ ids: new Set(), key: '\0' }))

function measure() {
  const { frames, view } = useStore.getState()
  const vp = document.getElementById('viewport')
  const w = vp?.clientWidth || window.innerWidth
  const h = vp?.clientHeight || window.innerHeight
  const ids = frames
    .filter((f) => {
      const x = f.x * view.zoom + view.x
      const y = f.y * view.zoom + view.y
      return x < w && y < h && x + f.w * view.zoom > 0 && y + f.h * view.zoom > 0
    })
    .map((f) => f.id)
  const k = key(ids)
  if (k !== useVisible.getState().key) useVisible.setState({ ids: new Set(ids), key: k })
}

let last: unknown[] = []
useStore.subscribe((s) => {
  if (s.frames === last[0] && s.view === last[1]) return
  last = [s.frames, s.view]
  measure()
})
window.addEventListener('resize', measure)
requestAnimationFrame(measure)

/** Whether a layer in this frame should be drawn as time moves. `known` frames only: anything else is loose. */
export const inView = (v: { ids: Set<string> }, frameId: string) =>
  v.ids.has(frameId) || !useStore.getState().frames.some((f) => f.id === frameId)
