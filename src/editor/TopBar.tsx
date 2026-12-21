import { Check, CaretDown as ChevronDown, WarningCircle as CircleAlert, DownloadSimple as Download, FrameCorners as FrameIcon, GridFour as Grid3x3, Hand, Cursor as MousePointer2, ArrowUUpRight as Redo2, TextColumns as TextSelect, TextT as Type, ArrowUUpLeft as Undo2, Shapes, MagicWand } from '@phosphor-icons/react'
import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { zoomTo, zoomToFit } from './Canvas'
import { useDisk } from './disk'
import { copyFrameForAgent, copyFrameHtml, exportFrame, saveFrameHtml, exportJson, importJson } from './exporting'
import { CodeView } from './code'
import { GENERATORS, type Generator } from './generators'
import { MICRO, Micro } from './micro'
import { useSaveStatus, useStore } from './store'
import type { TextLayer, Tool } from './types'

const TOOLS: { id: Tool; label: string; key: string; icon: typeof Type }[] = [
  { id: 'select', label: 'Move', key: 'V', icon: MousePointer2 },
  { id: 'text', label: 'Text', key: 'T', icon: Type },
  { id: 'block', label: 'Fill with words', key: 'B', icon: TextSelect },
  { id: 'frame', label: 'Frame', key: 'F', icon: FrameIcon },
  { id: 'hand', label: 'Hand', key: 'H', icon: Hand },
]

function addGraphic(id: string) {
  const s = useStore.getState()
  const fid = s.selectedFrame ?? s.layers.find((l) => l.id === s.selection[0])?.frameId ?? s.frames[0]?.id
  const frame = s.frames.find((f) => f.id === fid)
  if (!frame) return
  const last = s.layers.findLast((l) => l.frameId === frame.id)
  s.addLayer({
    frameId: frame.id, graphic: id, text: MICRO[id].text ?? '', align: 'center', size: 64, weight: 700,
    x: Math.round(frame.w / 2), y: Math.round(frame.h / 2 - 32),
    ...(last && { family: last.family, source: last.source, color: last.color }),
  })
}

/** A generator's starting knob values as layer properties p1..p8. */
const knobs = (g: Generator) => Object.fromEntries(g.p.map((v, i) => ['p' + (i + 1), v])) as Partial<TextLayer>

/** Adds a generator as a code layer in the working frame. */
function addGenerator(g: Generator) {
  const s = useStore.getState()
  const fid = s.selectedFrame ?? s.layers.find((l) => l.id === s.selection[0])?.frameId ?? s.frames[0]?.id
  const frame = s.frames.find((f) => f.id === fid)
  if (!frame) return
  const side = Math.round(Math.min(frame.w, frame.h))
  const [w, h] = g.square ? [side, side] : [frame.w, frame.h]
  s.addLayer({
    frameId: frame.id, code: { kind: g.kind, src: g.src, w, h, names: g.names }, ...knobs(g),
    text: 'Code', align: 'left', size: 100, color: '#ffffff', x: Math.round((frame.w - w) / 2), y: Math.round((frame.h - h) / 2),
  })
}

function SaveStatus() {
  const { ok } = useSaveStatus()
  const disk = useDisk((d) => d.state)
  // with a folder to save to, the edit is safe once it is on disk, even if browser storage is full
  const good = disk === 'off' ? ok : disk !== 'failed'
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className={cn('mr-1 flex items-center gap-1 text-[11px]', good ? 'text-muted-foreground' : 'text-red-400')}>
          {good ? <Check className="size-3" /> : <CircleAlert className="size-3" />}
          {disk === 'off' ? (ok ? 'Saved' : 'Not saved') : disk === 'failed' ? 'Not saved to disk' : disk === 'saving' ? 'Saving' : 'Saved to disk'}
        </div>
      </TooltipTrigger>
      <TooltipContent>
        {disk === 'failed'
          ? 'Could not write to the projects folder. Is the dev server still running? Your edits are still kept in this browser.'
          : disk !== 'off'
            ? 'Every edit is saved to the projects folder next to the tool, and in this browser'
            : ok
              ? 'Every edit is saved in this browser automatically'
              : 'Browser storage is full, usually from large background images. Use Export → Save project to keep your work.'}
      </TooltipContent>
    </Tooltip>
  )
}

export function TopBar() {
  const tool = useStore((s) => s.tool)
  const zoom = useStore((s) => s.view.zoom)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const frame = useStore((s) => {
    const id = s.selectedFrame ?? s.layers.find((l) => l.id === s.selection[0])?.frameId
    return s.frames.find((f) => f.id === id)
  })
  const file = useRef<HTMLInputElement>(null)
  const st = useStore.getState

  return (
    <div className="flex h-11 shrink-0 items-center gap-1 border-b bg-background px-2">
      <div className="mr-2 pl-1 text-sm font-semibold tracking-tight">Design Tools</div>
      {TOOLS.map((t) => (
        <Tooltip key={t.id}>
          <TooltipTrigger asChild>
            <Button
              variant="ghost" size="icon-sm" aria-label={t.label}
              className={cn(tool === t.id && 'bg-accent text-foreground hover:bg-accent hover:text-foreground')}
              onClick={() => st().setTool(t.id)}
            >
              <t.icon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t.label} <span className="opacity-60">{t.key}</span></TooltipContent>
        </Tooltip>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Graphics" title="Graphics"><Shapes /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="grid w-64 grid-cols-4 gap-1 p-2">
          {Object.entries(MICRO).map(([id, m]) => (
            <DropdownMenuItem key={id} title={m.label} aria-label={m.label} onClick={() => addGraphic(id)} className="flex h-12 items-center justify-center text-[22px]">
              <Micro id={id} />
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Generators" title="Generators"><MagicWand /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-52">
          {GENERATORS.map((g) => (
            <DropdownMenuItem key={g.id} title={g.hint} onClick={() => addGenerator(g)} className="gap-2.5 text-xs">
              {/* a live thumbnail: the generator's own code, running small */}
              <span className="size-10 shrink-0 overflow-hidden rounded-sm bg-black">
                {/* drawn four times larger and scaled down, so line widths read as they would at full size */}
                <span className="block origin-top-left scale-25">
                <CodeView preview layer={{ id: 'preview-' + g.id, code: { kind: g.kind, src: g.src, w: 160, h: 160 }, size: 100, color: '#ffffff', ...knobs(g) } as TextLayer} />
                </span>
              </span>
              {g.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <div className="mx-1 h-5 w-px bg-border" />
      <Button variant="ghost" size="icon-sm" aria-label="Undo" disabled={!canUndo} onClick={() => st().undo()}><Undo2 /></Button>
      <Button variant="ghost" size="icon-sm" aria-label="Redo" disabled={!canRedo} onClick={() => st().redo()}><Redo2 /></Button>
      <div className="flex-1" />
      <SaveStatus />
      {frame && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost" size="icon-sm" aria-label="Toggle grid"
              className={cn(frame.grid.visible && 'bg-accent')}
              onClick={() => st().updateGrid(frame.id, { visible: !frame.grid.visible }, 'grid-toggle')}
            >
              <Grid3x3 />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Grid <span className="opacity-60">⌃G</span></TooltipContent>
        </Tooltip>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="w-20 justify-between text-xs tabular-nums">{Math.round(zoom * 100)}% <ChevronDown /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={zoomToFit}>Zoom to fit <span className="ml-auto pl-6 text-muted-foreground">⇧1</span></DropdownMenuItem>
          {[0.25, 0.5, 1, 2].map((z) => (
            <DropdownMenuItem key={z} onClick={() => zoomTo(z)}>{z * 100}%</DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" className="text-xs"><Download /> Export</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel className="text-xs text-muted-foreground">{frame ? frame.name : 'Select a frame to export'}</DropdownMenuLabel>
          <DropdownMenuItem disabled={!frame} onClick={() => frame && exportFrame(frame.id, 1)}>PNG 1×</DropdownMenuItem>
          <DropdownMenuItem disabled={!frame} onClick={() => frame && exportFrame(frame.id, 2)}>PNG 2×</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!frame} title="Copies a picture of the frame together with a written description of everything in it"
            onClick={() => frame && copyFrameForAgent(frame.id).catch((err) => alert(`Could not copy: ${err.message}`))}
          >
            Copy for agent
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!frame} title="Copies only the written description, for places that take text but not pictures"
            onClick={() => frame && copyFrameForAgent(frame.id, false).catch((err) => alert(`Could not copy: ${err.message}`))}
          >
            Copy description only
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!frame} title="Copies the frame as a standalone HTML page: the same elements, styles and filters it is drawn with here"
            onClick={() => frame && copyFrameHtml(frame.id).catch((err) => alert(`Could not copy: ${err.message}`))}
          >
            Copy as HTML
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!frame} onClick={() => frame && saveFrameHtml(frame.id).catch((err) => alert(`Could not save: ${err.message}`))}>
            Save as HTML
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={exportJson}>Save project (.json)</DropdownMenuItem>
          <DropdownMenuItem onClick={() => file.current?.click()}>Open project…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={file} type="file" accept="application/json" className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) importJson(f).catch((err) => alert(err.message))
          e.target.value = ''
        }}
      />
    </div>
  )
}
