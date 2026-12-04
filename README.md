# SDB — System Design Board

A local, hand-drawn whiteboard for system-design sketches, built on [Excalidraw](https://github.com/excalidraw/excalidraw).

- **Boards** — as many as you like, listed in the left rail with thumbnails, search, rename, duplicate and delete. Everything autosaves in this browser.
- **Components** — a searchable palette of 60 system-design parts across edge, compute, data, async, AI, operations, external and layout. Click to add one at the center of the view, or drag it onto the board. Arrows bind to them.
- **Templates** — 12 ready-made architectures (three-tier web app, URL shortener, chat, news feed, checkout, video streaming, ride sharing, event-driven services, RAG assistant, notifications, file sync, observability). Start a new board from one, or insert it beside what you've drawn.
- **Sketch shelf** — drop photos or scans of paper sketches. Large photos are downscaled, identical images are stored once, and every sketch can be reused on any board.
- **Save as PNG** — one click in the top bar or the menu saves the whole board at twice its size (capped at 8192 px per side), in the current theme. The scene is embedded, so the PNG can be imported again as an editable board.
- **Export** — Excalidraw's own PNG/SVG/clipboard export and `.excalidraw` save, from the menu.
- **Import** — open a `.excalidraw` file (or a PNG/SVG exported with "Embed scene") as a new board, from the menu or by dropping it on the canvas.
- **Backup** — Menu → Download backup saves every board and sketch to one JSON file; Restore from backup brings them back.

## Run it

Requires Node 20.19+ (tested on Node 24).

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

| Script | What it does |
|---|---|
| `npm run dev` | Dev server (copies Excalidraw's fonts into `public/fonts` first) |
| `npm run build` | Type-check, then production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm test` | Unit and component tests (Vitest) |
| `npm run typecheck` | TypeScript only |
| `npm run lint` | ESLint (needs `eslint.config.js`) |

## Deploy

A static site: `npm run build` writes `dist/`. `vercel.json` holds the settings for Vercel (import the repository as a new project); any static host works.

## Where your data lives

Boards and sketches are stored in this browser's IndexedDB (`sdb-boards`, `sdb-files`) for `localhost:5173`. Clearing site data, or using another browser, port or domain, starts empty. A deployed copy does not see your local boards: move them with **Download backup** and **Restore from backup**. Back up regularly.

## Design

Visual rules live in [DESIGN.md](DESIGN.md); tokens are in `src/styles/tokens.css`. The implementation plan is in `.claude/PRPs/plans/system-design-board.plan.md`.

## Project layout

```
src/
  App.tsx             shell: rail, top bar, canvas, import/backup actions
  board/              Excalidraw wrapper, loading, autosave, inserting elements
  palette/            component catalog, skeleton factory, previews, palette UI, sample diagram
  templates/          ready-made architectures, their layout, and the template list
  sketches/           sketch import (validate, downscale, hash) and the shelf UI
  storage/            IndexedDB access: boards, files, backup, errors
  shell/              rail, top bar, dialogs, empty state
  hooks/ lib/ io/     board list and theme state, small helpers, file pick/download
```
