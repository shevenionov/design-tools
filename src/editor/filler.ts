import { MICRO, MICRO_IDS, MICRO_SQUARE } from './micro'
import type { Block } from './types'

export interface FillItem {
  role?: string
  name?: string
  symbol?: string
}

const ROLES = [
  'Directed by', 'Written by', 'Produced by', 'Editor', 'Music by', 'Sound design by', 'Graphic designer', 'Key grip by',
  'Steadicam by', 'Best actor', 'Best actress', 'Photographer', 'Gaffer by', 'Casting by', 'Costume design', 'Colorist',
  'Executive producer', 'Production design', 'Cinematography', 'Art director', 'Visual effects', 'Set by', 'Stunts by',
  'Title design', 'Line producer', 'Script supervisor', 'Makeup by', 'Location manager', 'Focus puller', 'Foley artist',
]
const FIRST = [
  'Vincent', 'Sami', 'Bradley', 'John', 'Mike', 'Christian', 'Colin', 'Samantha', 'Eric', 'Jennifer', 'Joy', 'Andrew',
  'Marcia', 'James', 'Merry', 'Leo', 'Elisabet', 'Caleb', 'George', 'Sydney', 'Nora', 'Idris', 'Yuki', 'Anouk', 'Tomas',
  'Ines', 'Kofi', 'Lena', 'Mateo', 'Priya', 'Soren', 'Wren', 'Dalia', 'Hugo', 'Mira', 'Oskar',
]
const LAST = [
  'Alba', 'Marino', 'Booker', 'Rtahan', 'Adrin', 'Fred', 'Morton', 'Farrell', 'Delgado', 'Wilson', 'Howe', 'Choe',
  'Linklater', 'Winson', 'Cooper', 'Camacho', 'Vaughan', 'Pierce', 'Markham', 'Stamp', 'Okafor', 'Lindqvist', 'Tanaka',
  'Moreau', 'Reyes', 'Castell', 'Adeyemi', 'Brandt', 'Silva', 'Nair', 'Holm', 'Ashby', 'Haddad', 'Varga', 'Kessler',
]
const SPECS: [string, string[]][] = [
  ['Shot on', ['35mm', '16mm', '65mm', 'Super 8', 'VistaVision']],
  ['Aspect ratio', ['2.39:1', '1.85:1', '1.66:1', '4:3']],
  ['Lens', ['Anamorphic', '50mm f/1.4', '85mm T1.5', '28mm T2', '135mm T2']],
  ['Stock', ['Kodak 5219', 'Kodak 7222', 'Tri-X', 'Ektachrome', 'Double-X']],
  ['Frame rate', ['24 fps', '18 fps', '48 fps']],
  ['Sound', ['Dolby Atmos', 'Mono', 'Stereo', '5.1 surround']],
  ['Color', ['Technicolor', 'Black & white', 'Bleach bypass', 'Photochemical']],
  ['Runtime', ['94 min', '112 min', '127 min', '148 min']],
  ['Print', ['70mm', '4K DCP', '35mm release']],
  ['Shutter', ['180°', '90°', '45°']],
  ['Reel', ['01', '02', '03', '04', '05', '06']],
  ['Edition', ['Director’s cut', 'Theatrical', 'Restored']],
]
const PLACES = [
  'Reykjavík', 'Lisbon', 'Kyoto', 'Marrakesh', 'Oslo', 'Buenos Aires', 'Tbilisi', 'Hanoi', 'Valparaíso', 'Tangier',
  'Trieste', 'Montevideo', 'Sapporo', 'Odesa', 'Lagos', 'Kraków', 'Havana', 'Seoul', 'Naples', 'Tromsø', 'Dakar',
  'Mojave Desert', 'Black Sea', 'Atacama', 'North Atlantic', 'Faroe Islands', 'Patagonia', 'Sahara', 'Baltic Coast',
]
const WORDS = [
  'silence', 'memory', 'distance', 'echo', 'shadow', 'signal', 'static', 'horizon', 'fever', 'tide', 'ash', 'velvet',
  'neon', 'dust', 'mirror', 'ghost', 'orbit', 'pulse', 'hollow', 'ember', 'drift', 'vertigo', 'midnight', 'salt',
  'glass', 'thunder', 'paradise', 'rust', 'halo', 'requiem', 'void', 'bloom', 'cipher', 'mercy', 'gravity', 'afterglow',
]
const CODE_KEYS = ['No.', 'Ref', 'Cat.', 'Vol.', 'Lot', 'Batch', 'Serial', 'TC', 'ISO', 'ID', 'Rev', 'Unit', 'File', 'Est.']

export const WORD_SETS: Record<string, string> = {
  specs: 'Film specs', places: 'Places', words: 'Words', codes: 'Codes & numbers', micro: 'Micrographics', credits: 'People credits',
}

export const SYMBOLS: Record<string, string[]> = {
  Square: ['■'], Dot: ['●'], Diamond: ['◆'], Star: ['✦'], Slash: ['/'], Plus: ['+'], Cross: ['×'], Asterisk: ['✱'],
  // "mg:<id>" entries are vector micrographics rather than characters.
  Micrographics: MICRO_IDS.map((id) => `mg:${id}`),
  Mixed: ['■', '●', '◆', '✦', '+', '×', '/', '✱', '▲', '◐', '→', '№', '©', '®', '§', '¶', '†'],
}

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const DATA = [
  'MODULE B43|PORT: 07', 'OUTPUT: DIGITAL|INDEX 00030741', 'OFFLINE : STANDBY|DATA.043.XML', 'RELAY LINK|VOLTAGE: 4.1V',
  'CHECKSUM: OK|LATENCY: 6MS', 'VECTOR PATH|RATE: CONSTANT', 'SIGNAL LOST|RETRY 03/05', 'UNIT 12|STATE: IDLE',
  'VARIANT 033', 'SYSTEM REBOOT', 'ALL RIGHTS RESERVED', 'NOT FOR RESALE', 'SIDE A|33 RPM', 'REEL 04|TAKE 12',
]

/** Gives micrographics that carry a label or pattern a random one, as "mg:<id>:<text>". */
function labeller(rand: () => number) {
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]
  const digits = (n: number) => Array.from({ length: n }, () => Math.floor(rand() * 10)).join('')
  return (sym: string) => {
    switch (sym) {
      case 'mg:pill': return `${sym}:${1900 + Math.floor(rand() * 130)}`
      case 'mg:letters': return `${sym}:${pick(['LOGIC', 'DATA', 'VOID', 'FILM', 'CINE', 'SYNC', 'NULL', 'ECHO', 'AZ', 'XY'])}`
      case 'mg:tag': return `${sym}:${pick(['4K', 'HD', '35MM', 'XX', 'PG', 'NO.7', 'A/B', '18+', 'STEREO', 'ONLINE'])}`
      case 'mg:stamp': return `${sym}:${pick(['R', 'A', 'X', '®', '©', '7', 'M', 'TM'])}`
      case 'mg:btext': return `${sym}:${pick(['?', '+', 'OK', '01', '!', 'REC', 'PROCESSING'])}`
      case 'mg:data': return `${sym}:${pick(DATA)}`
      case 'mg:bignum': return `${sym}:${digits(3)}`
      case 'mg:pixel':
      case 'mg:pixdot': return `${sym}:${1 + Math.floor(rand() * 510)}`
      default: return sym
    }
  }
}

export interface Placed {
  sym: string
  /** cell column, row, column span and row span */
  c: number
  r: number
  cw: number
  ch: number
}

/**
 * Packs micrographics onto a grid of square cells. Most marks take one row; some grow to 2 to 4 rows and
 * as many columns as their shape needs, so larger blocks get larger features.
 */
export function packMicro(block: Block, size: number, lineHeight: number) {
  const rand = rng(block.seed)
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]
  const labelled = labeller(rand)
  const gy = Math.max(2, size * (lineHeight - 1))
  const cols = Math.max(1, Math.floor((block.w + gy) / (size + gy)))
  const rows = Math.max(1, Math.floor((block.h + gy) / (size + gy)))
  const gx = block.justify && cols > 1 ? (block.w - cols * size) / (cols - 1) : gy
  const big = block.big ?? 0.35
  const used = new Uint8Array(cols * rows)
  const free = (c: number, r: number, cw: number, ch: number) => {
    if (c + cw > cols || r + ch > rows) return false
    for (let y = r; y < r + ch; y++) for (let x = c; x < c + cw; x++) if (used[y * cols + x]) return false
    return true
  }
  const items: Placed[] = []
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (used[r * cols + c]) continue
      let sym = labelled(`mg:${pick(MICRO_IDS)}`)
      const [, id, text] = sym.split(':')
      const aspect = MICRO[id].draw((text ?? '').toUpperCase())[0] / 24
      let ch = rand() < big ? 2 + Math.floor(rand() * rand() * 3) : 1
      let cw = 1
      for (; ch >= 1; ch--) {
        const width = aspect * (ch * size + (ch - 1) * gy)
        cw = Math.max(1, Math.ceil((width - size * 0.15 + gx) / (size + gx)))
        if (free(c, r, cw, ch)) break
      }
      if (ch < 1) {
        // Nothing this wide fits here: plug the gap with a square mark.
        sym = `mg:${pick(MICRO_SQUARE)}`
        cw = ch = 1
      }
      for (let y = r; y < r + ch; y++) for (let x = c; x < c + cw; x++) used[y * cols + x] = 1
      items.push({ sym, c, r, cw, ch })
    }
  return { items, cols, rows, gx, gy }
}

/** Splits pasted text into phrases; "Role: Name" and "Role by Name" keep their two-tone styling. */
function parse(text: string, rand: () => number): FillItem[] {
  let parts = text.split(/[\n,;|•·]+/).map((s) => s.trim()).filter(Boolean)
  if (parts.length === 1) {
    // One long run of words: break it into short random phrases.
    const words = parts[0].split(/\s+/)
    if (words.length > 4) {
      parts = []
      for (let i = 0; i < words.length; ) {
        const n = 1 + Math.floor(rand() * 3)
        parts.push(words.slice(i, i + n).join(' '))
        i += n
      }
    }
  }
  return parts.map((p) => {
    const m = p.match(/^(.+?):\s*(.+)$/) ?? p.match(/^(.+?\bby)\s+(.+)$/i)
    return m ? { role: m[1], name: m[2] } : { name: p }
  })
}

/** Deterministic list of words and symbols, long enough to overflow the block so every visible row is full. */
export function fillItems(block: Block, text: string, size: number, lineHeight: number): FillItem[] {
  const rand = rng(block.seed)
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]
  const labelled = labeller(rand)
  const source = block.mode === 'text' && text.trim() ? parse(text, rand) : null
  const syms = SYMBOLS[block.symbol] ?? []
  const rows = Math.max(1, Math.floor(block.h / (size * lineHeight)))
  // Rough glyph budget: narrow faces fit about 3 characters per em, so overshoot generously.
  const budget = Math.min(20000, (block.w / size) * 3.5 * (rows + 1))
  const out: FillItem[] = []
  let used = 0
  let i = Math.floor(rand() * 1000)
  let order: FillItem[] = []
  while (used < budget && out.length < 3000) {
    let item: FillItem
    if (source) {
      if (!order.length) order = [...source].sort(() => rand() - 0.5)
      item = order.pop()!
    } else {
      i++
      const n = (max: number, pad = 0) => String(Math.floor(rand() * max)).padStart(pad, '0')
      if (block.mode === 'micro') item = { symbol: labelled(`mg:${pick(MICRO_IDS)}`) }
      else if (block.mode === 'specs') {
        const [role, values] = SPECS[i % SPECS.length]
        item = { role, name: pick(values) }
      }
      else if (block.mode === 'places')
        item = rand() < 0.5
          ? { role: `${n(90)}°${n(60, 2)}′${pick(['N', 'S'])}`, name: pick(PLACES) }
          : { name: pick(PLACES) }
      else if (block.mode === 'words') item = { name: Array.from({ length: 1 + Math.floor(rand() * 2) }, () => pick(WORDS)).join(' ') }
      else if (block.mode === 'codes')
        item = pick([
          () => ({ role: pick(CODE_KEYS), name: `${n(1000, 3)}-${n(100, 2)}` }),
          () => ({ role: 'TC', name: `${n(24, 2)}:${n(60, 2)}:${n(60, 2)}:${n(24, 2)}` }),
          () => ({ role: pick(CODE_KEYS), name: `${String.fromCharCode(65 + Math.floor(rand() * 26))}${n(10000, 4)}` }),
          () => ({ name: `${1900 + Math.floor(rand() * 127)}` }),
          () => ({ name: `${n(100, 2)}.${n(100, 2)}.${n(100, 2)}` }),
        ])()
      else item = { role: ROLES[i % ROLES.length], name: `${pick(FIRST)} ${pick(LAST)}` }
    }
    out.push(item)
    used += (item.role?.length ?? 0) * block.roleScale + (item.name?.length ?? 0) + (item.symbol ? 1.5 : 0) + block.gap * 2
    if (syms.length && rand() < block.density) {
      out.push({ symbol: labelled(pick(syms)) })
      used += 1 + block.gap * 2
    }
  }
  return out
}
