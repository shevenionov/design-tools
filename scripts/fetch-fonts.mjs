// Rebuilds src/data/fonts.json from the public Google Fonts (via Fontsource) and Fontshare catalogs.
// Run: npm run fonts
import { writeFileSync } from 'node:fs'

const google = await (await fetch('https://api.fontsource.org/v1/fonts?type=google')).json()
const share = (await (await fetch('https://api.fontshare.com/v2/fonts?limit=500')).json()).fonts

const catG = { 'sans-serif': 'sans', serif: 'serif', display: 'display', handwriting: 'script', monospace: 'mono' }
const catF = (c) => {
  const s = c.toLowerCase()
  if (s.includes('display') || s.includes('blackletter')) return 'display'
  if (s.includes('slab') || s.includes('serif')) return 'serif'
  if (s.includes('sans')) return 'sans'
  return 'script'
}

const out = []
for (const f of google) {
  if (f.category === 'icons' || !f.subsets.includes('latin')) continue
  out.push({ f: f.family, s: 'g', c: catG[f.category] ?? 'sans', w: f.weights, i: f.styles.includes('italic') ? 1 : 0 })
}
for (const f of share) {
  const st = f.styles.filter((s) => !s.is_variable)
  const w = [...new Set(st.filter((s) => !s.is_italic).map((s) => s.weight.weight))].sort((a, b) => a - b)
  if (!w.length) continue
  out.push({ f: f.name, s: 'f', c: catF(f.category), w, i: st.some((s) => s.is_italic) ? 1 : 0, k: f.slug })
}
out.sort((a, b) => a.f.localeCompare(b.f))
writeFileSync(new URL('../src/data/fonts.json', import.meta.url), JSON.stringify(out))
console.log(`${out.length} families (${out.filter((x) => x.s === 'g').length} google, ${out.filter((x) => x.s === 'f').length} fontshare)`)
