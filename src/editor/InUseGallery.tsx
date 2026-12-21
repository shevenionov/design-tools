import { ArrowSquareOut } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { applyFont } from './FontBrowser'
import { INUSE, type InUse, fontKey, inUseFont } from './fonts'
import { useStore } from './store'

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return 'source'
  }
}

function Card({ u, active }: { u: InUse; active: boolean }) {
  const font = inUseFont(u)
  return (
    <figure className="mb-2 break-inside-avoid">
      <div className={cn('group relative overflow-hidden rounded-md bg-muted', active && 'ring-2 ring-sky-500')}>
        <button
          type="button" disabled={!font} title={font ? `Use ${u.font}` : `${u.font} can't be loaded here`}
          onClick={() => font && applyFont(font, u.fontWeight ?? undefined)}
          className="block w-full cursor-pointer disabled:cursor-default"
        >
          <img
            src={u.image} alt={`${u.font} in use, by ${u.author}`} loading="lazy" referrerPolicy="no-referrer" draggable={false}
            className="block w-full" style={{ aspectRatio: u.imageW && u.imageH ? `${u.imageW} / ${u.imageH}` : undefined }}
          />
        </button>
        <a
          href={u.sourceUrl} target="_blank" rel="noreferrer" title={`Source: ${host(u.sourceUrl)}`} aria-label={`Open source of this image on ${host(u.sourceUrl)}`}
          className="absolute top-1 right-1 flex size-6 items-center justify-center rounded bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-black focus-visible:opacity-100"
        >
          <ArrowSquareOut className="size-3.5" />
        </a>
      </div>
      <figcaption className="mt-1 px-0.5 text-[11px] leading-4">
        <a href={u.fontPage} target="_blank" rel="noreferrer" title={`${u.license} · open font page`} className="block truncate text-foreground hover:underline">{u.font}</a>
        <a href={u.authorUrl} target="_blank" rel="noreferrer" title={`Visual by ${u.author}`} className="block truncate text-muted-foreground hover:text-foreground">{u.author}</a>
      </figcaption>
    </figure>
  )
}

/** Free fonts shown in real work. Click a visual to apply its font; every card credits and links its maker. */
export function InUseGallery() {
  const current = useStore((s) => {
    const l = s.layers.find((x) => x.id === s.selection[0])
    return l ? fontKey(l.source, l.family) : ''
  })
  const hasSelection = useStore((s) => s.selection.length > 0)
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        <div className="columns-2 gap-2">
          {INUSE.map((u) => {
            const f = inUseFont(u)
            return <Card key={u.sourceUrl} u={u} active={!!f && fontKey(f.s, f.f) === current} />
          })}
        </div>
      </div>
      <div className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">
        {INUSE.length} references · {hasSelection ? 'click a visual to apply its font' : 'select a text layer to apply'}
      </div>
    </div>
  )
}
