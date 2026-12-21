---
name: design-tools
description: Opens Design Tools, a local browser app that works like Figma plus motion - a design canvas (frames, text, image, video and SVG layers, groups, Google Fonts and Fontshare, grids, snapping) where every layer can be keyframed on a looping timeline, with blur, grain, halation, chromatic aberration and shader layers. Use when the user wants to design or animate a graphic, logo, brand mark, social post, poster, title card or motion loop, asks to open or run Design Tools, or wants an agent to read or edit a design made in it.
---

# Design Tools

A frontend-only design and motion tool that runs from this folder on a local dev server. The person designs in the browser; you start it, and you can read and edit their document as files.

## Start it

Needs Node 20 or newer. From this skill's folder:

```bash
scripts/start.sh
```

Run it in the background: it installs dependencies on first run, then serves the app and prints the address (http://localhost:5173 unless that port is taken, in which case it prints another). Open that address for the person, or tell them to. If you have a preview tool that reads `.claude/launch.json`, the `title-designer` entry there starts the same server.

Do not start a second copy if one is already answering on that address.

## Where the work is saved

While the server runs, every edit is written to `projects/` in this folder (it is ignored by git):

- `projects/autosave.json`: the document. `frames` (name, x, y, w, h, bg, grid) and `layers` (each has `frameId`, position, type, colour, effects, optional `anim` keyframes, `group`, `locked`), plus `bpm` and `savedAt`.
- `projects/media/`: dropped images, GIFs, videos and SVGs, listed in `index.json`.
- `projects/backups/`: one dated copy per day, the last 14 kept.

The browser also keeps a copy. On load the app takes whichever is newer, by `savedAt` (milliseconds since 1970).

## Reading a design

- Read `projects/autosave.json` for exact values.
- Or ask the person to select a frame and use **Export → Copy for agent** (a picture with a written description of every layer) or **Export → Copy as HTML** (the frame as standalone HTML with its CSS and SVG filters as code; pictures are file references, never embedded).

Layer coordinates are pixels from the frame's top-left. Types: plain text, `block` (box filled with words), `graphic`, `media`, `code` (a GLSL fragment shader or a 2D canvas script with knobs `p1`..`p8`). Motion loops in bars at `bpm`, 4 beats to a bar; keyframe times `t` are 0..1 of the loop.

## Editing a design for the person

1. Read `projects/autosave.json`.
2. Change it, keeping every existing field you do not mean to change. New ids are any unique short string.
3. Set `savedAt` to the current time in milliseconds (`date +%s000`), so the app treats your version as the newer one.
4. Write the file, then reload the page in the browser. Tell the person to avoid editing in the app between your read and the reload, or their edits will be replaced.

Check your JSON parses before writing; the daily backup is the way back if something goes wrong.

## Working on the tool itself

Source is in `src/editor/` (React, TypeScript, Tailwind, shadcn, Zustand). `npm run build` type-checks and builds. The disk autosave endpoints are in `server/disk-save.ts`. `canvas script` layers run JavaScript the person pasted, so only paste code they trust.
