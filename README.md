# Noisefloor

A daily quality monitor for AI model APIs. Every day it sends a fixed test suite to each tracked model and stores every response. Models answer differently on every run, so each result is compared with the model's own normal variation. It charts quality, refusals, speed and cost over time and flags a model only when a change is bigger than normal run-to-run variation. Signed-in developers can add private prompts ("monitors") that run on their own provider key and alert them when a model changes behaviour on those prompts.

How the method works, including the false-alarm budget and what the detector cannot see, is on the site's `/methodology` page (source: `src/app/methodology`).

## How it works

1. A GitHub Actions workflow runs `pnpm run:daily` once a day: 144 test items, once each, to every tracked model that can run (a model whose API key is missing is skipped).
2. Each response is graded by fixed checks (`src/core/suite`); provider errors are stored but never count as failed tests.
3. The change detector (`src/core/stats`) compares each day with the model's own baseline and records events only past a threshold set from a false-alarm budget.
4. The daily run asks the site to refresh (`POST /api/revalidate`), and the cached public pages re-read the database.
5. A second workflow runs `pnpm run:monitors` for users' private monitors and sends alerts by email, Slack or webhook. It is scheduled hourly; GitHub started it about five times a day on 26 and 27 December 2026. GitHub also starts the daily schedule late, so this workflow starts the daily run (`pnpm start:daily-run`) when it runs at or after 03:41 UTC and no daily run from that day is going or has succeeded, up to two runs a day.
6. The site keeps an eye on itself: each daily run ends with an encrypted, restore-tested database backup, the monitors job checks that the site is up and its readings are current and, while no chat webhook is set, opens a GitHub issue about new errors, and a smoke test reads the live site after every deployment.

## Run it locally

Needs Node 24 (see `.nvmrc`) and pnpm. No API keys or accounts needed: the demo uses a simulated provider and a local SQLite file.

```bash
pnpm install
pnpm demo:seed   # 90 days of simulated history in .data/local.db
pnpm dev         # http://localhost:3000
```

The simulated models are labelled as simulated everywhere on the site. To try private monitors locally without a real key, put `ALLOW_MOCK_PROVIDER=1` and an `ENCRYPTION_KEY` in `.env.local` (see `.env.example`).

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Development server. |
| `pnpm build` / `pnpm start` | Production build and server. The build reads the database, so run `pnpm db:migrate` first. |
| `pnpm lint`, `pnpm typecheck`, `pnpm test` | ESLint, TypeScript, Vitest. |
| `pnpm db:migrate` | Apply the SQL migrations in `drizzle/` to `DATABASE_URL` (default `file:.data/local.db`). |
| `pnpm db:generate` | Generate a migration after changing `src/db/schema.ts`. |
| `pnpm demo:seed` | Fill the local database with simulated history. Refuses to write to a remote database. |
| `pnpm run:daily` | The public daily run. `--model <id>` (repeatable) and `--reps <n>` narrow it. |
| `pnpm run:monitors` | Run every private monitor that is due, then exit. |
| `pnpm start:daily-run` | Start the "Daily run" workflow on GitHub if it is due and has not started (needs `GITHUB_TOKEN` and `GITHUB_REPOSITORY`). |
| `pnpm audit:detector` | Simulation audit of the detector; writes the report the methodology page shows. The "Detector audit" workflow runs it on every pull request that changes the statistics. |
| `pnpm smoke --site <url>` | Smoke test of a deployed site: pages, sitemap, structured data, API, redirects, security headers. Read-only. |
| `pnpm ops:check --site <url>` | Is the site healthy, and are its readings current? |
| `pnpm ops:errors` | List the errors the site and its jobs have recorded (`--days <n>`, default 7). `--due-since <ISO time>` prints counts for a GitHub issue instead. |
| `pnpm backup` | `create --out <file>`, `verify <file>` or `decrypt <file> --out <database>`. Encrypted copies of the database; needs `BACKUP_PASSPHRASE`. |
| `pnpm preflight` | Check configuration before and after deploying. `--site <url>` checks the deployed site; `--live` sends one tiny request per model (costs a few tokens). |

## Layout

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
| `scripts` | Command-line entry points: daily run, monitors worker, migrations, demo seed, preflight, backup, smoke test, uptime check, starting a late daily run, error listing. |
| `drizzle` | Generated SQL migrations. |
| `.github/workflows` | CI, the daily run with its backup, the monitors worker (which also starts a late daily run, checks uptime and reports new errors), and the smoke test. |

## Testing

```bash
pnpm exec next typegen   # once on a fresh clone: generates the route types typecheck needs
pnpm lint && pnpm typecheck && pnpm test
```

Tests sit next to the code as `*.test.ts`, in `src` and in `scripts`. Database tests get a fresh, migrated database in a temp file from `createTestDb()` in `src/db/testing.ts`. No test calls a model API.

On every push to `main` and every pull request, CI (`.github/workflows/ci.yml`) looks for committed secrets (`scripts/check-secrets.sh`), audits the shipped dependencies, runs the checks above, migrates an empty database and makes a production build. After the deployment, `.github/workflows/smoke.yml` runs `scripts/smoke.ts` against the live site. Dependabot proposes minor and patch dependency updates once a month; major versions are taken by hand.

## Deploying and operating

The site runs on Vercel, the database on Turso, and the scheduled work on GitHub Actions, all on free tiers. The tracked models are free to call; a model that needs a paid key is billed by its provider. A push to `main` deploys, and the build applies the database migrations.

[DEPLOY.md](DEPLOY.md) is the runbook:

- [first deployment, step by step](DEPLOY.md#contents)
- [day-two operations](DEPLOY.md#day-two-operations): adding a model, rotating secrets, reading logs
- [backups and restoring](DEPLOY.md#backups-and-restoring)
- [rolling back a bad deploy](DEPLOY.md#rolling-back-a-bad-deploy)
- [smoke test and uptime check](DEPLOY.md#smoke-test-and-uptime-check)
- [known limits](DEPLOY.md#known-limits-of-this-setup) and [troubleshooting](DEPLOY.md#troubleshooting)

## Licence

[MIT + No Capture License (MITNC-1.1)](LICENSE), a source-available licence that is not an OSI open-source licence. It covers the code and the published readings. Read it before you reuse either.
