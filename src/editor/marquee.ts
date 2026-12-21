import { dragPointer } from './geometry'
import { useStore, withGroups } from './store'

/**
 * Drag a selection rectangle. As in Figma, where it starts decides what it picks up: started inside a frame it
 * selects the layers it touches; started on the open canvas (`frames`) it selects whole frames, and only falls
 * back to layers lying outside any frame when it touches no frame. Shift adds to the current selection.
 * Holding ⌘ reaches inside: it picks up the layers themselves, through frames and through groups.
 */
export function startMarquee(e: React.PointerEvent, onClick: () => void, frames = false) {
  const box = document.getElementById('marquee')!
  const vr = document.getElementById('viewport')!.getBoundingClientRect()
  const base = e.shiftKey ? useStore.getState().selection : []
  const baseFrames = e.shiftKey ? useStore.getState().frameSelection : []
  const sx = e.clientX
  const sy = e.clientY
  dragPointer(
    e,
    (dx, dy, ev) => {
      const deep = ev.metaKey || ev.ctrlKey
      const l = Math.min(sx, sx + dx)
      const t = Math.min(sy, sy + dy)
      const r = Math.max(sx, sx + dx)
      const b = Math.max(sy, sy + dy)
      Object.assign(box.style, {
        display: 'block', left: `${l - vr.left}px`, top: `${t - vr.top}px`, width: `${r - l}px`, height: `${b - t}px`,
      })
      const touched = (el: HTMLElement) => {
        const q = el.getBoundingClientRect()
        return q.left < r && q.right > l && q.top < b && q.bottom > t
      }
      const st = useStore.getState()
      if (frames && !deep) {
        const ids = [...document.querySelectorAll<HTMLElement>('[data-frame-id]')].filter((el) => el.dataset.frameId && touched(el)).map((el) => el.dataset.frameId!)
        const want = [...new Set([...baseFrames, ...ids])]
        if (want.length) {
          const cur = st.frameSelection
          if (want.length !== cur.length || want.some((id, i) => id !== cur[i])) st.selectFrames(want)
          return
        }
        if (st.frameSelection.length) st.selectFrames([])
      }
      if (frames && deep && st.frameSelection.length) st.selectFrames(baseFrames)
      const scope = frames && !deep ? '[data-frame-id=""] [data-layer-id]' : '[data-layer-id]'
      const locked = new Set(st.layers.filter((x) => x.locked).map((x) => x.id))
      const hit = [...document.querySelectorAll<HTMLElement>(scope)].filter(touched).map((el) => el.dataset.layerId!).filter((id) => !locked.has(id))
      const all = [...new Set([...base, ...hit])]
      const next = deep ? all : withGroups(st.layers, all)
      const cur = st.selection
      if (next.length !== cur.length || next.some((id, i) => id !== cur[i])) st.select(next)
    },
    (moved) => {
      box.style.display = 'none'
      if (!moved) onClick()
    },
  )
}
