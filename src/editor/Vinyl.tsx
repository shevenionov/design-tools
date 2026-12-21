import { Play, Stop } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { dragPointer } from './geometry'
import { BEATS_PER_BAR, useClock } from './motion'
import { useStore } from './store'
import { seek, toggle } from './transport'

const DISC = [
  // fine grooves
  'repeating-radial-gradient(circle at 50% 50%, rgba(255,255,255,0.07) 0 0.4px, rgba(0,0,0,0.4) 0.4px 1.1px, rgba(0,0,0,0) 1.1px 2.2px)',
  // black vinyl: two soft grey reflections opposite each other, fainter glints between
  'conic-gradient(from 90deg, #8a8a8a 0deg, #262626 12deg, #070707 36deg, #1c1c1c 62deg, #050505 90deg, #242424 118deg, #070707 144deg, #1e1e1e 168deg, #8a8a8a 180deg, #262626 192deg, #070707 216deg, #1c1c1c 242deg, #050505 270deg, #242424 298deg, #070707 324deg, #1e1e1e 348deg, #8a8a8a 360deg)',
].join(', ')
/** The transport: a record that starts and stops the motion clock and sets its tempo. One turn per bar. */
export function Vinyl() {
  const playing = useClock((s) => s.playing)
  const bpm = useStore((s) => s.bpm)
  const disc = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState<string | null>(null)
  // Spin without re-rendering React on every frame.
  useEffect(() => {
    const turn = (beats: number) => {
      if (disc.current) disc.current.style.transform = `rotate(${(beats / BEATS_PER_BAR) * 360}deg)`
    }
    turn(useClock.getState().beats)
    return useClock.subscribe((s) => turn(s.beats))
  }, [])

  const commit = () => {
    const n = parseFloat(draft ?? '')
    if (!Number.isNaN(n)) useStore.getState().setBpm(n)
    setDraft(null)
  }

  return (
    <div className="absolute top-3 right-3 z-10 flex flex-col items-center gap-1.5 select-none" data-export-hide>
      <button
        type="button" aria-pressed={playing} aria-label={playing ? 'Stop motion' : 'Play motion'}
        title={`${playing ? 'Stop' : 'Play'} · drag to change tempo · double-click to rewind`}
        // A plain click plays or stops; dragging up or down (or sideways) changes the tempo instead.
        onPointerDown={(e) => {
          if (e.button !== 0) return
          const from = useStore.getState().bpm
          dragPointer(
            e,
            (dx, dy, ev) => useStore.getState().setBpm(from + (dx - dy) / (ev.shiftKey ? 8 : 2)),
            (moved) => {
              if (!moved) toggle()
            },
          )
        }}
        // keyboard activation only; pointer clicks are handled above
        onClick={(e) => e.detail === 0 && toggle()}
        onDoubleClick={() => seek(0)}
        onWheel={(e) => useStore.getState().setBpm(bpm + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 5 : 1))}
        className="relative size-[72px] cursor-pointer touch-none rounded-full outline-none transition-transform duration-200 ease-out hover:scale-106 active:scale-95"
      >
        <div
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{ boxShadow: '0 6px 18px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.08)' }}
        >
        {/* The disc and its reflections stay still, as light does on a real record; only the label turns. */}
        <div className="absolute inset-0 rounded-full" style={{ background: DISC, boxShadow: 'inset 0 0 0 1.5px #2a2a2a' }} />
        <div
          ref={disc} className="absolute flex items-center justify-center rounded-full"
          style={{ inset: '30%', background: '#161616', boxShadow: '0 0 0 3px #0a0a0a, inset 0 0 0 1px rgba(255,255,255,0.08)' }}
        >
          {playing && <Stop weight="fill" className="size-3.5 text-neutral-200" />}
        </div>
        {/* The triangle sits outside the turning label, so it always points right wherever the record stopped. */}
        {!playing && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Play weight="fill" className="size-3.5 text-neutral-200 opacity-80" />
          </div>
        )}
        </div>
      </button>
      <label className="flex items-baseline gap-1 rounded-md bg-black/50 px-1.5 py-0.5 text-[11px] text-muted-foreground backdrop-blur">
        <input
          aria-label="Tempo in beats per minute" inputMode="numeric"
          value={draft ?? String(bpm)}
          onFocus={(e) => { setDraft(String(bpm)); e.target.select() }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur()
          }}
          className="w-[3ch] bg-transparent text-right text-foreground tabular-nums outline-none select-text"
        />
        BPM
      </label>
    </div>
  )
}
