import { useEffect } from 'react'
import { zoomTo, zoomToFit } from './Canvas'
import { copyEffects, pasteEffects } from './fade'
import { useStore } from './store'

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable]')) return
      const s = useStore.getState()
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      const done = () => e.preventDefault()
      // Option+Cmd+C / V copies and pastes effects (blur, progressive blur, grain), as in Figma's copy properties.
      if (mod && e.altKey && (e.code === 'KeyC' || k === 'c' || k === 'ç')) {
        const l = s.layers.find((x) => x.id === s.selection[0])
        if (l) copyEffects(l)
        return done()
      }
      if (mod && e.altKey && (e.code === 'KeyV' || k === 'v' || k === '√')) return done(), void pasteEffects(s.selection, s.updateLayers)
      if (mod && k === 'z') return done(), e.shiftKey ? s.redo() : s.undo()
      if (mod && k === 'd') return done(), s.duplicateSelected()
      // ⌘G groups the selection, ⇧⌘G ungroups it. (⌃G alone stays the grid toggle.)
      // ⌥L locks the selection, or unlocks it when all of it is locked. Figma's ⇧⌘L works too, where the
      // browser lets it through.
      if (((e.altKey && !mod) || (mod && e.shiftKey)) && e.code === 'KeyL' && s.selection.length) {
        const all = s.layers.filter((l) => s.selection.includes(l.id)).every((l) => l.locked)
        return done(), s.updateLayers(s.selection, { locked: !all }, 'lock' + s.selection.join())
      }
      if (e.metaKey && k === 'g') return done(), e.shiftKey ? s.ungroupSelected() : s.groupSelected()
      if (mod && k === '0') return done(), zoomTo(1)
      if (mod && k === 'a') {
        const fid = s.selectedFrame ?? s.layers.find((l) => l.id === s.selection[0])?.frameId ?? s.frames[0]?.id
        return done(), s.select(s.layers.filter((l) => l.frameId === fid && !l.locked).map((l) => l.id))
      }
      // Grid: ⌃G as in Figma on Mac, Ctrl+Shift+4 as in Figma on Windows, plus ⇧G.
      const figmaGrid = (e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyG') || (e.ctrlKey && e.shiftKey && e.code === 'Digit4')
      if (mod && !figmaGrid) return
      if (!figmaGrid && e.shiftKey && e.code === 'Digit1') return done(), zoomToFit()
      if (figmaGrid || (e.shiftKey && k === 'g')) {
        const fid = s.selectedFrame ?? s.layers.find((l) => l.id === s.selection[0])?.frameId ?? s.frames[0]?.id
        const f = s.frames.find((x) => x.id === fid)
        if (f) s.updateGrid(f.id, { visible: !f.grid.visible }, 'grid-toggle')
        return done()
      }
      if (k === 'v') return s.setTool('select')
      if (k === 't') return s.setTool('text')
      if (k === 'b') return s.setTool('block')
      if (k === 'f') return s.setTool('frame')
      if (k === 'h') return s.setTool('hand')
      if (k === 'escape') return s.setTool('select'), s.select([])
      if (k === 'backspace' || k === 'delete') return done(), s.removeSelected()
      if (k === 'enter' && s.selection.length === 1) return done(), s.setEditing(s.selection[0])
      if (k === ']' && s.selection[0]) return s.reorder(s.selection[0], 1)
      if (k === '[' && s.selection[0]) return s.reorder(s.selection[0], -1)
      if (k.startsWith('arrow') && s.selection.length) {
        const d = e.shiftKey ? 10 : 1
        const dx = k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0
        const dy = k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0
        done()
        s.setLayers((l) => (s.selection.includes(l.id) ? { ...l, x: l.x + dx, y: l.y + dy } : l), 'nudge')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
