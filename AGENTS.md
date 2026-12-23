# AGENTS.md

Guidance for coding agents in this repository. Keep [README.md](README.md)
true when behavior changes.

| Path | Purpose |
| --- | --- |
| `plugin.ts` | Pi Roam plugin entry. |
| `web.tsx` | Web facet registration for the annotation UI. |
| `selection-popup.tsx` | Selection button and note popup. |
| `annotation-tray.tsx` | Composer tray for queued annotations. |
| `annotations-store.ts` | Per-conversation queue storage and limits. |
| `messages.ts` | Markdown formatting for submitted annotations. |
| `annotations.module.css` | Styles for the tray and popup. |

## Checks

Run `scripts/setup-hooks` once after cloning. Never use `--no-verify`.
`pre-commit` runs staged Biome and shell lint; `pre-push` runs
`npm run check` and the lockfile, audit, signature and pack gates plus the
shared secret, dependency, SAST, complexity and duplication scanners.
`npm run check` needs Node 26.15.1 or newer. Commit with
`git commit -s -S -m "<subject>" -m "<why>"` and follow
`.githooks/GIT_CONVENTION.md`.
