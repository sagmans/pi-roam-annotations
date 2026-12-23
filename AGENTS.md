# AGENTS.md

Guidance for coding agents in this repository. [README.md](README.md) is the
user-facing source of truth for behavior and installation; keep it true when
behavior changes.

`sagmans.annotations` (package `sagmans-pi-roam-annotations`) adds inline
notes to assistant responses in Pi Roam. It supports Pi Roam `^1.10.0`, needs
Node `>=26.15.1`, and is installed from GitHub; no npm package is published.

| Path | Purpose |
| --- | --- |
| `plugin.ts` | Pi Roam plugin entry and name maker (`sagmans.annotations`). |
| `web.tsx` | Web facet registering the composer tray part and UI messages. |
| `selection-popup.tsx` | Selection detection and note editor (`article[data-transcript-answer]`). |
| `annotation-tray.tsx` | Composer tray, queue submit interception and prompt inclusion. |
| `annotations-store.ts` | Per-conversation localStorage queue, limits and Markdown formatting. |
| `messages.ts` | Localized UI copy. |
| `annotations.module.css` | Styles for the popup and tray. |
| `scripts/setup-hooks` | Enables the tracked Git hooks on a clone. |
| `scripts/check-release.mjs` | Verifies package, plugin, lockfile, changelog and README release metadata. |

## Checks

- Install locked dependencies with `npm install --ignore-scripts` (or
  `npm ci --ignore-scripts` on a fresh clone).
- `npm run check` runs TypeScript, Biome, `pi-roam plugin check` and the
  release metadata check (`scripts/check-release.mjs`); it needs Node 26.15.1
  or newer on `PATH`.
- There is no automated test script. Exercise selection, queue, submit and
  persistence flows in a running Pi Roam and keep `npm run check` green.
- Run `scripts/setup-hooks` once after cloning. Never use `--no-verify`.
  `pre-commit` runs staged Biome and shell lint; `pre-push` runs
  `npm run check`, shell lint, lockfile, audit, signature and pack gates plus
  the shared secret, dependency, SAST, complexity and duplication scanners.
- Commit with `git commit -s -S -m "<subject>" -m "<why>"` and follow
  `.githooks/GIT_CONVENTION.md`.

## Boundaries

- Keep the storage key `sagmans.annotations.v1:<session>:<conversation>`,
  limits (20 queued, 1,200-char quotes, 2,000-char notes) and Markdown
  blockquote format stable unless the change intentionally bumps storage.
- Keep the popup scoped to assistant answers and never break normal prompt
  submission when the queue is empty.
- Never track `.npmrc`: Pi Roam refuses a plugin source that carries one at
  its install top. Keep the local `min-release-age` guard ignored.
- Do not change the MIT-NC license or attribution.

## Releases

GitHub is the only distribution channel; do not publish to npm. Before
committing a release, keep `package.json`, `plugin.json` and
`package-lock.json` versions equal, update the README install pins, and add a
versioned entry to `CHANGELOG.md`. The release metadata check in
`npm run check` verifies these stay in sync. After pushing to `main`, create a
signed annotated tag (`git tag -s vX.Y.Z -m "..."`), verify it with
`git tag -v`, push only the tag, then publish a GitHub Release with the
changelog notes and pinned install command. Never rewrite a pushed tag.
