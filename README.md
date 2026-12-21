# Design Tools

A browser tool for designing film titles, posters and looping motion typography. It works like a small Figma for type: frames on a canvas, text layers, fast browsing of Google Fonts and Fontshare, grids with snapping, and a looping timeline driven by tempo.

- **Type and layout:** text layers, boxes filled with words, micrographics, groups, locking, grids, snapping, frame size presets.
- **Effects:** blur, motion blur, progressive blur, grain, halation, chromatic aberration.
- **Motion:** keyframe any numeric property or colour on a timeline that loops in bars; drop in images, GIFs, videos and SVGs.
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
