import { useVirtualizer } from '@tanstack/react-virtual'
import { Funnel, Images, MagnifyingGlass as Search, Star } from '@phosphor-icons/react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { FONTS, type FontEntry, PICKS, fontKey, loadFont, nearestWeight } from './fonts'
import { InUseGallery } from './InUseGallery'
import { useStore } from './store'

const SOURCES = [
  { id: 'picks', label: 'Picks' },
  { id: 'inuse', label: 'Fonts in use' },
  { id: 'all', label: 'All' },
  { id: 'fav', label: 'Favourites' },
] as const
const CATS = ['all', 'sans', 'serif', 'display', 'script', 'mono'] as const
const LIBS = [['all', 'All libraries'], ['g', 'Google Fonts'], ['f', 'Fontshare']] as const

export function applyFont(e: FontEntry, weight?: number) {
  const s = useStore.getState()
  if (!s.selection.length) return
  loadFont(e.s, e.f)
  s.touch('font')
  useStore.setState({
    layers: s.layers.map((l) =>
      s.selection.includes(l.id)
        ? { ...l, family: e.f, source: e.s, weight: nearestWeight(e, weight ?? l.weight), italic: l.italic && !!e.i }
        : l,
    ),
  })
}

const Row = memo(function Row(p: { e: FontEntry; active: boolean; fav: boolean; sample: string; onPick: () => void }) {
  const [ready, setReady] = useState(false)
  const { e } = p
  useEffect(() => {
    // Wait a beat so fast scrolling doesn't request every family passed on the way.
    let live = true
    const t = setTimeout(() => {
      loadFont(e.s, e.f)
        .then(() => document.fonts.load(`${nearestWeight(e, 700)} 24px "${e.f}"`, p.sample || e.f))
        .catch(() => {})
        .then(() => live && setReady(true))
    }, 120)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [e, p.sample])
  return (
    <div
      onClick={p.onPick}
      className={cn(
        'group flex h-full cursor-default flex-col justify-center gap-0.5 border-b border-border/50 px-3',
        p.active ? 'bg-sky-500/15' : 'hover:bg-accent/60',
      )}
    >
      <div
        className={cn('truncate text-[22px] leading-7 transition-opacity', ready ? 'opacity-100' : 'opacity-0')}
        style={{ fontFamily: `"${e.f}"`, fontWeight: nearestWeight(e, 700) }}
      >
        {p.sample || e.f}
      </div>
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="truncate">{e.f}</span>
        <span className="opacity-50">·</span>
        <span>{e.s === 'g' ? 'Google' : 'Fontshare'}</span>
        <span className="opacity-50">·</span>
        <span>{e.w.length * (e.i ? 2 : 1)} styles</span>
        <button
          onClick={(ev) => {
            ev.stopPropagation()
            useStore.getState().toggleFav(fontKey(e.s, e.f))
          }}
          className={cn('ml-auto opacity-0 group-hover:opacity-100', p.fav && 'text-amber-400 opacity-100')}
          aria-label="Favorite"
        >
          <Star className="size-3.5" weight={p.fav ? 'fill' : 'regular'} />
        </button>
      </div>
    </div>
  )
})

export function FontBrowser() {
  const [q, setQ] = useState('')
  const [src, setSrc] = useState<(typeof SOURCES)[number]['id']>('picks')
  const [cat, setCat] = useState<(typeof CATS)[number]>('all')
  const [lib, setLib] = useState<(typeof LIBS)[number][0]>('all')
  const filtered = cat !== 'all' || lib !== 'all'
  // The gallery of fonts in real use replaces the list; typing in search goes back to the list.
  const gallery = src === 'inuse' && !q
  const favs = useStore((s) => s.favs)
  const current = useStore((s) => {
    const l = s.layers.find((x) => x.id === s.selection[0])
    return l ? fontKey(l.source, l.family) : ''
  })
  const sample = useStore((s) => {
    const l = s.layers.find((x) => x.id === s.selection[0])
    const t = l?.text.split('\n')[0].slice(0, 28) ?? ''
    return l?.uppercase ? t.toUpperCase() : t
  })
  const hasSelection = useStore((s) => s.selection.length > 0)

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return FONTS.filter((e) => {
      if (lib !== 'all' && e.s !== lib) return false
      if (needle) return e.f.toLowerCase().includes(needle) && (cat === 'all' || e.c === cat)
      if (src === 'picks' && !PICKS.has(e.f)) return false
      if (src === 'fav' && !favs.includes(fontKey(e.s, e.f))) return false
      return cat === 'all' || e.c === cat
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, src, cat, lib, src === 'fav' ? favs : null])

  const parent = useRef<HTMLDivElement>(null)
  const virt = useVirtualizer({ count: list.length, getScrollElement: () => parent.current, estimateSize: () => 60, overscan: 6 })
  const index = list.findIndex((e) => fontKey(e.s, e.f) === current)

  const onKey = (ev: React.KeyboardEvent) => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return
    ev.preventDefault()
    ev.stopPropagation()
    const next = Math.min(list.length - 1, Math.max(0, index + (ev.key === 'ArrowDown' ? 1 : -1)))
    if (!list[next]) return
    applyFont(list[next])
    virt.scrollToIndex(next, { align: 'auto' })
  }

  return (
    <div className="flex h-full min-h-0 flex-col" onKeyDown={onKey}>
      <div className="space-y-2 border-b p-2">
        <div className="flex gap-1">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${FONTS.length} families`} className="h-8 border-0! bg-accent/60! pl-7 text-xs shadow-none! ring-0! outline-none!" />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost" size="icon-sm" title="Filter fonts" aria-label={filtered ? 'Filter fonts, filters active' : 'Filter fonts'}
                className={cn('shrink-0', filtered ? 'bg-accent text-foreground' : 'text-muted-foreground')}
              >
                <Funnel weight={filtered ? 'fill' : 'regular'} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-36">
              <DropdownMenuLabel className="text-[11px] text-muted-foreground">Library</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={lib} onValueChange={(v) => setLib(v as typeof lib)}>
                {LIBS.map(([id, label]) => (
                  <DropdownMenuRadioItem key={id} value={id} className="text-xs">{label}</DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11px] text-muted-foreground">Category</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={cat} onValueChange={(v) => setCat(v as typeof cat)}>
                {CATS.map((c) => (
                  <DropdownMenuRadioItem key={c} value={c} className="text-xs capitalize">{c}</DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <ToggleGroup
          type="single" size="sm" spacing={1} className="w-full"
          value={q ? '' : src}
          onValueChange={(v) => v && setSrc(v as typeof src)}
        >
          {SOURCES.map((s) => (
            <ToggleGroupItem key={s.id} value={s.id} className="h-6 min-w-0 flex-1 px-1 text-[11px] opacity-60 transition-opacity hover:opacity-100 data-[state=on]:opacity-100" aria-label={s.id === 'fav' || s.id === 'inuse' ? s.label : undefined} title={s.id === 'inuse' ? s.label : undefined}>{s.id === 'fav' ? <Star weight={src === 'fav' && !q ? 'fill' : 'regular'} /> : s.id === 'inuse' ? <Images weight={gallery ? 'fill' : 'regular'} /> : s.label}</ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {gallery && <div className="min-h-0 flex-1"><InUseGallery /></div>}
      <div ref={parent} tabIndex={0} className={cn('min-h-0 flex-1 overflow-y-auto outline-none', gallery && 'hidden')}>
        <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
          {virt.getVirtualItems().map((v) => {
            const e = list[v.index]
            const key = fontKey(e.s, e.f)
            return (
              <div key={key} style={{ position: 'absolute', top: v.start, height: v.size, left: 0, right: 0 }}>
                <Row e={e} active={key === current} fav={favs.includes(key)} sample={sample} onPick={() => applyFont(e)} />
              </div>
            )
          })}
        </div>
        {!list.length && <div className="p-6 text-center text-xs text-muted-foreground">No fonts match.</div>}
      </div>
      <div className={cn('border-t px-3 py-1.5 text-[11px] text-muted-foreground', gallery && 'hidden')}>
        {list.length} families · {hasSelection ? 'click or ↑↓ to apply' : 'select a text layer to apply'}
      </div>
    </div>
  )
}
