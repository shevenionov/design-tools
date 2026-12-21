import raw from '@/data/fonts.json'
import inuse from '@/data/inuse.json'
import type { FontSource } from './types'

export interface FontEntry {
  /** family name */
  f: string
  /** source: g = Google Fonts, f = Fontshare */
  s: FontSource
  /** category */
  c: 'sans' | 'serif' | 'display' | 'script' | 'mono'
  /** upright weights */
  w: number[]
  /** has italics */
  i: number
  /** fontshare slug */
  k?: string
}

export const FONTS = raw as unknown as FontEntry[]
export const fontKey = (source: FontSource, family: string) => `${source}:${family}`
const MAP = new Map(FONTS.map((f) => [fontKey(f.s, f.f), f]))

/** A visual showing a free font in use, with credit to whoever made it. See src/data/inuse.json. */
export interface InUse {
  font: string
  fontSource: 'google' | 'fontshare' | 'github' | 'other'
  fontPage: string
  /** direct font file URL for fonts that are on neither Google Fonts nor Fontshare */
  fontFile: string | null
  fontWeight: number | null
  license: string
  licenseUrl: string
  image: string
  imageW: number | null
  imageH: number | null
  cosmosUrl: string | null
  sourceUrl: string
  author: string
  authorUrl: string
  evidence: string
}
export const INUSE = inuse as InUse[]

// Gallery fonts that live outside the two catalogues load straight from their file.
const FILES = new Map<string, string>()
for (const u of INUSE) {
  if (u.fontFile && !MAP.has(fontKey('g', u.font)) && !MAP.has(fontKey('f', u.font))) {
    FILES.set(u.font, u.fontFile)
    MAP.set(fontKey('x', u.font), { f: u.font, s: 'x', c: 'display', w: [u.fontWeight ?? 400], i: 0 })
  }
}

export const findFont = (source: FontSource, family: string) => MAP.get(fontKey(source, family))
/** The catalogue entry a gallery item points at, if its font can be loaded here. */
export const inUseFont = (u: InUse) => findFont('g', u.font) ?? findFont('f', u.font) ?? findFont('x', u.font)

/** Poster-friendly faces surfaced under the "Picks" filter. */
export const PICKS = new Set(
  [
    'Anton', 'Bebas Neue', 'Oswald', 'Archivo Black', 'Archivo Narrow', 'Archivo', 'League Gothic', 'Six Caps', 'Unbounded',
    'Syne', 'Dela Gothic One', 'Rubik Mono One', 'Krona One', 'Michroma', 'Antonio', 'Fjalla One', 'Barlow Condensed',
    'Saira Extra Condensed', 'Sofia Sans Extra Condensed', 'Anybody', 'Bowlby One', 'Climate Crisis', 'Bricolage Grotesque',
    'Instrument Serif', 'Playfair Display', 'DM Serif Display', 'Cormorant Garamond', 'Space Grotesk', 'Inter', 'Inter Tight',
    'Roboto Condensed', 'Monoton', 'Clash Display', 'Cabinet Grotesk', 'Satoshi', 'General Sans', 'Panchang', 'Tanker',
    'Chillax', 'Boska', 'Zodiak', 'Bespoke Serif', 'Khand', 'Switzer', 'Technor', 'Array', 'Stardom', 'Melodrama',
    'Gambarino', 'Erode', 'Big Shoulders Display', 'Lexend Zetta', 'Zen Dots', 'Bodoni Moda', 'Fraunces', 'Abril Fatface',
    'Alfa Slab One', 'Staatliches', 'Teko', 'Pathway Extreme', 'Boldonse', 'Bungee', 'Tilt Warp', 'Encode Sans Expanded',
    'Mona Sans', 'Hubot Sans', 'Montserrat', 'Libre Caslon Display', 'Gloock', 'Space Mono', 'IBM Plex Mono', 'Nippo',
    'Excon', 'Ranade', 'Supreme', 'Sentient', 'Britney', 'Quilon', 'Trench Slab', 'Boxing', 'Kola', 'Bevellier',
  ],
)

function urls(e: FontEntry): string[] {
  if (e.s === 'g') {
    const fam = `https://fonts.googleapis.com/css2?family=${e.f.replace(/ /g, '+')}`
    const up = `${fam}:wght@${e.w.join(';')}&display=swap`
    const all = `${fam}:ital,wght@${[...e.w.map((w) => `0,${w}`), ...e.w.map((w) => `1,${w}`)].join(';')}&display=swap`
    // Not every family has an italic for every weight; fall back to simpler requests if Google rejects one.
    return e.i ? [all, up, `${fam}&display=swap`] : [up, `${fam}&display=swap`]
  }
  const base = 'https://api.fontshare.com/v2/css?f[]='
  const up = `${base}${e.k}@${e.w.join(',')}&display=swap`
  // Fontshare addresses an italic as weight + 1.
  const all = `${base}${e.k}@${e.w.flatMap((w) => [w, w + 1]).join(',')}&display=swap`
  return e.i ? [all, up] : [up]
}

const loading = new Map<string, Promise<void>>()
/** The stylesheet each family actually loaded from, kept so an exported page can link the same one. */
const loaded = new Map<string, string>()

/** What a standalone page needs in its head to show this family: a stylesheet link, or a font-face rule. */
export function fontTag(source: FontSource, family: string) {
  if (source === 'x') {
    const file = FILES.get(family)
    return file ? `<style>@font-face{font-family:${JSON.stringify(family)};src:url(${JSON.stringify(new URL(file, location.href).href)});font-weight:1 1000}</style>` : ''
  }
  const e = findFont(source, family)
  const href = loaded.get(fontKey(source, family)) ?? (e ? urls(e)[0] : '')
  return href ? `<link rel="stylesheet" href="${href.replace(/&/g, '&amp;')}">` : ''
}


function inject(list: string[]): Promise<string> {
  return new Promise((resolve) => {
    const [href, ...rest] = list
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.crossOrigin = 'anonymous'
    link.href = href
    link.onload = () => resolve(href)
    link.onerror = () => {
      link.remove()
      if (rest.length) inject(rest).then(resolve)
      else resolve('')
    }
    document.head.appendChild(link)
  })
}

/** Loads a family's stylesheet once. Font files themselves download lazily per weight in use. */
export function loadFont(source: FontSource, family: string): Promise<void> {
  const e = findFont(source, family)
  if (!e) return Promise.resolve()
  const key = fontKey(source, family)
  let p = loading.get(key)
  if (!p && source === 'x') {
    // One file serves every weight, so no weight is ever synthesised.
    const style = document.createElement('style')
    style.textContent = `@font-face{font-family:${JSON.stringify(family)};src:url(${JSON.stringify(FILES.get(family))});font-weight:1 1000;font-display:swap}`
    document.head.appendChild(style)
    p = document.fonts.load(`16px ${JSON.stringify(family)}`).then(() => {}, () => {})
    loading.set(key, p)
  }
  if (!p) {
    p = inject(urls(e)).then((href) => {
      if (href) loaded.set(key, href)
    })
    loading.set(key, p)
  }
  return p
}

export function nearestWeight(e: FontEntry, weight: number) {
  return e.w.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a), e.w[0])
}

export const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin', 200: 'Extralight', 300: 'Light', 400: 'Regular', 500: 'Medium',
  600: 'Semibold', 700: 'Bold', 800: 'Extrabold', 900: 'Black',
}
