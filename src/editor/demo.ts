import type { Doc, Frame, TextLayer } from './types'

const grid = { visible: false, snap: true, cols: 12, rows: 0, margin: 96, gutter: 24, center: true, color: '#ffe652' }
const frame = (p: Partial<Frame>): Frame => ({
  id: '', name: 'Frame', x: 0, y: 0, w: 1920, h: 1080, bg: '#000000', image: '', imageDim: 0, grain: 0.14,
  grid: { ...grid }, ...p,
})
const text = (p: Partial<TextLayer>): TextLayer => ({
  id: '', frameId: '', text: '', x: 960, y: 0, align: 'center', family: 'Archivo', source: 'g', weight: 700,
  italic: false, size: 24, tracking: 0, lineHeight: 1, uppercase: false, color: '#ffffff', opacity: 1, rotation: 0,
  stretch: 1, skew: 0, blur: 0, blurX: 0, blurY: 0, fade: 0, fadeAngle: 90, fadeStart: 30, fadeEnd: 80, visible: true,
  ...p,
})

/** Starter document: three title cards that show off the blur controls. */
export function demoDoc(): Doc {
  const red = '#ff2a1f'
  return {
    frames: [
      frame({ id: 'f1', name: 'Famous' }),
      frame({ id: 'f2', name: 'Cinematic', x: 2040, bg: '#f2f2f0', grain: 0.08 }),
      frame({ id: 'f3', name: 'Conscience', x: 4080 }),
    ],
    layers: [
      text({ id: 'a1', frameId: 'f1', text: 'MARIO CARTEZ FILM\nSONYA ENTERTAINMENT', y: 200, family: 'Unbounded', weight: 700, size: 20, tracking: 0.12, lineHeight: 1.35, color: red, blur: 0.6 }),
      text({ id: 'a2', frameId: 'f1', text: 'FAMOUS', y: 400, family: 'Unbounded', weight: 800, size: 230, tracking: -0.02, color: red, blur: 5, blurX: 9 }),
      text({ id: 'a3', frameId: 'f1', text: 'AMONG THE WORLD', y: 665, family: 'Unbounded', weight: 800, size: 62, color: red, blur: 2 }),
      text({ id: 'b1', frameId: 'f2', text: 'CREATED BY PIXELS   /   TEXT EFFECTS FOR POSTERS', y: 170, family: 'Oswald', weight: 600, size: 26, tracking: 0.04, color: '#3a3a3a' }),
      text({ id: 'b2', frameId: 'f2', text: 'CINEMATIC', y: 250, family: 'Anton', weight: 400, size: 520, stretch: 0.62, tracking: -0.01, color: '#111111', blur: 1.5, blurY: 14 }),
      text({ id: 'b3', frameId: 'f2', text: 'DIRECTED BY MERRY COOPER      WRITTEN BY MARCIA LINKLATER      MUSIC BY JAMES WINSON', y: 850, family: 'Oswald', weight: 500, size: 20, tracking: 0.06, color: '#3a3a3a' }),
      text({ id: 'c1', frameId: 'f3', text: 'ENEMY WITHOUT A', x: 220, y: 330, align: 'left', family: 'Archivo', weight: 600, italic: true, size: 52, color: '#e8e8e8' }),
      text({ id: 'c2', frameId: 'f3', text: 'CONSCIENCE', x: 212, y: 400, align: 'left', family: 'Archivo', weight: 800, italic: true, size: 250, tracking: -0.03, color: '#f4f4f4', fade: 12, fadeStart: 25, fadeEnd: 75 }),
      text({ id: 'c3', frameId: 'f3', text: 'A FILM BY ANDREW CHOE', x: 220, y: 800, align: 'left', family: 'Archivo', weight: 700, italic: true, size: 44, color: '#f4f4f4' }),
    ],
  }
}
