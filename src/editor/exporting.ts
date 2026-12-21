import { toBlob, toPng } from 'html-to-image'
import { fontTag } from './fonts'
import { isSvgMedia } from './media'
import { useStore } from './store'
import type { Doc, TextLayer } from './types'

function download(href: string, name: string) {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.click()
}

export async function exportFrame(frameId: string, pixelRatio = 1) {
  const s = useStore.getState()
  const frame = s.frames.find((f) => f.id === frameId)
  const el = document.querySelector<HTMLElement>(`[data-frame-id="${frameId}"]`)
  if (!frame || !el) return
  await document.fonts.ready
  const url = await toPng(el, {
    pixelRatio,
    width: frame.w,
    height: frame.h,
    style: { outline: 'none', inset: 'auto', left: '0', top: '0', width: `${frame.w}px`, height: `${frame.h}px` },
    filter: (n) => !(n instanceof HTMLElement && n.dataset.exportHide !== undefined),
  })
  download(url, `${frame.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'frame'}${pixelRatio > 1 ? `@${pixelRatio}x` : ''}.png`)
}

export function exportJson() {
  const { frames, layers, bpm } = useStore.getState()
  const blob = new Blob([JSON.stringify({ version: 1, bpm, frames, layers }, null, 2)], { type: 'application/json' })
  download(URL.createObjectURL(blob), 'titles.json')
}

export async function importJson(file: File) {
  const d = JSON.parse(await file.text()) as Doc
  if (!Array.isArray(d.frames) || !Array.isArray(d.layers)) throw new Error('Not a Design Tools file')
  useStore.getState().loadDoc({ frames: d.frames, layers: d.layers })
  const bpm = (d as { bpm?: unknown }).bpm
  if (typeof bpm === 'number') useStore.getState().setBpm(bpm)
}

// ---- Copying a frame for an agent ---------------------------------------------------------------------------
// A picture alone makes an agent guess at fonts, sizes and what is animated. This puts the frame on the clipboard
// as both a PNG and a written description: a readable summary first, then the exact data as JSON.

const round = (n: number) => Math.round(n * 100) / 100

function kindOf(l: TextLayer) {
  if (l.code) return l.code.kind === 'shader' ? 'shader (GLSL fragment shader)' : 'canvas script (JavaScript, 2D canvas)'
  if (l.light) return 'light burst (shader)'
  if (l.media) return /\.svg$/i.test(l.media.name) ? 'vector (SVG)' : l.media.kind
  if (l.graphic) return 'graphic'
  if (l.block) return 'fill block (box filled with words)'
  return 'text'
}

/** What an agent needs to understand one layer, in a few lines. */
function describeLayer(l: TextLayer, box: { x: number; y: number; w: number; h: number } | null, index: number) {
  const out: string[] = []
  const what = l.media ? l.media.name : l.graphic ? l.graphic : l.code?.names ? `knobs: ${l.code.names.join(', ')}` : l.text ? JSON.stringify(l.text) : ''
  out.push(`${index}. ${kindOf(l)}${what ? ` — ${what}` : ''}${l.visible ? '' : ' (hidden)'}`)
  out.push(`   id ${l.id} · position ${round(l.x)}, ${round(l.y)}${box ? ` · drawn box ${Math.round(box.x)}, ${Math.round(box.y)}, ${Math.round(box.w)}×${Math.round(box.h)}` : ''}`)
  if (!l.media && !l.code && !l.light && !l.graphic)
    out.push(`   font ${l.family} ${l.weight}${l.italic ? ' italic' : ''} (${l.source}) · ${round(l.size)}px · tracking ${round(l.tracking)}em · line height ${round(l.lineHeight)} · align ${l.align}${l.uppercase ? ' · uppercase' : ''}`)
  const look = [`colour ${l.color}`]
  if (l.opacity !== 1) look.push(`opacity ${round(l.opacity)}`)
  if (l.rotation) look.push(`rotated ${round(l.rotation)}°`)
  if (l.stretch !== 1) look.push(`stretch ${round(l.stretch)}`)
  if (l.skew) look.push(`skew ${round(l.skew)}°`)
  out.push(`   ${look.join(' · ')}`)
  const fx: string[] = []
  if (l.blur) fx.push(`blur ${round(l.blur)}px`)
  if (l.blurX || l.blurY) fx.push(`motion blur ${round(l.blurX)}×${round(l.blurY)}px`)
  if (l.fade) fx.push(`progressive blur ${round(l.fade)}px at ${round(l.fadeAngle)}°`)
  if (l.chroma) fx.push(`chromatic aberration ${round(l.chroma)}px`)
  if (l.halation) fx.push(`halation ${round(l.halation)}`)
  if (l.grain) fx.push(`grain ${round(l.grain)} (${l.grainType ?? 'dissolve'})`)
  if (l.fps) fx.push(`frame rate dropped to ${l.fps} fps`)
  if (fx.length) out.push(`   effects: ${fx.join(', ')}`)
  if (l.code) {
    const names = l.code.names ?? []
    const vals = (['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'] as const).slice(0, Math.max(4, names.length))
    out.push(`   parameters (0..1): ${vals.map((k, i) => `${names[i] ?? k} ${round(l[k] ?? 0.5)}`).join(', ')}`)
  }
  const tracks = Object.entries(l.anim?.tracks ?? {}).filter(([, k]) => k && k.length)
  if (l.anim && tracks.length) {
    out.push(`   motion: loops every ${l.anim.bars} bar${l.anim.bars === 1 ? '' : 's'}, ${l.anim.ease} easing${l.anim.offset ? `, offset ${l.anim.offset} beats` : ''}`)
    for (const [key, kfs] of tracks) out.push(`     ${key}: ${kfs!.map((k) => `${typeof k.v === 'number' ? round(k.v) : k.v} at ${Math.round(k.t * 100)}%`).join(' → ')}`)
  }
  return out.join('\n')
}

/** The frame as text: a summary to read, then the exact data. Layers are listed front to back. */
export function describeFrame(frameId: string) {
  const s = useStore.getState()
  const frame = s.frames.find((f) => f.id === frameId)
  if (!frame) return ''
  const layers = s.layers.filter((l) => l.frameId === frameId)
  const el = document.querySelector<HTMLElement>(`[data-frame-id="${frameId}"]`)
  const fr = el?.getBoundingClientRect()
  const z = s.view.zoom
  const boxOf = (id: string) => {
    const q = el?.querySelector<HTMLElement>(`[data-layer-id="${id}"]`)?.getBoundingClientRect()
    return q && fr ? { x: (q.left - fr.left) / z, y: (q.top - fr.top) / z, w: q.width / z, h: q.height / z } : null
  }
  const front = [...layers].reverse()
  const { image, ...plain } = frame
  const lines = [
    `# Frame "${frame.name}"`,
    '',
    `Size ${frame.w}×${frame.h}px · background ${frame.bg}${image ? ` with an image (dimmed ${round(frame.imageDim)})` : ''}${frame.grain ? ` · frame grain ${round(frame.grain)}` : ''}`,
    `Coordinates are in pixels from the frame's top-left corner. Tempo ${s.bpm} BPM, 4 beats to a bar; motion loops are measured in bars.`,
    '',
    `## Layers, front to back (${layers.length})`,
    '',
    front.length ? front.map((l, i) => describeLayer(l, boxOf(l.id), i + 1)).join('\n\n') : 'No layers.',
    '',
    '## Exact data',
    '',
    '```json',
    JSON.stringify({ tool: 'Design Tools', bpm: s.bpm, frame: { ...plain, image: image ? '(image data left out)' : '' }, layers }, null, 2),
    '```',
  ]
  return lines.join('\n')
}

/** Renders the frame as a PNG no larger than `max` pixels on its long side. */
async function framePng(frameId: string, max: number) {
  const frame = useStore.getState().frames.find((f) => f.id === frameId)
  const el = document.querySelector<HTMLElement>(`[data-frame-id="${frameId}"]`)
  if (!frame || !el) throw new Error('Frame not found')
  await document.fonts.ready
  const blob = await toBlob(el, {
    pixelRatio: Math.min(1, max / Math.max(frame.w, frame.h)),
    width: frame.w,
    height: frame.h,
    style: { outline: 'none', inset: 'auto', left: '0', top: '0', width: `${frame.w}px`, height: `${frame.h}px` },
    filter: (n) => !(n instanceof HTMLElement && n.dataset.exportHide !== undefined),
  })
  if (!blob) throw new Error('Could not render the frame')
  return blob
}

/**
 * Copies the frame to the clipboard as a picture and its description together. Where you paste decides which
 * arrives; `withImage: false` copies the description alone, for places that only take text.
 */
export async function copyFrameForAgent(frameId: string, withImage = true) {
  const text = describeFrame(frameId)
  if (!withImage) return navigator.clipboard.writeText(text)
  // the picture is handed over as a promise, so the copy still counts as part of the click that asked for it
  await navigator.clipboard.write([
    new ClipboardItem({ 'image/png': annotated(frameId, text), 'text/plain': new Blob([text], { type: 'text/plain' }) }),
  ])
}

/**
 * The frame with its description printed underneath, as one picture. Most places keep only the image half of a
 * copy, so the readable summary is burnt in where an agent looking at the picture will still find it. The JSON is
 * left to the text half: it is too long to print at a size that stays legible.
 */
async function annotated(frameId: string, text: string) {
  const shot = await createImageBitmap(await framePng(frameId, 1600))
  const summary = text.slice(0, text.indexOf('\n## Exact data')).trimEnd()
  const W = Math.max(shot.width, 1200)
  const pad = 32
  const size = 20
  const lead = 28
  const font = (bold: boolean) => `${bold ? '600 ' : ''}${size}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
  const measure = document.createElement('canvas').getContext('2d')!
  measure.font = font(false)
  // wrap to the picture's width, keeping each line's indent on the lines it wraps onto
  const lines: { text: string; head: boolean }[] = []
  for (const raw of summary.split('\n')) {
    const head = raw.startsWith('#')
    const line = raw.replace(/^#+\s*/, '')
    const indent = line.match(/^\s*/)![0]
    let cur = ''
    for (const word of line.trimStart().split(' ')) {
      const next = cur ? `${cur} ${word}` : indent + word
      if (cur && measure.measureText(next).width > W - pad * 2) {
        lines.push({ text: cur, head })
        cur = `${indent}  ${word}`
      } else cur = next
    }
    lines.push({ text: cur, head })
  }
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = shot.height + pad * 2 + lines.length * lead
  const c = cv.getContext('2d')!
  c.fillStyle = '#0c0c0c'
  c.fillRect(0, 0, cv.width, cv.height)
  c.drawImage(shot, Math.round((W - shot.width) / 2), 0)
  c.textBaseline = 'top'
  lines.forEach((l, i) => {
    c.font = font(l.head)
    c.fillStyle = l.head ? '#ffffff' : '#d4d4d4'
    c.fillText(l.text, pad, shot.height + pad + i * lead)
  })
  return new Promise<Blob>((ok, fail) => cv.toBlob((b) => (b ? ok(b) : fail(new Error('Could not render the picture'))), 'image/png'))
}

/** For checking the burnt-in picture without touching the clipboard. */
export const previewForAgent = (frameId: string) => annotated(frameId, describeFrame(frameId))

// ---- The frame as HTML --------------------------------------------------------------------------------------
// The page draws layers as plain elements with inline styles and SVG filters, so the most faithful code for a
// frame is the markup already on screen. This lifts it out as a page that stands on its own: the same elements,
// the same filter definitions, the fonts linked, and every picture carried inside the file.

/** A standalone HTML page that draws the frame as it looks right now. */
export async function frameHtml(frameId: string) {
  const s = useStore.getState()
  const frame = s.frames.find((f) => f.id === frameId)
  const el = document.querySelector<HTMLElement>(`[data-frame-id="${frameId}"]`)
  if (!frame || !el) throw new Error('Frame not found')
  await document.fonts.ready
  const clone = el.cloneNode(true) as HTMLElement
  clone.querySelectorAll('[data-export-hide]').forEach((n) => n.remove())
  // Pictures are never written into the page. Each one is referred to by its file name under assets/, and the
  // note at the top lists which files to put there.
  const assets = new Set<string>()
  const asset = (name: string) => {
    assets.add(name)
    return `assets/${encodeURI(name)}`
  }
  const inFrame = s.layers.filter((l) => l.frameId === frameId)
  let live = 0
  for (const l of inFrame) {
    const node = clone.querySelector<HTMLElement>(`[data-layer-id="${l.id}"]`)
    if (!node) continue
    if (l.media && isSvgMedia(l.media)) {
      // An SVG is code, so it goes into the page as markup rather than as a file or an encoded address.
      const url = node.outerHTML.match(/blob:[^\s"'&)]+/)?.[0]
      const root = url && new DOMParser().parseFromString(await (await fetch(url)).text(), 'image/svg+xml').documentElement
      if (!root || root.nodeName !== 'svg') continue
      const holders = [...node.querySelectorAll<HTMLElement>('*')].filter((n) => n.getAttribute('src')?.startsWith('blob:') || n.getAttribute('style')?.includes('blob:'))
      for (const h of holders) {
        const svg = document.importNode(root, true) as unknown as SVGSVGElement
        // drawn stretched to the layer's box, as the picture was
        if (!svg.getAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${l.media.w} ${l.media.h}`)
        svg.setAttribute('preserveAspectRatio', 'none')
        svg.setAttribute('width', h.style.width)
        svg.setAttribute('height', h.style.height)
        svg.setAttribute('style', `display:block;width:${h.style.width};height:${h.style.height};overflow:hidden`)
        if (l.media.tint) {
          // Recoloured: the drawing's own colours are dropped and its shape is filled with the layer's colour.
          const id = `tint-${l.id}`
          const f = document.createElementNS('http://www.w3.org/2000/svg', 'filter')
          f.setAttribute('id', id)
          for (const [k, v] of [['x', '0'], ['y', '0'], ['width', '100%'], ['height', '100%'], ['color-interpolation-filters', 'sRGB']]) f.setAttribute(k, v)
          f.innerHTML = '<feFlood flood-color="currentColor"/><feComposite in2="SourceAlpha" operator="in"/>'
          svg.prepend(f)
          svg.style.filter = `url(#${id})`
        }
        h.replaceWith(svg)
      }
    } else if (l.media) {
      const path = asset(l.media.name)
      // a GIF is drawn on a canvas here; in the page it is simply the file
      node.querySelectorAll('canvas').forEach((c) => {
        const img = document.createElement('img')
        img.alt = ''
        img.setAttribute('style', c.getAttribute('style') ?? '')
        img.setAttribute('src', path)
        c.replaceWith(img)
      })
      node.querySelectorAll('video').forEach((v) => v.setAttribute('autoplay', ''))
      for (const n of [node, ...node.querySelectorAll<HTMLElement>('*')])
        for (const at of ['src', 'style']) {
          const v = n.getAttribute(at)
          if (v?.includes('blob:')) n.setAttribute(at, v.replace(/blob:[^\s"')]+/g, path))
        }
    } else if (l.code || l.light) {
      // A shader or canvas script is code, not a picture: its canvas is left empty, with the source beside it.
      live++
      const cvs = node.querySelectorAll('canvas')
      cvs.forEach((c) => c.setAttribute('data-draw', l.code ? `${l.code.kind}-${l.id}` : 'light-burst'))
      if (l.code && cvs.length) {
        const src = document.createElement('script')
        src.type = l.code.kind === 'shader' ? 'x-shader/x-fragment' : 'text/plain'
        src.id = `${l.code.kind}-${l.id}`
        src.textContent = `\n${l.code.src.replace(/<\/script/gi, '<\\/script')}\n`
        node.appendChild(src)
      }
    }
  }
  clone.querySelectorAll<HTMLElement>('*').forEach((n) => {
    // the only classes inside a frame are the ones that pin an overlay to its edges
    if (/\binset-0\b/.test(n.getAttribute('class') ?? '')) n.style.cssText = `position:absolute;inset:0;${n.style.cssText}`
    n.removeAttribute('class')
    n.removeAttribute('draggable')
    for (const p of ['cursor', 'user-select', '-webkit-user-select']) n.style.removeProperty(p)
    // the frame's background picture is kept in the document as data; refer to it as a file too
    const st = n.getAttribute('style')
    if (st && /url\(["']?data:image\/(?!svg)/.test(st))
      n.setAttribute('style', st.replace(/url\(["']?data:image\/(?!svg)(\w+)[^)]*\)/g, (_, ext) => `url("${asset(`${frame.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'frame'}-background.${ext === 'jpeg' ? 'jpg' : ext}`)}")`))
  })
  const body = [...clone.children].map((n) => `  ${n.outerHTML}`).join('\n')
  const fonts = new Map<string, string>()
  for (const l of s.layers) {
    if (l.frameId !== frameId || !l.visible || l.media || l.code || l.light) continue
    const tag = fontTag(l.source, l.family)
    if (tag) fonts.set(tag, tag)
  }
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const bg = [`background:${frame.bg}`]
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(frame.name)}</title>
${[...fonts.values()].join('\n')}
<style>
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; background: #111; -webkit-font-smoothing: antialiased; }
  img, svg, video, canvas { display: block; vertical-align: middle; }
  .frame { position: relative; width: ${frame.w}px; height: ${frame.h}px; overflow: hidden; ${bg.join(';')}; }
</style>
</head>
<body>
<!--
  "${frame.name.replace(/--/g, '- -')}", ${frame.w}×${frame.h}px, from Design Tools.
  Each layer is one element with data-layer-id, positioned in pixels from the frame's top-left corner.
  A layer's effects are in its style: "filter" runs in order (blurs, then halation #ha-…, chromatic
  aberration #ca-…, grain #gr-…), and each url(#…) names an SVG <filter> defined inside that same layer.
  Progressive blur is the stack of masked copies inside a layer; keep all of them and their blend mode.${assets.size ? `\n  Pictures are not included. Put these files in an assets folder next to this page: ${[...assets].join(', ')}.` : ''}${live ? `\n  ${live === 1 ? 'One layer is' : `${live} layers are`} drawn by code (shader or canvas script): the canvas is empty and its source sits beside it in a script tag.` : ''}
-->
<div class="frame">
${body}
</div>
</body>
</html>
`
}

/** Copies the frame's HTML. Handed over as a promise so the copy still counts as part of the click. */
export async function copyFrameHtml(frameId: string) {
  const text = frameHtml(frameId).then((h) => new Blob([h], { type: 'text/plain' }))
  await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })])
}

export async function saveFrameHtml(frameId: string) {
  const frame = useStore.getState().frames.find((f) => f.id === frameId)
  const url = URL.createObjectURL(new Blob([await frameHtml(frameId)], { type: 'text/html' }))
  download(url, `${frame?.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'frame'}.html`)
}
