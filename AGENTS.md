<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project: Noisefloor

A daily quality monitor for AI models. A scheduled runner sends a fixed test suite to each tracked model API every day, several repeats per item, and stores every sample. A change detector flags a model only when its results move by more than normal run-to-run variation. Signed-in developers add private prompts ("monitors") that run on their own provider key and alert them on change.

### Layout

| Path | What lives there |
|---|---|
| `src/core/stats` | Pure statistics and the change detector. No I/O. |
| `src/core/providers` | Model API adapters (streaming, timing, usage, error classes) and the mock provider. |
| `src/core/suite` | The public test items, the serialisable `Check` vocabulary, graders, refusal detection. |
| `src/core/types.ts` | Contracts shared by the above. |
| `src/config` | Site identity, tracked models and prices, tunable numbers. |
| `src/db` | Drizzle schema (SQLite/libSQL), client, read queries, test helper. |
| `src/server` | Server-side services: pipeline (runner, detector job), auth, monitors, alerts, email. |
| `src/app`, `src/components` | Next.js App Router pages and UI. |
| `scripts` | CLI entry points run by `tsx` (daily run, monitors worker, migrations, demo seed). |
| `drizzle` | Generated SQL migrations. |

### Rules

- **A failed API call is never a failed test.** Provider errors are stored with `ok = false` and excluded from every quality denominator.
- **No invented numbers.** Nothing on the site states a measurement, price, customer or benchmark that the code did not compute or a cited source does not state. Simulated models (provider `mock`) are always labelled as simulated.
- **Library code takes `db: Db` as an argument.** Only route handlers, server actions and `scripts/*` call `getDb()`. Tests use `createTestDb()` from `src/db/testing.ts`.
- **The harness is versioned.** Anything that changes what a model is asked or how it is graded changes the suite version, and results are only compared within one version.
- The product name, URL and contact come from `src/config/site.ts`. Tunable numbers come from `src/config/monitoring.ts`.
- TypeScript strict, ES modules, no default exports outside Next.js files. Tests sit next to the code as `*.test.ts` and run with `pnpm test`.
- Do not add dependencies without a clear need; say so in your report if you do. After changing `src/db/schema.ts`, run `pnpm db:generate`.
- Checks before you finish: `pnpm typecheck`, `pnpm lint`, `pnpm test`.
