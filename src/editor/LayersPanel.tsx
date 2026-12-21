import { BezierCurve, Eye, EyeSlash as EyeOff, FilmStrip, FrameCorners as FrameIcon, Gif, Lock, LockOpen, SelectionAll, ImageSquare, Rows, Code, Shapes, Sparkle, TextT as Type } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { isSvgMedia } from './media'
import { MICRO } from './micro'
import { useStore } from './store'
import type { TextLayer } from './types'

/** Icon for what a layer is: text, fill block, micrographic, image, vector, GIF or video. */
function KindIcon({ l }: { l: TextLayer }) {
  const [Icon, title] = l.code ? [Code, l.code.kind === 'shader' ? 'Shader' : 'Canvas script'] as const : l.light ? [Sparkle, 'Light'] as const : l.media
    ? l.media.kind === 'video' ? [FilmStrip, 'Video'] as const
      : l.media.kind === 'gif' ? [Gif, 'GIF'] as const
      : isSvgMedia(l.media) ? [BezierCurve, 'Vector'] as const
      : [ImageSquare, 'Image'] as const
    : l.graphic ? [Shapes, 'Graphic'] as const
    : l.block ? [Rows, 'Fill block'] as const
    : [Type, 'Text'] as const
  return <span title={title} className="shrink-0 text-muted-foreground"><Icon className="size-3.5" /></span>
}

export function LayersPanel() {
  const frames = useStore((s) => s.frames)
  const layers = useStore((s) => s.layers)
  const selection = useStore((s) => s.selection)
  const frameSelection = useStore((s) => s.frameSelection)
  const st = useStore.getState
  // Layers dragged out of every frame are listed in a group of their own.
  const real = new Set(frames.map((f) => f.id))
  const groups = [...frames.map((f) => ({ id: f.id, name: f.name })), ...(layers.some((l) => !real.has(l.frameId)) ? [{ id: '', name: 'Outside frames' }] : [])]

  return (
    <div className="h-full overflow-y-auto py-1 text-xs">
      {groups.map((f) => (
        <div key={f.id || 'loose'} className="mb-1">
          <div
            onClick={() => f.id && st().selectFrame(f.id)}
            className={cn('flex h-7 cursor-default items-center gap-2 px-3 font-medium', frameSelection.includes(f.id) ? 'bg-sky-500/20' : 'hover:bg-accent/60')}
          >
            <FrameIcon className="size-3.5 text-muted-foreground" />
            <span className="truncate">{f.name}</span>
          </div>
          {(() => {
            const mine = layers.filter((l) => (f.id ? l.frameId === f.id : !real.has(l.frameId))).reverse()
            const row = (l: TextLayer, inGroup: boolean) => (
              <div
    key={l.id}
    onClick={(e) =>
      st().select(e.shiftKey ? [...new Set([...selection, l.id])] : [l.id])
    }
    onDoubleClick={() => st().setEditing(l.id)}
    className={cn(
      'group flex h-7 cursor-default items-center gap-2 pr-2', inGroup ? 'pl-11' : 'pl-7',
      selection.includes(l.id) ? 'bg-sky-500/20' : 'hover:bg-accent/60',
      !l.visible && 'text-muted-foreground',
    )}
  >
    <KindIcon l={l} />
    <span className="truncate">{l.code ? (l.code.kind === 'shader' ? 'Shader' : 'Canvas script') : l.light ? 'Light burst' : l.media ? l.media.name : l.graphic ? `Graphic · ${MICRO[l.graphic]?.label ?? l.graphic}` : l.block ? `Fill · ${l.block.mode === 'text' && l.text.trim() ? l.text.replace(/\n/g, ' ') : l.block.mode}` : l.text.replace(/\n/g, ' ') || 'Empty'}</span>
    <button
      onClick={(e) => {
        e.stopPropagation()
        st().updateLayers([l.id], { locked: !l.locked }, 'lock' + l.id)
      }}
      className={cn('ml-auto shrink-0 text-muted-foreground hover:text-foreground', !l.locked && 'opacity-0 group-hover:opacity-100')}
      aria-label={l.locked ? 'Unlock layer' : 'Lock layer'} title={l.locked ? 'Unlock' : 'Lock'}
    >
      {l.locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
    </button>
    <button
      onClick={(e) => {
        e.stopPropagation()
        st().updateLayers([l.id], { visible: !l.visible }, 'visible' + l.id)
      }}
      className={cn('shrink-0 text-muted-foreground hover:text-foreground', l.visible && 'opacity-0 group-hover:opacity-100')}
      aria-label="Toggle visibility"
    >
      {l.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
    </button>
  </div>
            )
            const seen = new Set<string>()
            return mine.flatMap((l) => {
              if (!l.group) return [row(l, false)]
              if (seen.has(l.group)) return []
              seen.add(l.group)
              // a group is listed once, where its frontmost layer sits, with its layers underneath
              const members = mine.filter((m) => m.group === l.group)
              const ids = members.map((m) => m.id)
              return [
                <div
                  key={'g' + l.group}
                  onClick={(e) => st().select(e.shiftKey ? [...new Set([...selection, ...ids])] : ids)}
                  className={cn('flex h-7 cursor-default items-center gap-2 pr-2 pl-7 font-medium', ids.every((id) => selection.includes(id)) ? 'bg-sky-500/20' : 'hover:bg-accent/60')}
                >
                  <SelectionAll className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">Group</span>
                  <span className="ml-auto text-muted-foreground">{members.length}</span>
                </div>,
                ...members.map((m) => row(m, true)),
              ]
            })
          })()}
        </div>
      ))}
      {!frames.length && <div className="p-6 text-center text-muted-foreground">No frames yet. Press F and drag on the canvas.</div>}
    </div>
  )
}
