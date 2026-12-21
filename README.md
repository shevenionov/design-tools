# Design Tools

Figma plus motion, in the browser. A design canvas with frames, layers, groups, grids and snapping, where every layer can also be animated on a looping timeline driven by tempo. Use it for brand marks, social graphics, posters, title cards or any graphic that needs to move.

- **Canvas and layout:** frames, text, image, video and SVG layers, groups, locking, marquee and deep select, grids, snapping, frame size presets.
- **Type:** fast browsing of Google Fonts and Fontshare, boxes filled with words, micrographics.
- **Effects:** blur, motion blur, progressive blur, grain, halation, chromatic aberration.
- **Motion:** keyframe any numeric property or colour on a timeline that loops in bars, with smooth, linear or hold easing and per-layer frame rates.
- **Generators:** shader and canvas-script layers with knobs.
- **Export:** PNG, standalone HTML with the filters as code, and a copy made for handing a frame to an AI agent.

## Use it as a Claude skill

Clone the repo into your skills folder:

```bash
git clone https://github.com/shevenionov/design-tools ~/.claude/skills/design-tools
```

Start a new Claude Code session and ask it to "open Design Tools". Claude starts the app and can read and edit your designs. To update later:

```bash
git -C ~/.claude/skills/design-tools pull
```

## Run it without Claude

Needs Node 20 or newer.

```bash
scripts/start.sh
```

Then open the address it prints, usually http://localhost:5173.

## Where your work is saved

Every edit is saved to the `projects/` folder next to the tool (the document, your dropped media, and a dated backup per day), and in the browser. `projects/` is not tracked by git, so your designs stay on your machine.

## Development

```bash
npm install
npm run dev
npm run build
```
