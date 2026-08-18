# Office File Repair

Cross-platform desktop app that analyzes corrupted **Excel / Word / PowerPoint**
files and rebuilds new, valid files from whatever data can actually be recovered.
No AI guessing — it only transplants surviving parts. Original files are never
modified.

> Full product spec: `docs/Office File Repair 製品仕様書.pdf`.
> Development is phased; see `.claude/plans/` and the task list.

## Stack

Electron + electron-vite · React 18 + TypeScript (strict) · Tailwind CSS ·
i18next (JA/EN) · Zustand · fflate (+ custom fault-tolerant ZIP reader) ·
saxes / htmlparser2 · iconv-lite (CP932) · Vitest · electron-builder.

Pure-JS only (no native/node-gyp modules); permissive licenses only
(MIT / Apache-2.0 / BSD / ISC).

## Scripts

```bash
npm install
npm run dev        # launch the app (electron-vite)
npm test           # Vitest
npm run typecheck  # tsc strict, node + web projects
npm run build      # typecheck + build all processes
npm run build:win  # NSIS + portable (win-x64)
```

## Architecture (target)

```
src/
  main/        Electron main: window, IPC, spawns the repair worker
  preload/     contextBridge (the renderer's only bridge to main)
  worker/      utilityProcess — all file I/O, ZIP/XML parsing, repair
  renderer/    React UI + locales (ja.json / en.json)
  core/        fault-tolerant ZIP reader, XML recovery, OPC model, diagnosis
  engines/     excel / word / powerpoint (part-transplant rebuild)
  validation/  re-validate rebuilt output
  licensing/   Ed25519 offline license verification
  shared/      IPC + diagnosis types
tests/         Vitest + corrupted fixtures
tools/         corruptor CLI + sample-file generation
```

Security model: `contextIsolation: true`, `nodeIntegration: false`,
`sandbox: true`. The renderer only ever receives diagnosis JSON and path
strings — never file bytes.
