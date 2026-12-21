export type Align = 'left' | 'center' | 'right'
export type Tool = 'select' | 'text' | 'block' | 'frame' | 'hand'
/** g = Google Fonts, f = Fontshare, x = an open-licensed font file referenced from the In use gallery */
export type FontSource = 'g' | 'f' | 'x'

export interface Grid {
  visible: boolean
  snap: boolean
  cols: number
  rows: number
  margin: number
  gutter: number
  center: boolean
  color: string
  /** Padding guides: four lines inset by this percentage of the frame's width and height. 0 or missing = off. */
  pad?: number
}

export interface Frame {
  id: string
  name: string
  x: number
  y: number
  w: number
  h: number
  bg: string
  image: string
  imageDim: number
  grain: number
  grid: Grid
}

/** Turns a text layer into a box that is filled edge to edge with words and symbols. */
export interface Block {
  w: number
  h: number
  /** text = phrases from the layer's own text; anything else names a generated word set (see WORD_SETS) */
  mode: 'text' | 'specs' | 'places' | 'words' | 'codes' | 'micro' | 'credits'
  seed: number
  symbol: string
  /** chance of a symbol after each phrase, 0..1 */
  density: number
  roleScale: number
  /** gap between phrases in em */
  gap: number
  justify: boolean
  /** micrographics only: how often a mark grows across several cells, 0..1 */
  big?: number
}

export interface TextLayer {
  id: string
  frameId: string
  text: string
  /** Anchor point in frame coordinates. The anchor follows `align` (left edge, center or right edge) and sits at the top of the text box. */
  x: number
  y: number
  align: Align
  family: string
  source: FontSource
  weight: number
  italic: boolean
  size: number
  tracking: number
  lineHeight: number
  uppercase: boolean
  color: string
  opacity: number
  rotation: number
  stretch: number
  skew: number
  blur: number
  blurX: number
  blurY: number
  fade: number
  fadeAngle: number
  fadeStart: number
  fadeEnd: number
  /** Lens effects: colour fringing in px, and a warm glow around bright areas (amount, and its radius in px). */
  /** Frame drop: the layer's own frame rate. Its motion, video, GIF and code step at this rate. 0 or unset = smooth. */
  /** Layers sharing a group id are selected and moved as one. */
  group?: string
  /** A locked layer cannot be picked on the canvas; it is still selectable from the layers panel. */
  locked?: boolean
  fps?: number
  chroma?: number
  halation?: number
  halationSize?: number
  /** Speckle eaten into the layer after blurring, 0..1, and its grain size in px. */
  grain?: number
  grainSize?: number
  /** dissolve = soft edges break into specks; speckle = dots cut out everywhere; film = both */
  grainType?: 'dissolve' | 'speckle' | 'film'
  visible: boolean
  /** The layer's motion loop, if it has one. */
  anim?: Anim
  block?: Block
  /**
   * Code that draws the layer: a GLSL fragment shader or a 2D-canvas script, in a w×h box at `size` percent.
   * p1..p8 are free 0..1 parameters handed to the code, kept on the layer so they can be keyframed.
   */
  code?: { kind: 'shader' | 'canvas'; src: string; w: number; h: number; names?: string[] }
  p1?: number
  p2?: number
  p3?: number
  p4?: number
  p5?: number
  p6?: number
  p7?: number
  p8?: number
  /**
   * A shader-drawn light burst. The layer draws it instead of text, in a w×h box at `size` percent.
   * Its controls are the optional properties below, kept on the layer itself so they can be keyframed.
   */
  light?: { w: number; h: number; seed: number }
  rays?: number
  rayWidth?: number
  burst?: number
  dashes?: number
  core?: number
  glow?: number
  aberration?: number
  spin?: number
  twist?: number
  flow?: number
  /** A dropped image, GIF or video. The layer draws it instead of text, at `size` percent of its natural size. */
  media?: Media
  /** Micrographic id (see MICRO). The layer draws that mark instead of text; `text` is the mark's label, if it has one. */
  graphic?: string
}

/** A dropped file. The bytes are kept in IndexedDB under `id`; w and h are its natural pixel size. */
export interface Media {
  id: string
  kind: 'image' | 'gif' | 'video'
  name: string
  w: number
  h: number
  /** SVGs only: draw the artwork as a single flat shape in the layer's colour instead of its own colours. */
  tint?: boolean
}

/** Layer properties that can be keyframed: every numeric one, plus colour. */
export type AnimKey =
  | 'x' | 'y' | 'size' | 'tracking' | 'stretch' | 'skew' | 'rotation' | 'opacity'
  | 'blur' | 'blurX' | 'blurY' | 'fade' | 'fadeAngle' | 'fadeStart' | 'fadeEnd' | 'grain' | 'grainSize' | 'lineHeight' | 'color' | 'chroma' | 'halation' | 'halationSize'
  | 'p1' | 'p2' | 'p3' | 'p4' | 'p5' | 'p6' | 'p7' | 'p8'
  | 'rays' | 'rayWidth' | 'burst' | 'dashes' | 'core' | 'glow' | 'aberration' | 'spin' | 'twist' | 'flow'

/** A value at a position inside the loop, t in 0..1. Colours are hex strings, everything else a number. */
export interface Keyframe {
  t: number
  v: number | string
}

/** A layer's own loop: its length in bars of the global tempo, and one keyframe track per animated property. */
export interface Anim {
  bars: number
  /** beats to wait before the loop starts, so equal loops can be staggered */
  offset: number
  ease: 'smooth' | 'linear' | 'hold'
  tracks: Partial<Record<AnimKey, Keyframe[]>>
}

export interface Doc {
  frames: Frame[]
  layers: TextLayer[]
}

export interface View {
  x: number
  y: number
  zoom: number
}

export interface Guides {
  frameId: string
  v: number[]
  h: number[]
  /** extra guide segments in canvas coordinates, [x1, y1, x2, y2]; used when frames snap to each other */
  lines?: [number, number, number, number][]
}
