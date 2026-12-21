import type { ReactNode } from 'react'

interface Glyph {
  label: string
  /** Default label for glyphs that carry text or a pattern. Its presence marks the glyph as editable. */
  text?: string
  /** Returns the viewBox width (height is always 24) and the drawing. */
  draw: (text: string) => [number, ReactNode]
}

const F = { fill: 'currentColor', stroke: 'none' } as const
/** Solid body: filled at normal size, drawn as an outline once the mark is enlarged, so big marks don't turn into heavy slabs. */
const S = { style: { fill: 'var(--mf)', stroke: 'var(--ms)' } } as const
const T = (x: number, s: string, size = 9, y = 12, anchor: 'middle' | 'start' = 'middle') => (
  <text x={x} y={y} textAnchor={anchor} dominantBaseline="central" fontSize={size} letterSpacing={0} {...F}>
    {s}
  </text>
)
const g = (label: string, w: number, body: ReactNode): Glyph => ({ label, draw: () => [w, body] })
const polar = (n: number, r: number, cx = 12, cy = 12, rot = -90) =>
  Array.from({ length: n }, (_, i) => {
    const a = ((rot + (i * 360) / n) * Math.PI) / 180
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const
  })
const pts = (p: (readonly [number, number])[]) => p.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
const SPARK = 'M12 1C12.8 8 16 11.2 23 12 16 12.8 12.8 16 12 23 11.2 16 8 12.8 1 12 8 11.2 11.2 8 12 1z'
const ARROW = 'M1 9h23V3l15 9-15 9v-6H1z'
/** 3×3 on/off pattern from the low nine bits of a number. */
const bits = (t: string) => {
  const n = (parseInt(t, 10) || 341) & 511
  return Array.from({ length: 9 }, (_, i) => (n >> i) & 1).map((on, i) => (on ? ([i % 3, Math.floor(i / 3)] as const) : null)).filter((x) => !!x)
}

/** Small vector marks drawn in the layer's color on a 24-unit-tall canvas. All original, generic shapes. */
export const MICRO: Record<string, Glyph> = {
  // Globes and spheres
  globe: g('Globe', 24, <><circle cx="12" cy="12" r="10" /><ellipse cx="12" cy="12" rx="4.2" ry="10" /><path d="M2 12h20M3.6 7h16.8M3.6 17h16.8" /></>),
  globe2: g('Wire globe', 24, <><circle cx="12" cy="12" r="10.5" /><ellipse cx="12" cy="12" rx="7.5" ry="10.5" /><ellipse cx="12" cy="12" rx="3.5" ry="10.5" /><path d="M12 1.5v21M1.5 12h21M3 6.5h18M3 17.5h18" /></>),
  sphere: g('Sphere', 24, <><circle cx="12" cy="12" r="10.5" />{[8, 5.5, 3].map((ry) => <ellipse key={ry} cx="12" cy="12" rx="10.5" ry={ry} />)}</>),
  orbit: g('Orbit', 40, <>{[10.5, 8, 5.5, 3].map((ry) => <ellipse key={ry} cx="20" cy="12" rx="19" ry={ry} />)}<circle cx="20" cy="12" r="1.6" {...S} /></>),
  torus: g('Torus', 40, <>{Array.from({ length: 9 }, (_, i) => <ellipse key={i} cx={6 + i * 3.5} cy="12" rx="5" ry="10.5" />)}</>),
  // Labelled marks
  pill: {
    label: 'Numbered pill', text: '2023',
    draw: (t) => {
      const ch = [...(t || '0')]
      const w = ch.length * 19 + 5
      return [w, <><rect x="1" y="1" width={w - 2} height="22" rx="11" />{ch.map((c, i) => <g key={i}><circle cx={12 + i * 19} cy="12" r="7.5" />{T(12 + i * 19, c)}</g>)}</>]
    },
  },
  letters: {
    label: 'Circled letters', text: 'LOGIC',
    draw: (t) => {
      const ch = [...(t || 'A')]
      return [ch.length * 20 + 2, <>{ch.map((c, i) => <g key={i}><circle cx={11 + i * 20} cy="12" r="9.5" />{T(11 + i * 20, c, 10)}</g>)}</>]
    },
  },
  tag: {
    label: 'Label box', text: '4K',
    draw: (t) => {
      const w = Math.max(24, t.length * 7 + 14)
      return [w, <><rect x="1" y="3" width={w - 2} height="18" rx="2.5" />{T(w / 2, t, 10)}</>]
    },
  },
  stamp: {
    label: 'Round stamp', text: 'R',
    draw: (t) => [24, <><circle cx="12" cy="12" r="10.5" /><circle cx="12" cy="12" r="8" strokeDasharray="1.2 1.6" />{T(12, t.slice(0, 2), 9)}</>],
  },
  btext: {
    label: 'Bracket text', text: '?',
    draw: (t) => {
      const w = t.length * 7 + 26
      return [w, <><path d={`M7 3H2v18h5M${w - 7} 3h5v18h-5`} />{T(w / 2, t, 11)}</>]
    },
  },
  data: {
    label: 'Data lines', text: 'MODULE B43|PORT: 07',
    draw: (t) => {
      const lines = t.split('|').slice(0, 2)
      const w = Math.max(...lines.map((l) => l.length)) * 5.9 + 2
      return [w, <>{lines.map((l, i) => <g key={i}>{T(0, l, 9, lines.length > 1 ? 6.5 + i * 11 : 12, 'start')}</g>)}</>]
    },
  },
  bignum: {
    label: 'Big number', text: '009',
    draw: (t) => {
      const w = t.length * 12.5 + 2
      return [w, <>{T(w / 2, t, 19, 9)}<rect x="1" y="19.5" width={w - 2} height="3.5" rx="1.75" /></>]
    },
  },
  pixel: {
    label: 'Pixel pattern', text: '341',
    draw: (t) => [24, <g {...S}>{bits(t).map(([x, y]) => <rect key={`${x}${y}`} x={1 + x * 7.5} y={1 + y * 7.5} width="7" height="7" />)}</g>],
  },
  pixdot: {
    label: 'Dot pattern', text: '186',
    draw: (t) => [24, <g {...S}>{bits(t).map(([x, y]) => <circle key={`${x}${y}`} cx={4.5 + x * 7.5} cy={4.5 + y * 7.5} r="3.7" />)}</g>],
  },
  // Targets and rings
  crosshair: g('Crosshair', 24, <><circle cx="12" cy="12" r="6.5" /><path d="M12 1v8M12 15v8M1 12h8M15 12h8" /></>),
  register: g('Registration mark', 24, <><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="3" {...S} /><path d="M12 1v22M1 12h22" /></>),
  rings: g('Rings', 24, <><circle cx="12" cy="12" r="10.5" /><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2.5" /></>),
  half: g('Half circle', 24, <><circle cx="12" cy="12" r="10" /><path d="M12 2a10 10 0 0 1 0 20z" {...S} /></>),
  target: g('Square target', 24, <><rect x="2" y="2" width="20" height="20" /><circle cx="12" cy="12" r="4.5" {...S} /></>),
  bullseye: g('Bullseye', 24, <><circle cx="12" cy="12" r="10.5" /><circle cx="12" cy="12" r="3.5" {...S} /></>),
  xcircle: g('Crossed circle', 24, <><circle cx="12" cy="12" r="10.5" /><path d="M4.6 4.6l14.8 14.8M19.4 4.6L4.6 19.4" /></>),
  pluscircle: g('Plus circle', 24, <><circle cx="12" cy="12" r="10.5" /><path d="M12 6v12M6 12h12" /></>),
  minuscircle: g('Minus circle', 24, <><circle cx="12" cy="12" r="10.5" /><path d="M6 12h12" /></>),
  dotring: g('Dot ring', 24, <g {...S}>{polar(12, 9.8).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.4" />)}</g>),
  tickring: g('Tick ring', 24, <circle cx="12" cy="12" r="9" style={{ strokeWidth: 'calc(var(--sw) * 2.67)' }} strokeDasharray="0.9 1.46" strokeLinecap="butt" />),
  venn: g('Overlap', 36, <><circle cx="12" cy="12" r="10.5" /><circle cx="24" cy="12" r="10.5" /></>),
  eye: g('Eye', 32, <><path d="M1 12C6 4 11 1.5 16 1.5S26 4 31 12c-5 8-10 10.5-15 10.5S6 20 1 12z" /><circle cx="16" cy="12" r="4.5" {...S} /></>),
  smiley: g('Smiley', 24, <><circle cx="12" cy="12" r="10.5" /><circle cx="8.5" cy="9.5" r="1.4" {...S} /><circle cx="15.5" cy="9.5" r="1.4" {...S} /><path d="M7 14.5a5.4 5.4 0 0 0 10 0" /></>),
  // Stars and flowers
  burst: g('Burst', 24, <path d="M12 1v22M1 12h22M4.2 4.2l15.6 15.6M19.8 4.2L4.2 19.8M7.8 1.8l8.4 20.4M16.2 1.8L7.8 22.2M1.8 7.8l20.4 8.4M1.8 16.2l20.4-8.4" />),
  sparkle: g('Sparkle', 24, <path d={SPARK} {...S} />),
  sparkline: g('Sparkle outline', 24, <path d={SPARK} />),
  star8: g('Thin star', 24, <path d="M12 1v22M1 12h22M6 6l12 12M18 6L6 18" />),
  asterisk: g('Asterisk', 24, <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" strokeLinecap="butt" />),
  flower: g('Flower', 24, <g {...S}>{polar(4, 6).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5.6" />)}</g>),
  petals: g('Petals', 24, <>{[0, 90, 180, 270].map((r) => <ellipse key={r} cx="12" cy="6.3" rx="3.4" ry="5.3" transform={`rotate(${r} 12 12)`} />)}</>),
  clover: g('Clover', 24, <><path d="M6 6l12 12M18 6L6 18" style={{ strokeWidth: 'calc(var(--sw) * var(--bold))' }} />{polar(4, 8.5, 12, 12, 45).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.6" {...S} />)}</>),
  cog: g('Cog', 24, <><polygon points={pts(polar(24, 11).map(([x, y], i) => (i % 2 ? ([12 + (x - 12) * 0.74, 12 + (y - 12) * 0.74] as const) : ([x, y] as const))))} {...S} /></>),
  // Arrows
  arrow: g('Arrow badge', 24, <><circle cx="12" cy="12" r="10.5" /><path d="M8 16l8-8M9.5 8H16v6.5" /></>),
  arrowlong: g('Long arrow', 48, <path d="M1 12h45M38 5l8 7-8 7" />),
  arrowbold: g('Bold arrow', 40, <path d={ARROW} {...S} />),
  arrowline: g('Outline arrow', 40, <path d={ARROW} />),
  arrowup: g('Up arrow', 24, <path d="M12 22V3M4.5 10.5L12 3l7.5 7.5" />),
  arrowcorner: g('Corner arrow', 24, <path d="M20 4L5 19M5 7.5V19h11.5" strokeLinecap="butt" strokeLinejoin="miter" />),
  expand: g('Expand', 24, <path d="M2 8V2h6M2 2l7 7M22 8V2h-6M22 2l-7 7M2 16v6h6M2 22l7-7M22 16v6h-6M22 22l-7-7" />),
  chevrons: g('Chevrons', 34, <g {...S}>{[0, 1, 2].map((i) => <path key={i} d={`M${9 + i * 10} 2l-8 10 8 10h5l-8-10 8-10z`} />)}</g>),
  cycle: g('Cycle', 24, <><path d="M3 10a9.5 9.5 0 0 1 17-3M21 14a9.5 9.5 0 0 1-17 3" /><path d="M20.5 2v5.5H15M3.5 22v-5.5H9" /></>),
  // Frames and boxes
  brackets: g('Corner brackets', 30, <><path d="M1 8V2h6M23 2h6v6M29 16v6h-6M7 22H1v-6" /><circle cx="15" cy="12" r="1.6" {...S} /></>),
  focus: g('Focus frame', 30, <><path d="M8 2H4a3 3 0 0 0-3 3v14a3 3 0 0 0 3 3h4M22 2h4a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3h-4" /><circle cx="15" cy="12" r="2.6" {...S} /></>),
  diag: g('Split square', 24, <><rect x="1.5" y="1.5" width="21" height="21" /><path d="M1.5 22.5l21-21v21z" {...S} /></>),
  cutcircle: g('Circle in square', 24, <path fillRule="evenodd" d="M1 1h22v22H1zM12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z" {...S} />),
  cuttri: g('Triangle in square', 24, <path fillRule="evenodd" d="M1 1h22v22H1zM12 6l7 12H5z" {...S} />),
  squares: g('Nested squares', 24, <><rect x="1.5" y="1.5" width="21" height="21" /><rect x="6" y="6" width="12" height="12" /><rect x="10" y="10" width="4" height="4" {...S} /></>),
  slashbox: g('Slashed box', 24, <><rect x="1.5" y="1.5" width="21" height="21" rx="3" /><path d="M6 18L18 6M6 12l6-6M12 18l6-6" /></>),
  cross: g('Outline cross', 24, <path d="M9 1.5h6V9h7.5v6H15v7.5H9V15H1.5V9H9z" />),
  warning: g('Warning', 26, <><path d="M13 2l11.5 20h-23z" /><path d="M13 9v6" /><circle cx="13" cy="18.3" r="1.3" {...S} /></>),
  cube: g('Cube', 24, <path d="M12 1.5l9.5 5.2v10.6L12 22.5l-9.5-5.2V6.7zM2.5 6.7l9.5 5.3 9.5-5.3M12 12v10.5" />),
  hex: g('Hex web', 26, <><polygon points={pts(polar(6, 11.5, 13, 12, 0))} /><polygon points={pts(polar(6, 6, 13, 12, 0))} />{polar(3, 11.5, 13, 12, 0).map(([x, y], i) => <path key={i} d={`M${x} ${y}L${26 - x} ${24 - y}`} />)}</>),
  nodes: g('Nodes', 24, <>{polar(6, 6.8).map(([x, y], i) => <path key={i} d={`M12 12L${x} ${y}`} />)}{polar(6, 9.5).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.2" />)}<circle cx="12" cy="12" r="2.6" {...S} /></>),
  // Strips and meters
  dots: g('Dot grid', 24, <g {...S}>{[4, 12, 20].flatMap((x) => [4, 12, 20].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.8" />))}</g>),
  dots3: g('Ellipsis', 24, <g {...S}>{[4, 12, 20].map((x) => <circle key={x} cx={x} cy="12" r="2.2" />)}</g>),
  plusgrid: g('Plus grid', 48, <path d={[4, 14, 24, 34, 44].flatMap((x) => [6, 18].map((y) => `M${x - 3.5} ${y}h7M${x} ${y - 3.5}v7`)).join('')} />),
  barcode: {
    label: 'Barcode',
    draw: () => {
      const bars = [2, 1, 1, 3, 1, 2, 1, 1, 2, 3, 1, 1, 2, 1, 3, 1, 1, 2]
      let x = 0
      return [46, <g {...S}>{bars.map((b, i) => { const r = <rect key={i} x={x} y="2" width={b} height="20" />; x += b + 1; return i % 2 ? null : r })}</g>]
    },
  },
  equalizer: g('Equalizer', 44, <g {...S}>{[8, 13, 18, 11, 20, 9, 15, 7, 12, 5, 3].map((h, i) => <rect key={i} x={i * 4} y={22 - h} width="3" height={h} />)}</g>),
  checker: g('Checker strip', 48, <g {...S}>{Array.from({ length: 8 }, (_, i) => <rect key={i} x={i * 6} y={i % 2 ? 12 : 6} width="6" height="6" />)}</g>),
  slashes: g('Slash strip', 48, <g {...S}>{Array.from({ length: 10 }, (_, i) => <path key={i} d={`M${i * 4.6} 20l4-16h2.6l-4 16z`} />)}</g>),
  wave: g('Wave', 40, <path d="M1 12c3.2-9 6.3-9 9.5 0s6.3 9 9.5 0 6.3-9 9.5 0 6.3 9 9.5 0" />),
  waves: g('Waves', 34, <path d={[6, 12, 18].map((y) => `M1 ${y}c5.5-5 10.5-5 16 0s10.500 5 16 0`).join('')} />),
  ticks: g('Ruler', 48, <path d={Array.from({ length: 13 }, (_, i) => `M${1 + i * 3.83} 22V${i % 4 ? 13 : 4}`).join('')} />),
  linedot: g('Line and dot', 48, <><path d="M5 12h41M46 7v10" /><circle cx="4" cy="12" r="3" {...S} /></>),
  dumbbell: g('Link', 40, <><path d="M7 12h26" style={{ strokeWidth: 'calc(var(--sw) * var(--bold))' }} /><circle cx="7" cy="12" r="6" {...S} /><circle cx="33" cy="12" r="6" {...S} /></>),
  capsule: g('Capsule', 44, <rect x="1" y="7" width="42" height="10" rx="5" />),
  toggle: g('Toggle', 40, <><rect x="1" y="3" width="38" height="18" rx="9" /><circle cx="29" cy="12" r="5.5" {...S} /></>),
  progress: g('Progress', 48, <><rect x="0" y="5" width="8" height="14" rx="2" {...S} /><rect x="10" y="5" width="8" height="14" rx="2" {...S} /><rect x="20.750" y="5.75" width="26.500" height="12.500" rx="2" /></>),
  lines: g('Rule lines', 48, <path d="M1 5h46M1 12h30M1 19h18" />),
  // Wireframes
  grid: g('Perspective grid', 44, <path d={[...[0, 5.5, 11, 16.5, 22, 27.5, 33, 38.5, 44].map((x) => `M${22 + (x - 22) * 0.22} 5L${x} 23`), ...[5, 8, 12.5, 23].map((y) => { const k = 0.22 + (0.78 * (y - 5)) / 18; return `M${22 - 22 * k} ${y}H${22 + 22 * k}` })].join('')} />),
  curve: g('Curve plot', 32, <><rect x="1" y="1" width="30" height="22" /><path d="M11 1v22M21 1v22M1 8.300h30M1 15.700h30" style={{ strokeWidth: 'calc(var(--sw) * 0.4)' }} /><path d="M2 21c8 0 9-17 14-17s6 17 14 17" /></>),
  funnel: g('Funnel', 30, <>{[2, 6, 10].map((y, i) => <ellipse key={y} cx="15" cy={y + 2} rx={14 - i * 4.500} ry={2.6 - i * 0.7} />)}<path d="M1 4c7 4 11 8 12.500 19M29 4c-7 4-11 8-12.500 19" /></>),
}

export const MICRO_IDS = Object.keys(MICRO)
/** Marks that fit a single square cell, used to plug gaps when packing. */
export const MICRO_SQUARE = MICRO_IDS.filter((id) => !MICRO[id].text && MICRO[id].draw('')[0] <= 26)

/** Renders a micrographic one em tall, in the current text color. `scale` is how many times larger than one cell the mark is drawn; strokes are divided by it so every mark keeps the same line weight. */
export function Micro({ id, text, scale = 1 }: { id: string; text?: string; scale?: number }) {
  const glyph = MICRO[id] ?? MICRO.globe
  const big = scale > 1.5
  const [w, body] = glyph.draw((text || glyph.text || '').toUpperCase())
  return (
    <svg
      viewBox={`0 0 ${w} 24`} fill="none" stroke="currentColor"
      strokeLinecap="round" strokeLinejoin="round"
      style={{
        ['--sw' as string]: 1.5 / scale, ['--mf' as string]: big ? 'none' : 'currentColor', ['--ms' as string]: big ? 'currentColor' : 'none',
        ['--bold' as string]: big ? 1 : 3, strokeWidth: 'var(--sw)', display: 'block', overflow: 'visible', width: `${w / 24}em`, height: '1em', flexShrink: 0 }}
    >
      {body}
    </svg>
  )
}
