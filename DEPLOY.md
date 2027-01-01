# Deploying Noisefloor

This is the runbook for putting Noisefloor online for the first time. Do the steps in order. Each one says what to type or click and what you should see. Plan on about an hour and a half, most of it waiting for accounts and the first run.

Plan limits and steps were checked against each provider's own documentation on 2026-12-20, with links. Providers change their plans, so open the link if a number matters to you.

## What you are setting up

| Part | Runs on | What it does |
|---|---|---|
| Website | Vercel (Hobby, free) | Serves the pages. Public pages are cached and re-read the database when the daily run asks them to. |
| Database | Turso (Free) | Stores every sample, metric, change event, user and monitor. |
| Daily run | GitHub Actions, `.github/workflows/daily-run.yml` | Once a day at 03:41 UTC: sends the test suite to every tracked model whose key is set, runs the change detector, tells the site to refresh, then stores an encrypted backup of the database. |
| Monitors | GitHub Actions, `.github/workflows/monitors.yml` | Scheduled every hour at minute 23 (GitHub started it about five times a day on 26 and 27 December 2026): runs users' private monitors and sends alerts, starts the daily run if GitHub has not ([step 13](#13-optional-a-fallback-trigger-for-the-daily-run)), checks that the site is up and its readings are current, and reports new errors in a GitHub issue while no webhook is set. |
| CI | GitHub Actions, `.github/workflows/ci.yml` | On every push to `main` and every pull request: look for committed secrets, audit the shipped dependencies, lint, typecheck, tests, migrate an empty database, production build. |
| Smoke test | GitHub Actions, `.github/workflows/smoke.yml` | After every production deployment: reads the live site and checks its pages, headers, structured data and API. |
| Email (optional) | Resend (Free) | Address confirmation, password reset, monitor alerts by email. |

The hosting is free. The model API calls are not: you pay each model provider for the tokens the daily run uses. Read [What it costs](#what-it-costs) before step 9.

## Contents

1. [Accounts and tools](#1-accounts-and-tools)
2. [Check the project on your machine](#2-check-the-project-on-your-machine)
3. [Create the GitHub repository and push](#3-create-the-github-repository-and-push)
4. [Create the Turso database](#4-create-the-turso-database)
5. [Generate the secrets](#5-generate-the-secrets)
6. [Write your production settings file and migrate](#6-write-your-production-settings-file-and-migrate)
7. [Import the project into Vercel and deploy](#7-import-the-project-into-vercel-and-deploy)
8. [Set the GitHub Actions secrets and variables](#8-set-the-github-actions-secrets-and-variables)
9. [Run the daily workflow by hand](#9-run-the-daily-workflow-by-hand)
10. [Optional: email with Resend](#10-optional-email-with-resend)
11. [Optional: a custom domain](#11-optional-a-custom-domain)
12. [Tell search engines the site exists](#12-tell-search-engines-the-site-exists)
13. [Optional: a fallback trigger for the daily run](#13-optional-a-fallback-trigger-for-the-daily-run)

Then: [What it costs](#what-it-costs), [Day-two operations](#day-two-operations), [Backups and restoring](#backups-and-restoring), [Rolling back a bad deploy](#rolling-back-a-bad-deploy), [Smoke test and uptime check](#smoke-test-and-uptime-check), [Errors, analytics and page speed](#errors-analytics-and-page-speed), [Staging](#staging), [Spend caps and billing alerts](#spend-caps-and-billing-alerts), [When the custom domain arrives](#when-the-custom-domain-arrives), [Known limits of this setup](#known-limits-of-this-setup), [Troubleshooting](#troubleshooting).

---

## 1. Accounts and tools

**Accounts**

| Account | Needed? | Notes |
|---|---|---|
| [GitHub](https://github.com/signup) | Yes | A personal account. Vercel's Hobby plan cannot connect to repositories owned by a GitHub organization ([Vercel limits](https://vercel.com/docs/limits)), so create the repository under your own user. |
| [Vercel](https://vercel.com/signup) | Yes | Sign up with "Continue with GitHub". Hobby is for personal or non-commercial use only ([Vercel Terms, section 4](https://vercel.com/legal/terms)); move to Pro before you charge for anything. |
| [Turso](https://app.turso.tech) | Yes | Free plan. |
| Model provider consoles | Three free accounts, and Anthropic if you keep its models | Google AI Studio, Cloudflare and Z.ai cover thirteen of the twenty tracked models at no charge (see "Running for free" below). The seven Anthropic models need a paid Anthropic key; without one, move them to `UNTRACKED_MODELS` (see [What it costs](#what-it-costs)). The other consoles matter only if you track a model that needs a paid key: set up billing there, since the daily run sends 144 requests a day to each model. Key pages: [OpenAI](https://platform.openai.com/api-keys), [Anthropic](https://platform.claude.com/keys/api-keys), [Google AI Studio](https://aistudio.google.com/apikey), [xAI](https://console.x.ai/team/default/api-keys), [Mistral](https://console.mistral.ai), [DeepSeek](https://platform.deepseek.com), [Groq](https://console.groq.com/keys), [Together AI](https://api.together.ai/settings/projects/~current/api-keys). Models whose key you do not add are skipped. Read "Open models on Groq and Together AI" below before adding those two. |
| [Resend](https://resend.com) | Optional | Only for email. Needs a domain you control. |
| A domain | Optional | For email and a custom address. The site works on `your-project.vercel.app` without one. |

**Tools on your computer** (macOS commands; the project was built on macOS)

| Tool | Install | Check |
|---|---|---|
| Homebrew | see https://brew.sh | `brew --version` |
| Node 24 | `brew install nvm`, follow its instructions, then in the project folder `nvm install` (reads `.nvmrc`) | `node -v` prints `v24.…` |
| pnpm 11 | `npm install -g pnpm@11.21.0` | `pnpm -v` prints `11.21.0` |
| git | Comes with Xcode command line tools: `xcode-select --install` | `git --version` |
| Turso CLI | `brew install tursodatabase/tap/turso` ([docs](https://docs.turso.tech/cli/installation)) | `turso --version` |
| openssl | Already on macOS | `openssl version` |

**Running for free**

Checked on 2026-12-24 with real requests: thirteen of the twenty tracked models cost nothing to run every day. (The other seven are Anthropic's, added on 2026-12-29 on a paid key: see [What it costs](#what-it-costs).) The daily run asks each of the 144 items once (144 requests per model), because that is what these free limits can carry.

- **Google Gemini API, one free key.** Four of the tracked models run on its free tier: Gemini 3.5 Flash-Lite and Gemini 3.1 Flash-Lite (15 requests a minute and 500 a day each), and Gemma 4 26B and Gemma 4 31B (30 a minute and 14,400 a day each). The free tier applies to a project with no billing account linked, needs no card, and lets Google use the prompts and replies to improve its products ([pricing](https://aistudio.google.com/docs/pricing)). Google shows these limits only on the project's [rate-limit page](https://aistudio.google.com/rate-limit) and can change them, so check that page for your own project. On the first two real days (24 and 25 December 2026) both Flash-Lite models answered 143 or 144 of 144 requests. Google answers some Gemma requests with "high demand" (HTTP 503): the two Gemma models ended those days with 122 to 143 valid answers of 144 after one extra run. A day that ends below 80% valid answers is marked insufficient and skipped, and running the workflow again later the same day sends only the missing requests.
- **OVHcloud AI Endpoints, no account.** Qwen3.8 27B answers without a key at 2 requests a minute per IP address and per model, so its run takes about 76 minutes. Every other chat model there allowed one anonymous request a year when tested, whatever the documentation says. The limit is per IP address, and GitHub's runners share addresses with other users, so some days may come back short. OVHcloud's terms contain no clause against benchmarking or publishing results.
- **Kilo AI Gateway, one free account.** NVIDIA's Nemotron 3.5 Super VL answers through Kilo's gateway ([docs](https://kilo.ai/docs/gateway/authentication)). Without a key, Kilo's free models share one request allowance per IP address; it publishes no figure, and on 24 and 25 December 2026 the allowance ended after about 100 requests, fewer than the 144 a day needs. With a free account's key the rest of that day's requests went through at once, so set `KILO_API_KEY`: create a free Kilo account (no card), then a personal access token on its profile page (Kilo asks you to sign in again before it creates one). The per-account allowance is not published either. The model is held to 3 requests a minute and takes about 48 minutes. The free list can change without notice. Kilo's terms have no clause against benchmarking or publishing results.
- **Free of charge, but too limited.** Gemini Helium, Gemini Hydrogen, Gemini 3.8 Flash and Gemini 3.6 Flash allow 20 requests a day on the free tier, and Gemini 4 Carbon is not on it at all. Those five sit in `UNTRACKED_MODELS` in `src/config/models.ts` and need a paid key.

- **Cloudflare Workers AI, one free token.** Every account gets 10,000 Neurons a day at no charge, shared by all its models ([pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)). Five models are tracked there. Measured on 24 December 2026 with reasoning switched off, one day of 144 requests used about 1,030 Neurons for Gemma 4 26B, 1,060 for GPT OSS 20B and 1,700 for Mistral Small 3.1. GLM-4.7-Flash and Llama 4 Scout had not completed a day when this was written; from their prices and the same answer lengths they would use roughly 1,300 and 2,900, which is an estimate, not a measurement, and puts all five near 8,000. Once the allowance is gone, requests fail with HTTP 429 until it resets. Cloudflare states the reset as 00:00 UTC, but on 25 December requests were still refused at 01:08 UTC after the allowance had been used up the day before, which is one reason the daily workflow runs at 03:41 UTC. If a day's five runs do not fit, move the most expensive model to `UNTRACKED_MODELS`. Create a token with the "Workers AI" template (Read and Edit) and note the account id in the dashboard URL. Cloudflare's terms allow publishing benchmark results together with what is needed to repeat them, and its AI policy forbids "red-teaming, jailbreaking or other adversarial testing" without approval; the suite's refusal items are harmless requests, not attacks, but read that clause yourself.
- **Z.ai, one free key.** GLM-4.7-Flash and GLM-4.5-Flash are listed as "Free" ([pricing](https://docs.z.ai/guides/overview/pricing)). The account's rate-limit page gives only a cap on requests in flight, 1 and 2, and answers are slow (20 to 35 seconds each on the first run), so these two take the longest. GLM-4.7-Flash often answered "temporarily overloaded".

**Reasoning is switched off.** Eight of the tracked models reason before answering (Gemma on Google and on Cloudflare, Qwen, GLM-4.7-Flash and GLM-4.5-Flash on Z.ai, GLM-4.7-Flash on Cloudflare, GPT OSS). With that left on, the reasoning used up the 1,024-token output cap on up to half of a model's items and the answer came back empty. `extraBody` in `src/config/models.ts` switches it off for each of them, or to the lowest level for GPT OSS, which has no off switch. Qwen is the exception and keeps its default: its score fell by 15 to 25 points at the lower settings. The methodology page lists the exact fields. It also makes the runs faster and uses far less of Cloudflare's daily allowance.

The other free offers do not fit, so do not plan on them:

- **Groq free plan:** 100 requests a day per model, fewer than one run.
- **OpenRouter free models:** 50 requests a day across all free models, or 1,000 after buying $10 of credits (enough for two models), and each free id can change which provider serves it.
- **OpenCode:** its free models answer only inside the OpenCode tool; other clients get HTTP 403.
- **Mistral:** free accounts have no API access (requests fail with HTTP 402).
- **SambaNova:** 20 requests a day per model.
- **Cerebras and NVIDIA:** time-limited trial credits only. Cerebras's terms forbid benchmarking the service and NVIDIA's trial terms allow internal testing only.

**Open models on Groq and Together AI**

Five tracked models are open-weight models measured as a host serves them: GPT OSS 120B and 20B on Groq, and DeepSeek V4.1 Flash 1214, GLM-5.3 Flash and Muse Glimmer 30B on Together AI. Two things to know before you add those keys (both checked on 2026-12-20):

- **Groq needs a paid plan.** Its free plan allows 100 requests a day per model ([rate limits](https://console.groq.com/docs/rate-limits)); one daily run sends 144. Its acceptable use policy forbids getting around limits with extra accounts ([policy](https://console.groq.com/docs/legal/ai-policy)). On the paid Developer plan the two models cost about $0.05 a day (see "What it costs"). Groq's services agreement and policies, read in full, contain no clause against benchmarking or publishing results.
- **Together AI's terms forbid benchmarking.** [Terms of Service](https://www.together.ai/terms-of-service), section 4.3(c), updated May 19, 2026: you will not "use or access the Services to develop a product or service that is competitive with the Company's products or services or engage in competitive analysis or benchmarking". Section 10.2 lets Together suspend or terminate an account it finds in breach, and section 14.3 forbids using its name without written consent. The three Together models are in the list because the owner chose to include them knowing this. The safe order is to get Together's written permission first and only then add `TOGETHER_API_KEY`; without the key those models are skipped. To drop them instead, delete their three entries from `src/config/models.ts`. This is not legal advice.

If a Together model fails with HTTP 403 `third_party_data_sharing_blocked`, Together is routing it through another provider and your organization's zero-data-retention setting blocks that ([privacy](https://docs.together.ai/docs/administration/privacy.md)); `pnpm preflight --live` shows it.

## 2. Check the project on your machine

In a terminal, from the project folder:

```bash
cd ~/new-project          # wherever the project lives
nvm use                   # switches to Node 24
pnpm install
pnpm exec next typegen   # generates the route types that typecheck needs
pnpm lint && pnpm typecheck && pnpm test
pnpm preflight
```

You should see the tests pass, and `pnpm preflight` end with `No failures.` (it checks your local `.env.local`; `SKIP` and `WARN` lines are fine here).

Optional: `pnpm demo:seed && pnpm dev`, then open http://localhost:3000 to see the site with simulated data. The simulated data stays on your machine; it is never copied to the production database.

## 3. Create the GitHub repository and push

**Public or private?** Make it **public** unless you have a reason not to:

- GitHub Actions is free on public repositories with standard runners ([GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)). A private repository on GitHub Free gets $12 of runner time a month; the monitors job is scheduled hourly, about 720 runs a month if GitHub started each one (on 26 and 27 December 2026 it started about five a day), and GitHub rounds every job up to a whole minute ([runner pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing)), so a private repository will likely go over and start billing.
- The code contains no secrets; all of them live in GitHub, Vercel and Turso settings.
- The daily backups are stored as artifacts of the repository, and in a public repository anyone with a GitHub account can download them. They are encrypted, so the passphrase is then the only protection: use the generated 44-character one from step 5, never a phrase you made up. See [Backups and restoring](#backups-and-restoring).
- The catch: in a public repository GitHub disables scheduled workflows after 60 days with no repository activity. See [Known limits](#known-limits-of-this-setup).

The code is under the MITNC-1.1 license, in `LICENSE`. It is a source-available license, not an OSI open-source one, so GitHub lists it as "Other".

**Create the repository**

1. Go to https://github.com/new.
2. Owner: your user. Repository name: `noisefloor`. Visibility: Public.
3. Leave "Add a README", ".gitignore" and "license" all **off** (the project has its own).
4. Click **Create repository**. Keep the page open; it shows your repository URL.

**Make the first commit and push.** The project folder is already a git repository on branch `main` with nothing committed. Replace `YOUR-USER`:

```bash
cd ~/new-project
git status --short | grep -E '\.env\.local|\.data/' && echo "STOP: secrets or the local database would be committed" || echo "OK"
git add -A
git commit -m "Initial commit"
git remote add origin https://github.com/YOUR-USER/noisefloor.git
git push -u origin main
```

The first line must print `OK`. (`.gitignore` already excludes `.env*` files except `.env.example`, the `.data/` database and build output.)

**What you should see:** on GitHub, open the **Actions** tab. A **CI** run starts within a minute and turns green after a few minutes. The **Daily run** and **Monitors** workflows are listed too. Until you finish step 8, scheduled Monitors runs fail with "The DATABASE_URL and ENCRYPTION_KEY secrets must both be set". That is expected; GitHub may email you about it.

## 4. Create the Turso database

Docs: [CLI install](https://docs.turso.tech/cli/installation), [quickstart](https://docs.turso.tech/quickstart), [`db create`](https://docs.turso.tech/cli/db/create), [`db show`](https://docs.turso.tech/cli/db/show), [`db tokens create`](https://docs.turso.tech/cli/db/tokens/create).

```bash
turso auth signup          # opens the browser; use `turso auth login` if you already have an account
```

**Pick the location.** Vercel runs the site's functions in Washington, D.C. (`iad1`) unless you change it ([Vercel functions limits](https://vercel.com/docs/functions/limitations)), and every page that is not cached talks to the database, so put the database close to it:

```bash
turso group list
```

- If it lists no group: run `turso db locations`, find the location in the eastern United States (Virginia / Washington area) and use its code: `turso group create default --location <code>`. Without `--location`, Turso picks the location closest to you ([`group create`](https://docs.turso.tech/cli/group/create)), which is fine for a test but adds latency if you are far from the US East coast.
- If a group already exists, keep it. (Extra groups need a paid Turso plan.)

**Create the database, then get its URL and a token:**

```bash
turso db create noisefloor
turso db show noisefloor --url
turso db tokens create noisefloor
```

- The URL looks like `libsql://noisefloor-<your-org>.turso.io`. This is `DATABASE_URL`.
- The token is a long string. This is `DATABASE_AUTH_TOKEN`. By default it has full access and never expires. Treat it like a password.

Save both in your password manager. Do not create the database with `--tursodb`; the app uses the libSQL client.

**Turso Free plan** ([pricing](https://turso.tech/pricing)): 100 databases, 5 GB total storage, 500 million rows read and 10 million rows written per month, 1 day of point-in-time restore. See [Known limits](#known-limits-of-this-setup) for how this app's usage compares.

## 5. Generate the secrets

```bash
openssl rand -base64 32    # → ENCRYPTION_KEY
openssl rand -hex 32       # → CRON_SECRET
openssl rand -base64 32    # → BACKUP_PASSPHRASE
```

Run each once and save the output in your password manager.

- `ENCRYPTION_KEY` encrypts the API keys users store for their monitors, and the Slack and webhook addresses their alerts go to. Vercel and the Monitors workflow must have the **same** value. If you lose it or change it, every stored key and address becomes unreadable and users must enter them again.
- `CRON_SECRET` lets the daily run tell the site to refresh. Vercel and the Daily workflow must have the same value.
- `BACKUP_PASSPHRASE` encrypts the database backups the daily workflow makes. Only GitHub needs it, and you: without it no backup can be opened, by anyone. GitHub never shows a secret again, so the password manager holds the only copy you can read.

## 6. Write your production settings file and migrate

Create a file called `.env.deploy` in the project folder. It is ignored by git (every `.env*` file except `.env.example` is), and it lets you run the checks against production from your machine. Fill in your values:

```bash
# .env.deploy — production values. Never commit this file.
DATABASE_URL=libsql://noisefloor-your-org.turso.io
DATABASE_AUTH_TOKEN=paste-the-token
ENCRYPTION_KEY=paste-the-base64-value
CRON_SECRET=paste-the-hex-value
BACKUP_PASSPHRASE=paste-the-other-base64-value
NEXT_PUBLIC_SITE_URL=https://your-project.vercel.app
# Add the provider keys you have, to check them with --live:
# ANTHROPIC_API_KEY=
# OPENAI_API_KEY=
# GEMINI_API_KEY=
# XAI_API_KEY=
# MISTRAL_API_KEY=
# DEEPSEEK_API_KEY=
# GROQ_API_KEY=
# TOGETHER_API_KEY=
```

`NEXT_PUBLIC_SITE_URL` is a guess for now: Vercel will give the site `https://<project-name>.vercel.app` if that name is free. You confirm it in step 7.

Create the tables in the new database, then check everything:

```bash
(set -a && . ./.env.deploy && pnpm db:migrate)
pnpm preflight --env-file .env.deploy
```

You should see `Migrations applied.`, then preflight lines like `PASS  Database reachable — libsql://…` and `PASS  Migrations — all N applied`. Fix every `FAIL` before going on. `SKIP` lines for models whose key you left out are fine.

**Optional, costs a fraction of a cent:** check that each provider key and model id works by sending one tiny request per model:

```bash
pnpm preflight --env-file .env.deploy --live
```

It prints the worst-case cost first (one request of up to 32 output tokens per model with a key; well under one cent in total at the list prices in `src/config/models.ts`), then one line per model with what it replied. A `FAIL … auth` line means the key is wrong; `FAIL … not_found` means the provider no longer serves that model id.

## 7. Import the project into Vercel and deploy

1. Go to https://vercel.com/new. If asked, click **Continue with GitHub** and install the Vercel GitHub app. When GitHub asks which repositories it may access, choose **Only select repositories** → `noisefloor` → **Install**.
2. Next to `noisefloor`, click **Import**.
3. **Project Name:** `noisefloor` (this decides the `.vercel.app` address). **Framework Preset:** Next.js (detected). Leave **Root Directory**, **Build Command** and **Install Command** alone: `vercel.json` sets them (`pnpm db:migrate && pnpm build`, so every production deploy migrates the database before building).
4. Open **Environment Variables** and add the rows below. You can paste several `NAME=value` lines into the Key field at once. Mark the secret ones as **Secret** if the form offers the choice.

| Name | Value | Required |
|---|---|---|
| `ENABLE_EXPERIMENTAL_COREPACK` | `1` | Yes. Makes Vercel use pnpm 11 from `package.json`; without it Vercel picks pnpm 9 or 10 from the lockfile ([Vercel package managers](https://vercel.com/docs/package-managers), [Corepack](https://vercel.com/docs/builds/configure-a-build#corepack)). |
| `NEXT_PUBLIC_SITE_URL` | `https://your-project.vercel.app` (the address Vercel gave the project; confirm it after the first deploy) | Yes |
| `DATABASE_URL` | from step 4 | Yes |
| `DATABASE_AUTH_TOKEN` | from step 4 | Yes |
| `ENCRYPTION_KEY` | from step 5 | Yes |
| `CRON_SECRET` | from step 5 | Yes |
| `NEXT_PUBLIC_CONTACT_EMAIL` | an address you read | Optional: shown in the footer, reply-to on emails |
| `NEXT_PUBLIC_REPO_URL` | `https://github.com/YOUR-USER/noisefloor` | Optional, for a public repository: linked from the footer, the about page and the methodology page |
| `NEXT_PUBLIC_ISSUES_URL` | `https://github.com/YOUR-USER/noisefloor/issues` | Optional: the way to get in touch that the about page, the privacy policy and the terms offer while there is no contact address. The pages say that it is public |
| `RESEND_API_KEY`, `EMAIL_FROM` | see step 10 | Optional: add later |
| `OPS_WEBHOOK_URL` | the address of a Slack-compatible incoming webhook | Optional: a message to you when the site records a new error (see [Errors, analytics and page speed](#errors-analytics-and-page-speed)) |
| `NEXT_PUBLIC_OPERATOR_NAME` | your name, your organisation's, or the handle you publish under | Optional: named on the about page, in the privacy policy and in the terms |
| `NEXT_PUBLIC_OPERATOR_URL` | a public page about you, such as your profile | Optional: the about page links the name to it |
| `NEXT_PUBLIC_DATA_LICENCE_URL`, `NEXT_PUBLIC_DATA_LICENCE_NAME` | the address of the licence text, and its name | Optional: the about page names the licence of the code and the published readings, the terms name it for the readings, and model pages carry it in their Dataset markup |

Do **not** add the model provider keys to Vercel (the site never calls the models), and never add `ALLOW_MOCK_PROVIDER`.

5. Click **Deploy**.

**What you should see:** a build log that includes `Migrations applied.` and then the Next.js build, ending with the deployment marked **Ready** after a few minutes. Click the screenshot or **Visit**. The home page loads with an empty board: no models have data until the first daily run.

**Confirm the address.** In the project, open **Settings → Domains**. If the production domain is not exactly what you put in `NEXT_PUBLIC_SITE_URL`, change the variable (**Settings → Environment Variables**, edit, save), then redeploy: **Deployments** → the latest one → **⋯** → **Redeploy**. Changes to variables only reach new deployments ([Vercel environment variables](https://vercel.com/docs/environment-variables)). Update `.env.deploy` too.

**Check the deployed site** (replace the address):

```bash
pnpm preflight --env-file .env.deploy --site https://your-project.vercel.app
```

Expect `PASS  GET /api/health`, `WARN  Last completed daily run — none yet`, and `PASS` for both `/api/revalidate` lines (the wrong secret is rejected with HTTP 401, the right one accepted).

**About this Vercel setup**

- Only production and the `staging` branch build. `vercel.json`'s `ignoreCommand` runs `scripts/vercel-ignore.sh`, which cancels builds for every other preview branch, because the build runs the database migrations and must only ever see its own database (see [Staging](#staging)). Canceled builds still count toward Hobby's 100 deployments per day ([Ignored Build Step](https://vercel.com/docs/project-configuration/project-settings#ignored-build-step)).
- Node is pinned to 24 by `"engines": { "node": "24.x" }` in `package.json`, which overrides the project setting ([Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)). The workflows read `.nvmrc` (also 24).
- The monitor page (`src/app/monitors/[id]/page.tsx`) sets `maxDuration = 300` so "run now" can finish. 300 seconds is the Hobby maximum ([Vercel functions limits](https://vercel.com/docs/functions/limitations)), so it works on the free plan; nothing in the code needs a paid plan.
- Security headers (Content-Security-Policy, HSTS, `X-Frame-Options` and others) are set in `next.config.ts`. HSTS and `upgrade-insecure-requests` are only sent when `NEXT_PUBLIC_SITE_URL` starts with `https://`.

## 8. Set the GitHub Actions secrets and variables

On GitHub: your repository → **Settings** → **Secrets and variables** → **Actions**.

On the **Secrets** tab, click **New repository secret** for each row (name exactly as shown, value without quotes):

| Secret | Value | Used by |
|---|---|---|
| `DATABASE_URL` | from step 4 | Daily, Monitors |
| `DATABASE_AUTH_TOKEN` | from step 4 | Daily, Monitors |
| `CRON_SECRET` | same as in Vercel | Daily |
| `ENCRYPTION_KEY` | same as in Vercel | Monitors |
| `BACKUP_PASSPHRASE` | from step 5 | Daily: encrypts the backup. Without it the run prints a warning and makes none |
| `OPS_WEBHOOK_URL` | the address of a Slack-compatible incoming webhook | Daily, Monitors (optional): a message to you when a job crashes. Without it, Monitors opens a GitHub issue about new errors |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | a Telegram bot's token from BotFather, and the id of your chat with that bot | Daily (optional): one message to you after each run with the valid answers, the models short of a full day, the changes flagged and the day's API cost. Write to the bot once first; a bot cannot start a chat |
| `ANTHROPIC_API_KEY` | your key (paid) | Daily: the seven tracked `anthropic/*` models |
| `OPENAI_API_KEY` | your key | Daily: `openai/gpt-6.3-astra`, `openai/gpt-6-luna` |
| `GEMINI_API_KEY` | your key (the name is `GEMINI_`, not `GOOGLE_`) | Daily: four of the tracked models, `google/gemini-3.5-flash-lite`, `google/gemini-3.1-flash-lite`, `google/gemma-4-26b-a4b-it`, `google/gemma-4-31b-it`. Untracked: `google/gemini-4-carbon` and four more (paid key) |
| `XAI_API_KEY` | your key | Daily: `xai/grok-4.7` |
| `MISTRAL_API_KEY` | your key | Daily: `mistral/mistral-large-4-0` |
| `DEEPSEEK_API_KEY` | your key | Daily: `deepseek/deepseek-flash` |
| `GROQ_API_KEY` | your key (paid plan) | Daily: `groq/gpt-oss-120b`, `groq/gpt-oss-20b` |
| `TOGETHER_API_KEY` | your key (see the terms note in step 1) | Daily: `together/deepseek-v4.1-flash-1214`, `together/glm-5.3-flash`, `together/muse-glimmer-30b` |
| `CLOUDFLARE_API_TOKEN` | a token made with the "Workers AI" template | Daily: `cloudflare/gemma-4-26b`, `cloudflare/gpt-oss-20b`, `cloudflare/mistral-small-3.1`, `cloudflare/glm-4.7-flash`, `cloudflare/llama-4-scout` |
| `CLOUDFLARE_ACCOUNT_ID` | the account id from the dashboard URL | Daily: needed together with the token |
| `ZAI_API_KEY` | your key | Daily: `zai/glm-4.7-flash`, `zai/glm-4.5-flash` |
| `KILO_API_KEY` | a personal access token from a free Kilo account | Daily: `kilo/nemotron-3.5-super-vl` (without it the model stops at about 100 answers a day, which is too few) |
| `RESEND_API_KEY` | step 10 | Monitors (optional) |
| `EMAIL_FROM` | step 10, e.g. `Noisefloor <alerts@mail.your-domain.com>` | Monitors (optional) |

The tracked models need `GEMINI_API_KEY`, `CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID`, `ZAI_API_KEY` and `KILO_API_KEY` (Qwen3.8 27B on OVHcloud takes no key). The other provider keys do nothing until you move that provider's model from `UNTRACKED_MODELS` into `TRACKED_MODELS` in `src/config/models.ts`.

Add only the provider keys you have; a missing key skips those models and the run still succeeds.

On the **Variables** tab, click **New repository variable**:

| Variable | Value | Used by |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | the confirmed address from step 7, e.g. `https://your-project.vercel.app` | Daily (to refresh the site), Monitors (links in alerts, uptime check), Smoke test |
| `NEXT_PUBLIC_CONTACT_EMAIL` | same as in Vercel, if you set it | Monitors (optional) |
| `RUN_REPS_PER_ITEM` | leave unset (default 1) | Daily (optional, see [What it costs](#what-it-costs)) |

## 9. Run the daily workflow by hand

Read [What it costs](#what-it-costs) first. Start with one cheap model to prove the pipeline end to end.

**Trial run (one model, one repeat: 144 requests):**

1. Repository → **Actions** → **Daily run** (left column) → **Run workflow** (right).
2. Branch `main`. **model:** a cheap model you have a key for, for example `anthropic/claude-haiku-5-5`. **reps:** `1`.
3. Click **Run workflow**. Refresh after a few seconds and open the new run.

**What you should see:** the job runs `Check configuration`, `pnpm db:migrate`, then `Run suite and detector`. When it finishes, the run's **Summary** shows a table like:

```
Daily run 2026-12-20 (1 reps per item)
  anthropic/claude-haiku-5-5       planned 144, sent 144, ok 144, errors 0, quality pass 87.5%, new events 0
```

(Your numbers will differ.) A model line saying `stopped early: first … calls failed (auth)` means its key is wrong. The job fails (red) only if the harness itself broke or no model could run at all; one provider having an outage shows up as errors on that model's line, not as a failed job.

**Full run:** run the workflow again with both fields empty. It sends the 144 items once to every tracked model that can run, all models in parallel. Expect about 80 to 100 minutes: Qwen3.8 27B on OVHcloud is held to 2 requests a minute, and the Z.ai models answer slowly. After this the schedule takes over: every day at 03:41 UTC.

**What the site shows:** at the end of each run the workflow calls `/api/revalidate`, and the pages pick up the new data on their next visit. The board now lists the models with their first day of data. Each model shows as **calibrating** at first: quality and refusal need 7 valid days, speed and length need 10, before the detector can flag anything (`src/config/monitoring.ts`). So for the first week or two you will see measurements but no change flags. That is by design.

Also run **Monitors** once (**Actions → Monitors → Run workflow**). With no users yet, its summary says `monitors: 0 due, 0 complete, …`.

Finally:

```bash
pnpm preflight --env-file .env.deploy --site https://your-project.vercel.app
```

should now show `PASS  Last completed daily run — <today>`. Run this line any time you want to know the deployment is healthy; a `WARN` on the last run date is the first sign the schedule stopped.

## 10. Optional: email with Resend

Without email, sign-up does not confirm addresses, password reset is turned off, and monitor alerts can go only to Slack or webhook channels. With it, all three work.

1. Sign up at https://resend.com.
2. **Domains → Add Domain.** Use a subdomain such as `mail.your-domain.com` (Resend recommends a subdomain). Pick the region closest to your users.
3. Copy the DNS records Resend shows (DKIM and SPF: `TXT` plus `MX` or `CNAME`) into your domain's DNS settings exactly as shown. If your DNS host offers proxying for a CNAME, turn it off. Verification often completes within 15 minutes but can take up to 72 hours ([Resend: add a domain](https://resend.com/docs/add-a-domain)). Add a DMARC record after it verifies, as Resend suggests.
4. **API Keys → Create API Key.** Copy it.
5. Set `RESEND_API_KEY` and `EMAIL_FROM` (for example `Noisefloor <alerts@mail.your-domain.com>`; the address must be on the verified domain):
   - in Vercel (**Settings → Environment Variables**), then redeploy;
   - in GitHub (**Secrets** tab, step 8);
   - in `.env.deploy`, with quotes because of the space and angle brackets (`EMAIL_FROM="Noisefloor <alerts@mail.your-domain.com>"`), then `pnpm preflight --env-file .env.deploy` should print `PASS  Email`.

**Resend Free plan** ([pricing](https://resend.com/pricing)): 3,000 emails a month, at most 100 a day, 3 domains, 30 days of data retention.

## 11. Optional: a custom domain

1. Vercel project → **Settings → Domains → Add**, enter the domain, and add the DNS records Vercel shows at your DNS host ([Vercel: add a domain](https://vercel.com/docs/domains/working-with-domains/add-a-domain)). Wait until it shows as valid.
2. Change `NEXT_PUBLIC_SITE_URL` to `https://your-domain.com` in Vercel (then **Redeploy**), in the GitHub variable, and in `.env.deploy`.
3. Run `pnpm preflight --env-file .env.deploy --site https://your-domain.com`.

People signed in on the old address will have to sign in again on the new one.

---

## 12. Tell search engines the site exists

A new site is in no search index until someone tells the search engines about it. Do this once the name and the address are final, because a property is tied to one address.

**Google Search Console**

1. Open [search.google.com/search-console](https://search.google.com/search-console) and add a property of the type **URL prefix** with the site's full address. (A Domain property needs a domain you own; a `vercel.app` address cannot have one.)
2. Choose the **HTML tag** method and copy the value inside `content="…"`.
3. In Vercel, add the production variable `GOOGLE_SITE_VERIFICATION` with that value and **Redeploy**. The site then prints the tag on every page.
4. Back in Search Console press **Verify**, then open **Sitemaps**, enter `sitemap.xml` and submit.
5. Under **URL inspection**, request indexing once each for the home page, `/models`, `/methodology` and one guide.

**Bing Webmaster Tools** (ChatGPT search and Copilot also draw on Bing's index)

1. Open [bing.com/webmasters](https://www.bing.com/webmasters) and choose **Import from Google Search Console**, which carries the verification and the sitemap across.
2. Or add the site by hand with the **HTML meta tag** method: put the `msvalidate.01` value in the production variable `BING_SITE_VERIFICATION`, redeploy, verify, and submit `sitemap.xml`.

The menu names above may differ slightly from what the two tools show today.

**What the site already publishes for crawlers:** `/robots.txt` (everything is open except the cache-refresh endpoint), `/sitemap.xml` (pages that may be indexed: a model appears once it has a scored reading), `/llms.txt`, `/models.md` and each model's `latest.md` (plain-text copies for AI assistants), the JSON API under `/api/v1`, and the change feed. When a data licence is chosen, set `NEXT_PUBLIC_DATA_LICENCE_URL` and the dataset markup carries it.


---

## 13. Optional: a fallback trigger for the daily run

GitHub does not promise that a scheduled workflow starts on time, or at all: it delays and drops scheduled runs when it is busy. On this project's first day it started none, and on 26 and 27 December 2026 the daily run began about seven hours late (10:33 and 10:41 UTC).

**What happens without any setup.** The "Monitors" workflow starts the day's run itself. Whenever GitHub starts Monitors at or after 03:41 UTC, it starts "Daily run" if no run of it from that UTC day is still going or has succeeded and the day has had fewer than two (`scripts/start-daily-run.ts`). It uses the workflow's own token, which [may start a workflow this way](https://docs.github.com/en/actions/concepts/security/github_token). It never starts the run before 03:41 UTC, nor after 23:30 UTC, when the run would be counted as the next day's. GitHub does not start Monitors every hour either (on those two days about five times a day, for example at 23:47, 06:01, 13:39 and 18:57 UTC), so the daily run begins with the first Monitors run after 03:41 UTC, not at a fixed time. Its log line says what it did; a refusal from GitHub is a warning on the Monitors run.

What follows from this:

- GitHub's own scheduled run can still arrive later the same day. It then sends only what is missing, tries the calls that failed again, and makes a second backup.
- A run that failed or was cancelled is not counted as done, so a later Monitors run tries again, but only until the day has had two runs, whoever started them: each attempt can use over an hour of the free Actions minutes. After that, fix the fault and start the run by hand.
- A narrowed manual run (one started by hand for some models only) counts as the day's run, so after one, start the full run by hand.
- An error notice can be reported twice (after a Monitors run that failed, the next one counts from the last run that succeeded) or, if the issue cannot be written, missed, so `pnpm ops:errors` stays the full record.
- GitHub tells whoever started a run about its result ([notifications](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs)), and here that is GitHub's bot, so the red run sends you no email. Instead, any "Daily run" that fails, a failed backup included, opens an issue assigned to you, "The daily run failed", with a link to the run, or adds a comment to the open one. A run that is cancelled, or that GitHub never starts because the minutes are used up, opens none. Close the issue when it is fixed.

**The fallback you can add** covers the case where GitHub starts neither workflow: the site starts the run.

How it works: `vercel.json` declares one cron job. Once a day, some time between 04:00 and 04:59 UTC, Vercel calls `/api/cron/daily-run` on the production site with the `CRON_SECRET`. That endpoint asks GitHub whether a "Daily run" has started that UTC day and is still going or has succeeded. If not, it starts one. It does the same for "Monitors" (no run in the last 50 minutes). When a run has already started, it does nothing.

Set it up:

1. On GitHub: your profile picture → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Name it, pick the longest expiry offered, choose **Only select repositories** and select this repository, and under **Repository permissions** set **Actions** to **Read and write**. Generate it and copy the token.
2. In Vercel, add the production variable `GITHUB_DISPATCH_TOKEN` with that token, marked sensitive, and **Redeploy**. From a terminal with the token on the clipboard: `pbpaste | vercel env add GITHUB_DISPATCH_TOKEN production --sensitive`.
3. Check it: `curl -s -H "Authorization: Bearer <CRON_SECRET>" https://<your-site>/api/cron/daily-run`. The answer names what it did for each workflow: `dispatched`, `skipped` (with the run it found) or `failed` (with GitHub's status code; 401 or 403 means the token is wrong or lacks the permission).

The same daily call also does the site's clean-up, whether or not the fallback is set up: it deletes expired sessions, used links, old attempt counts and old error rows, which the privacy policy promises. `cleanup` in the answer says `done` or `failed`. Without the token the answer is `fallback: not configured` and the call still counts as a success.

Limits to know: on Vercel's free plan a cron job runs once a day, so this covers the daily run fully but starts "Monitors" only once a day, not hourly. Vercel does not retry a failed call. When the token expires the fallback answers 502 until you replace it; GitHub emails you before a token expires.

---

## What it costs

**Hosting: $0** at launch on the free plans above. GitHub Actions minutes are free if the repository is public.

**Model API calls: $0 for thirteen of the twenty tracked models** (see "Running for free" in step 1). The site's cost charts still show what the answers would cost at list price.

**The seven Anthropic models are paid for,** since 29 December 2026, on a key with a monthly spend limit set in the Anthropic Console. Their rows are in the table below. To stop paying for one, move its entry from `TRACKED_MODELS` to `UNTRACKED_MODELS` in `src/config/models.ts` and deploy: the daily run then stops calling it. The detector's threshold is set for 20 tracked models (`detectConfig.streamBudget`), which is how many there are now, so an eighth paid model means taking another off the list.

Measured on the first day, 29 December 2026: the seven used 67,478 input and 167,323 output tokens between them, which is **$2.48 at list price, or about $74 for 30 days**. Reasoning is switched off or at its lowest effort for these models, so the day came in near the table's "300 out" column and far below its ceiling. The site's cost charts show each model's own figure.

**If you track more models, you pay each provider.** The table is an **estimate** for every model in `src/config/models.ts`, tracked or not, from the prices there (each entry cites its source page, checked 2026-12-20). Google lists the two Gemma 4 models as free of charge with no paid tier.

Per tracked model per day: 144 items × 1 repeat = **144 requests**.

- Input: the suite's prompts average 161 characters (computed from `src/core/suite`); with message framing, assume about 60 input tokens per request. 144 × 60 = 8,640 input tokens.
- Output: every request may use up to 1,024 output tokens (`RUN_MAX_OUTPUT_TOKENS`). How many a model really uses is not known until it runs, and reasoning models count their thinking as output. The table shows an assumed typical 300 tokens per answer (144 × 300 = 43,200) and the ceiling of 1,024 (144 × 1,024 = 147,456).
- Cost = input tokens × input price + output tokens × output price, prices per million tokens.

| Model | Price in / out (per 1M tokens) | Input per day | Day at 300 out | Day at 1,024 out (ceiling) |
|---|---|---|---|---|
| Gemini 3.5 Flash-Lite (tracked, free tier) | $0.30 / $2.50 | $0.003 | $0.11 | $0.37 |
| Gemini 3.1 Flash-Lite (tracked, free tier) | $0.25 / $1.50 | $0.002 | $0.07 | $0.22 |
| Gemma 4 26B and 31B (tracked) | free of charge | $0 | $0 | $0 |
| Qwen3.8 27B on OVHcloud (tracked, free without a key) | $0.47 / $3.19 | $0.004 | $0.14 | $0.47 |
| GLM-4.7-Flash and GLM-4.5-Flash on Z.ai (tracked) | free of charge | $0 | $0 | $0 |
| Nemotron 3.5 Super VL via Kilo (tracked) | free of charge | $0 | $0 | $0 |
| Gemma 4 26B on Cloudflare (tracked, free allowance) | $0.10 / $0.30 | $0.001 | $0.01 | $0.05 |
| GPT OSS 20B on Cloudflare (tracked, free allowance) | $0.20 / $0.30 | $0.002 | $0.01 | $0.05 |
| Mistral Small 3.1 on Cloudflare (tracked, free allowance) | $0.35 / $0.56 | $0.003 | $0.03 | $0.08 |
| GLM-4.7-Flash on Cloudflare (tracked, free allowance) | $0.06 / $0.40 | $0.001 | $0.02 | $0.06 |
| Llama 4 Scout on Cloudflare (tracked, free allowance) | $0.27 / $0.85 | $0.002 | $0.04 | $0.13 |
| Claude Fable 5.2 (tracked, paid) | $8.00 / $40.00 | $0.069 | $1.80 | $5.97 |
| Claude Opus 5.6 (tracked, paid) | $4.00 / $20.00 | $0.035 | $0.90 | $2.98 |
| Claude Sonnet 5.6, Sonnet 5.5 and Sonnet 5 (tracked, paid), each | $2.00 / $10.00 | $0.017 | $0.45 | $1.49 |
| Claude Haiku 5.5 (tracked, paid) | $0.10 / $0.50 | $0.001 | $0.02 | $0.07 |
| Claude Haiku 4.5 (tracked, paid) | $1.00 / $5.00 | $0.009 | $0.22 | $0.75 |
| **The 7 paid models that are tracked** | | | **≈ $4.30 / day (≈ $129 / 30 days)** | **≈ $14 / day (≈ $427 / 30 days)** |
| GPT-6.3 Astra | $8.00 / $40.00 | $0.069 | $1.80 | $5.97 |
| GPT-6 Luna | $0.10 / $0.50 | $0.001 | $0.02 | $0.07 |
| Gemini 4 Carbon | $4.00 / $20.00 | $0.035 | $0.90 | $2.98 |
| Gemini Helium | $1.50 / $7.50 | $0.013 | $0.34 | $1.12 |
| Gemini Hydrogen | $1.50 / $7.50 | $0.013 | $0.34 | $1.12 |
| Gemini 3.8 Flash | $0.75 / $3.75 (doubles on 2027-01-01) | $0.006 | $0.17 | $0.56 |
| Gemini 3.6 Flash | $0.75 / $3.75 (doubles on 2027-01-01) | $0.006 | $0.17 | $0.56 |
| Grok 4.7 | $2.00 / $6.00 | $0.017 | $0.28 | $0.90 |
| Mistral Large 4 | $0.70 / $2.10 | $0.006 | $0.10 | $0.32 |
| DeepSeek Flash | no single list price (peak/off-peak pricing) | ? | ? | ? |
| GPT OSS 120B on Groq | $0.33 / $0.71 | $0.003 | $0.03 | $0.11 |
| GPT OSS 20B on Groq | $0.17 / $0.36 | $0.001 | $0.02 | $0.05 |
| DeepSeek V4.1 Flash 1214 on Together | $0.24 / $0.96 | $0.002 | $0.04 | $0.14 |
| GLM-5.3 Flash on Together | $0.15 / $0.50 | $0.001 | $0.02 | $0.08 |
| Muse Glimmer 30B on Together | $0.35 / $1.50 | $0.003 | $0.07 | $0.22 |
| GLM-4.7-Flash on Cloudflare | $0.06 / $0.40 | $0.001 | $0.02 | $0.06 |
| GPT OSS 120B on Cloudflare | $0.35 / $0.75 | $0.003 | $0.04 | $0.11 |
| Llama 4 Scout on Cloudflare | $0.27 / $0.85 | $0.002 | $0.04 | $0.13 |
| **The 17 priced models that are not tracked** | | | **≈ $4.40 / day (≈ $132 / 30 days)** | **≈ $15 / day (≈ $435 / 30 days)** |

Worked example, GPT-6.3 Astra at 300 output tokens: 8,640 × $8 / 1,000,000 = $0.069 input; 43,200 × $40 / 1,000,000 = $1.73 output; $1.80 a day.

These are list prices. The four larger Google models are free on Google's free tier too, but capped at 20 requests a day. Among the untracked models, GPT-6.3 Astra alone is about 41% of the total. To start cheaply, add keys only for the small models first (Luna, Mistral Large, Grok): about $0.40 a day at 300 output tokens, $1.29 at the ceiling. The five open models on Groq and Together add about $0.18 a day ($0.60 at the ceiling). Set a monthly spend limit in each provider's console as a safety net.

**`RUN_REPS_PER_ITEM` trades cost against sensitivity.** The default is 1, the most the free limits of the tracked models carry (at 3, Qwen on OVHcloud alone would take almost four hours a day). Requests, cost and run time scale in direct proportion: 3 repeats are three times 1. More repeats shrink the day-to-day noise in each model's daily score, so the detector can flag smaller changes. Roughly, the noise from sampling falls with the square root of the number of samples, so halving the smallest detectable change takes about four times the repeats; differences between days that are not sampling noise do not shrink at all. The methodology page shows the detection power at the current setting. To change it, edit the default in `src/config/monitoring.ts`, run `pnpm audit:detector` (about 12 minutes; it simulates the suite at that number and rewrites the report the methodology page prints), and push both.

## Day-two operations

**Adding a tracked model.** Add an entry to `TRACKED_MODELS` in `src/config/models.ts`: id, provider, the provider's exact API model id, and `pricing` with the price **and the URL of the provider page it came from** plus the date checked. The site shows cost charts and the price source; a price without a source would break the project's rule that no number appears without one (if you cannot find a list price, use `pricing: null`). If the provider is new to the daily workflow, add its key as a secret and add one line to the `env:` block of the "Run suite and detector" step in `.github/workflows/daily-run.yml` (the key names are in `src/core/providers/registry.ts`). Push. Check it with `pnpm preflight --env-file .env.deploy --live`. The new model starts calibrating on its first day.

**Removing a tracked model.** Delete its entry and push. The next daily run marks it inactive; its history stays in the database.

**Changing the statistics.** A pull request that touches `src/core/stats`, `src/config/monitoring.ts` or `scripts/audit-detector.ts` starts the "Detector audit" workflow (about ten minutes). It runs the simulation behind the methodology page's tables again and fails when `src/core/stats/audit-report.json` no longer matches what the code computes. To bring the report up to date, download that run's `audit-report` artifact and commit it in place of the old file; the same code always gives the same report, apart from its date and running time.

**Changing the test suite or graders.** Anything that changes what a model is asked or how it is graded changes the suite version (a hash in `src/core/suite`). Results are only compared within one version, so every model starts a new series and calibrates again (7–10 days without flags). Batch such changes.

**Rotating `ENCRYPTION_KEY`: not supported.** There is no re-encryption tool. Changing the key makes every stored provider key and every Slack or webhook address unreadable; users would have to delete and re-add them. Only do it if the key leaked, and tell your users.

**Rotating other secrets.** `CRON_SECRET`, the Turso token and provider keys can be replaced at any time: update the value in Vercel (then redeploy) and/or GitHub. For Turso, create a new token with `turso db tokens create noisefloor`; to invalidate old ones, see `turso db tokens --help`. A new `BACKUP_PASSPHRASE` applies to new backups only: keep the old one until the last backup made with it has expired.

**Reading logs.**
- Daily run and monitors: **Actions** → the workflow → a run. The **Summary** shows the per-model table; click the job, then a step, for the full log.
- The website: Vercel project → **Logs**. Hobby keeps runtime logs for 1 hour ([Vercel limits](https://vercel.com/docs/limits)), so look soon after a problem.

**When a provider key fails.** The summary line for those models says `stopped early: first … calls failed (auth)` or shows many errors. Create a new key in the provider console, replace the GitHub secret, then re-run with **model** set to the affected ids. A re-run on the same day only sends the requests that do not yet have a valid answer, so it does not double-charge.

**When a provider changes or retires a model id.** `preflight --live` shows `not_found`. Update `apiModel` in `src/config/models.ts`. If it is a genuinely different model, give it a new `id` rather than continuing the old series.

## Backups and restoring

**What runs when.** The last steps of every "Daily run" copy the whole database into a fresh SQLite file, check that copy (SQLite's integrity check, every foreign key, and the row count of every table against the source), compress and encrypt it, decrypt it again and repeat the checks, then store the file. So each backup has been restored once by the time it is kept. If any of this fails the run turns red, and the workflow opens an issue assigned to you, "The daily run failed", or comments on the open one. The script is `scripts/backup.ts`; its first comment describes the file format (gzip, then AES-256-GCM with a key made from `BACKUP_PASSPHRASE`, which must have at least 32 characters). The number of rows in each table is encrypted too. The job log shows only the number of tables, the total number of rows, the file size and its SHA-256; run `pnpm backup verify <file>` yourself to see the count of each table.

**Where the files are.** Each is an artifact of its run, named after the UTC day, such as `noisefloor-2026-12-27`, and GitHub deletes it after 14 days. A second run on the same day makes a second backup.

- **Space.** GitHub Free includes 500 MB of storage for artifacts ([GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)). On 26 December 2026 the database was about 6 MB. With two runs a day ([step 13](#13-optional-a-fallback-trigger-for-the-daily-run)) there are two copies a day: 28 copies come to about 170 MB even before compression. The allowance is then reached when one backup is about 18 MB (500 / 28); the size is in the log of the backup step. When you get near it, lower `retention-days` in `daily-run.yml`.
- **What they hold.** Everything in the database: users' email addresses, password hashes, encrypted provider keys and alert addresses, and the prompts and replies of their monitors. Whoever can read the repository can [download its artifacts](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts). If you make it public that is everyone with a GitHub account, and the passphrase is then the only protection.
- **Copies you make.** The privacy policy tells users that backups expire within 14 days, which GitHub does for the artifacts. Delete any backup you download or make by hand within 14 days too.
- **Deleted accounts.** Data a user has deleted stays in the older backups until those expire.
- **What they do not hold.** The secrets. A restored database is only useful with the same `ENCRYPTION_KEY`, so keep that in your password manager too.

Turso also keeps its own history: on the Free plan you can go back to any moment in the last 24 hours ([point-in-time recovery](https://docs.turso.tech/features/point-in-time-recovery)).

**Check or open a backup.** Work outside the project folder, because an opened backup is personal data in the clear. The run id is in the address of the run's page, or in the first column of `gh run list --workflow daily-run.yml`.

```bash
mkdir -p ~/noisefloor-backups
gh run download <run-id> --name noisefloor-2026-12-27 --dir ~/noisefloor-backups

# checks only
(set -a && . ./.env.deploy && pnpm backup verify ~/noisefloor-backups/noisefloor-2026-12-27.nfbak)

# a plain SQLite file
(set -a && . ./.env.deploy && pnpm backup decrypt ~/noisefloor-backups/noisefloor-2026-12-27.nfbak --out ~/noisefloor-backups/noisefloor-restored.db)
```

To make a backup by hand, for example before a risky migration: `pnpm backup create --out ~/noisefloor-backups/before-change.nfbak` with the same `.env.deploy` prefix.

**Restore: turn a copy into the live database.** Both ways create a new database and leave the old one alone, so you can still change your mind. Whatever was written after the copy was taken is missing from it.

1. Stop the two jobs that write: `gh workflow disable daily-run.yml` and `gh workflow disable monitors.yml`.
2. Create the new database, one of:
   - **The last 24 hours, from Turso's history** (the time in UTC): `turso db create noisefloor-restored --from-db noisefloor --timestamp 2026-12-27T09:00:00Z`
   - **From a backup:** decrypt it as above, then `turso db import ~/noisefloor-backups/noisefloor-restored.db`. The database takes the file's name without `.db` ([`db import`](https://docs.turso.tech/cli/db/import)).
3. Get its address and a token: `turso db show noisefloor-restored --url` and `turso db tokens create noisefloor-restored`. Put both in `.env.deploy` and run `pnpm preflight --env-file .env.deploy`: it must say `PASS  Database reachable` and `PASS  Migrations`.
4. Change `DATABASE_URL` and `DATABASE_AUTH_TOKEN` in Vercel and redeploy, then change both GitHub secrets.
5. `gh workflow enable daily-run.yml` and `gh workflow enable monitors.yml`, start "Smoke test" by hand, and delete the decrypted file. Destroy the old database only when you are sure: `turso db destroy noisefloor`.

**Restore drill, 26 December 2026.** The whole path was run once for real: a backup of the production database (19 tables, 5,328 samples, 1.5 MB encrypted), `verify`, `decrypt`, `turso db import` into a scratch database, then a second backup taken from that restored database. All 19 table counts matched, and the scratch database and the decrypted file were then deleted. It showed one thing worth knowing: for its first minutes a database that Turso has just imported reads slowly (about 9 seconds for 500 samples), so run `pnpm preflight` against it and give it a few minutes before you point the site at it. `pnpm backup` falls back to smaller pages when a source is that slow.

## Rolling back a bad deploy

**Fastest: point the site back at the previous deployment.** Vercel project → **Production Deployment** → **Instant Rollback**, or from the project folder:

```bash
vercel rollback
```

It takes effect at once because nothing is rebuilt. On the Hobby plan you can go back only to the deployment just before the current one ([Instant Rollback](https://vercel.com/docs/instant-rollback)). The old deployment comes back with the environment variables and the cron job it was built with. This was rehearsed on the live site on 28 December 2026: the rollback took 3 seconds, the previous version was served within half a minute, and `vercel promote` of the newer deployment took 3 seconds to bring it back.

**After a rollback, pushes to `main` no longer go live.** Vercel still builds them, but stops pointing the site at new deployments until you promote one ([undo a rollback](https://vercel.com/docs/instant-rollback#undo-a-rollback)). So:

1. Undo the change in the code as well: `git revert <commit>`, then `git push`. Wait for the deployment to be **Ready**.
2. Make it live, which also switches automatic deployment back on: `vercel promote <address of the new deployment>`.
3. Start "Smoke test" by hand (**Actions → Smoke test → Run workflow**). A rollback or a promotion does not start it.

**To go back further than one deployment,** or when a few minutes do not matter, skip the rollback: `git revert <commit>` and push. That builds and goes live like any other push.

**When a database migration is the problem.** Migrations run during the build (`pnpm db:migrate && pnpm build`), before the new version is live, and they only go forward. No rollback, promotion or `git revert` undoes one.

- **The rule that keeps rollbacks safe:** a migration must leave the version that is live now working. Add tables and columns in one deploy. Remove or rename the old ones in a later deploy, when no version you might roll back to needs them.
- **A migration that fails** is applied not at all: its statements run in one transaction, the build stops, and the old version stays live. Fix the migration and push.
- **A migration that worked but was wrong:** never edit or delete its file, because the database has recorded it as done. Change `src/db/schema.ts`, run `pnpm db:generate` and push the new migration that corrects it.
- **Reverting a commit that contains a migration:** keep the migration, or the files and the database no longer agree. `git revert --no-commit <commit>`, then `git restore --source=HEAD --staged --worktree drizzle src/db/schema.ts`, then `git commit`.
- **A migration that destroyed data:** roll the site back, then restore a copy from before it ("Backups and restoring"). The build log has the time.
- While the site is rolled back, a push still builds, and so still migrates the live database.
- **The same rule holds for how data is written, not only for tables.** The release that started encrypting Slack and webhook alert addresses (27 December 2026) is an example: an alert address saved after it cannot be read by the version before it, whose account page would fail for that user. Before rolling back across a change like that, check whether such rows exist (`turso db shell noisefloor "select count(*) from alert_channels where target <> ''"`); if they do, fix forward instead.

## Smoke test and uptime check

**Smoke test: did this deploy break the site?** `scripts/smoke.ts` reads the live site and checks that the main pages answer, every page in the sitemap has its title, description, canonical address and structured data, the share images, text files, feed and API work, signed-out visitors are sent to the right place, the protected endpoints refuse a call without the secret, and the security headers are there. It changes nothing and needs nothing installed but Node 24, so you can also run it yourself against the live address:

```bash
(set -a && . ./.env.deploy && node scripts/smoke.ts --site "$NEXT_PUBLIC_SITE_URL")
```

`.github/workflows/smoke.yml` runs it after every production deployment. Vercel reports a finished deployment to GitHub as a [commit status](https://vercel.com/docs/git/vercel-for-github#commit-status), and that starts the workflow ([`status` event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#status)). Under **Actions** each deployment therefore shows one skipped run (deployment started) and one real run (deployment finished). Skipped runs cost nothing.

When it fails, the workflow opens an issue assigned to you, "The smoke test failed on the live site", or adds a comment to the one that is open. GitHub emails you about issues assigned to you, unless you turned email off for "Participating" in your [notification settings](https://github.com/settings/notifications). The red run itself sends no email: GitHub notifies whoever started a run ([notifications](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs)), and that is Vercel's bot. Close the issue when it is fixed.

**Uptime and freshness check: is the site up, with current readings?** A step of the "Monitors" job runs `scripts/ops-check.ts`. It fails when `/api/health` is not healthy, or when fewer than half of the tracked models have a scored answer for the day that is due: today from 14:00 UTC on, yesterday before that. The message names the models that are behind. The cut-off is that late because GitHub has started the daily run up to seven hours late. Monitors still run when the check fails. The run turns red, and GitHub emails the person who last changed the workflow's schedule.

```bash
(set -a && . ./.env.deploy && node scripts/ops-check.ts --site "$NEXT_PUBLIC_SITE_URL")
```

An earlier step of the same job starts the day's run when GitHub's schedule has not, at or after 03:41 UTC ([step 13](#13-optional-a-fallback-trigger-for-the-daily-run)).

It has two limits. It runs only when GitHub starts the job, which is scheduled hourly; GitHub started it about five times a day on 26 and 27 December 2026. And if GitHub stops running schedules altogether, nothing runs and nothing emails you. For a faster and independent signal, point an outside uptime checker at `/api/health`: it answers HTTP 503 when the database cannot be reached.

## Errors, analytics and page speed

**Errors.** Errors are kept in the site's own database, in the table `error_events`, because Vercel's free plan keeps runtime logs only briefly. Four things write to it:

- **the server** (`src/instrumentation.ts`): any request that fails with an error nobody handled;
- **handled failures that matter**: an email that could not be sent, and a model whose daily run stopped early because its first calls all failed (an expired key looks like this);
- **the two scheduled jobs** when they crash;
- **the browser**: the error page reports what the server could not have seen, through `POST /api/client-errors`.

A row is one distinct error with a count, its first and last time, and a short summary. For the first three the summary is the error's name and where it was thrown, never a query, a prompt, a reply or an address. A browser row is different: its summary is the browser's own error message, cut to 200 characters with email addresses removed, and anyone can post one. Treat browser rows as unverified hints. At most 200 are kept, and they cause at most one message every six hours, with fixed wording. Rows not seen for 90 days are deleted by the daily run.

To see recent errors, run `(set -a && . ./.env.deploy && pnpm ops:errors)`; add `--days 30` to look further back. Each line is one distinct error with how often it happened, and "Reference" is the number the error page showed for its latest occurrence. To get a message as soon as something new breaks, create an incoming webhook in Slack, Google Chat or Mattermost and save its address as `OPS_WEBHOOK_URL` in Vercel (then redeploy) and in the GitHub Actions secrets; you get one message per new error, repeated at most every six hours while it continues.

**Without a webhook, a GitHub issue.** While the `OPS_WEBHOOK_URL` secret is not set in GitHub Actions, the last step of the "Monitors" workflow opens an issue assigned to you, "New errors were recorded on the site", or adds a comment to the open one. It does so when, since the last Monitors run that succeeded began, an error in the site or in a job was seen for the first time, or again six hours or more after its last notice. GitHub emails you about issues assigned to you. The issue holds counts only, split into site and jobs: the repository may be made public later, and an error's summary can hold details that must not be published. Read the errors with `pnpm ops:errors`, and close the issue when you have. Browser reports never open one, because anyone can send them.

- It waits for GitHub to start Monitors (about five times a day on 26 and 27 December 2026).
- An error recorded while a Monitors run is going can be counted by that run and again by the next.
- Setting `OPS_WEBHOOK_URL` replaces the issues. Set it in both places: the GitHub secret stops the issues, and the Vercel variable is what sends the site's errors to the chat.

**Test the alarm after a deploy.** `GET /api/ops/self-test` fails on purpose when it is called with the cron secret, so you can see an error arrive:

```bash
(set -a && . ./.env.deploy && curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $CRON_SECRET" "$NEXT_PUBLIC_SITE_URL/api/ops/self-test")   # 500 is the right answer
(set -a && . ./.env.deploy && pnpm ops:errors)                                                                                                                # the SelfTestError row: new, or with a higher count and a fresh "last seen"
```

Server code logs through `src/server/log.ts`: one JSON line per event, with a level, an event name and plain fields. Vercel shows these under **Logs**; the jobs' lines are in each run's log on GitHub.

**Visitor analytics and page speed.** The site loads [Vercel Web Analytics](https://vercel.com/docs/analytics) and [Speed Insights](https://vercel.com/docs/speed-insights) on the production deployment only (`src/components/site/Telemetry.tsx`). Both are cookieless. The site reports public pages only: nothing is sent for the signed-in area or for the password-reset and email-confirmation pages, query strings are removed, and nothing is sent when the browser signals Global Privacy Control or Do Not Track. The privacy policy says the same; change both together.

- **Switch Web Analytics on once:** Vercel project → **Analytics** → **Enable**, then redeploy ([quickstart](https://vercel.com/docs/analytics/quickstart)). Until then its script answers 404 and nothing is counted.
- **Free-plan limits** ([Web Analytics](https://vercel.com/docs/analytics/limits-and-pricing), [Speed Insights](https://vercel.com/docs/speed-insights/limits-and-pricing)): Web Analytics 50,000 events a month across all your projects; Speed Insights 10,000 events over 30 days. At the limit collection pauses; there is no charge.

## Staging

A second copy of the site for trying a change before production gets it. Its main use is a database migration, because migrations run during the build and only go forward.

| Part | Where |
|---|---|
| Code | the `staging` branch on GitHub |
| Site | Vercel's preview deployment of that branch: `https://<project>-git-staging-<team>.vercel.app` (`vercel ls` shows the address) |
| Database | `noisefloor-staging` on Turso |
| Settings | Vercel → **Settings → Environment Variables**, scoped to **Preview** and the branch `staging`; a copy in `.env.staging` on your machine (ignored by git) |

**How it is kept apart from production**

- `scripts/vercel-ignore.sh` builds only production and the `staging` branch. Every other preview is skipped.
- The staging variables exist for that branch only: its own `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `ENCRYPTION_KEY`, `CRON_SECRET` and `NEXT_PUBLIC_SITE_URL`. The Preview environment holds no production variable, so a preview build cannot migrate the production database.
- Vercel puts preview deployments behind its own sign-in and serves them with `X-Robots-Tag: noindex`. In a browser only you can open it, signed in to Vercel. From a terminal: `vercel curl /models.md --deployment <address>`.
- No scheduled job runs against staging and it has no model keys. Its readings are the copy taken from production when it was last refreshed, with every account removed.

**Try a change**

```bash
bash scripts/check-secrets.sh           # CI does not run on the staging branch, so run its first check yourself
git push origin HEAD:staging            # add --force if staging has other commits
vercel ls | head -5                     # wait for the Preview deployment to be Ready
vercel curl /models.md --deployment <address>
```

The build runs `pnpm db:migrate` against the staging database first, so a migration that fails or misbehaves shows up here and not in production. Then push the same commit to `main`.

**Refresh staging's data from production.** This deletes the staging database and makes a new copy without accounts:

```bash
turso db destroy noisefloor-staging --yes
turso db create noisefloor-staging --from-db noisefloor
turso db shell noisefloor-staging "delete from monitor_samples; delete from monitor_events; delete from monitor_runs; delete from monitor_prompts; delete from monitors; delete from alert_deliveries; delete from alert_channels; delete from provider_keys; delete from email_tokens; delete from sessions; delete from rate_limits; delete from users;"
turso db tokens create noisefloor-staging     # then: vercel env update DATABASE_AUTH_TOKEN preview staging, and the same line in .env.staging
```

## Spend caps and billing alerts

One thing in this setup charges you: the Anthropic key behind the seven Claude models (see [What it costs](#what-it-costs)). Every other service is on a free plan with no payment method, and each one stops when its allowance runs out. What "stops" means differs, so it is worth knowing which limit bites first. Checked on 26 December 2026.

| Service | Plan | At the limit | Alerts |
|---|---|---|---|
| Vercel | Hobby | The project is paused, in most cases for 30 days, and a paused Hobby team does not resume by itself ([Hobby plan](https://vercel.com/docs/plans/hobby), [fair use](https://vercel.com/docs/limits/fair-use-guidelines)). Spend Management is for Pro and Enterprise only ([Spend Management](https://vercel.com/docs/spend-management)). | Nothing to set on Hobby. Usage is under **Usage** in the dashboard. |
| Turso | Free, overages off (`turso plan show` prints "Overages disabled") | Queries over a quota fail with a `BLOCKED` error ([usage and billing](https://docs.turso.tech/help/usage-and-billing)). | `turso plan show` lists use against every quota. |
| GitHub Actions | GitHub Free; the **Actions** budget is $0 and blocks paid usage | Jobs in private repositories stop starting once the month's included $12 of runner time and 500 MB of artifacts are used ([Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)). Standard runners are free in public repositories. | "Included usage alerts" is on: GitHub emails at 90% and 100% of the included amount (**Settings → Billing and licensing → Budgets and alerts**). |
| Cloudflare Workers AI | Free | 10,000 Neurons a day; further requests fail with an error until 00:00 UTC ([pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)). The daily run stores those as API errors, never as failed tests. | None. |
| Google Gemini API | Free tier | Requests over a rate limit get an error ([rate limits](https://aistudio.google.com/docs/rate-limits)). A project reaches a paid tier only when billing is set up on it ([billing](https://aistudio.google.com/docs/billing)). **Check once** in AI Studio that the key's project shows the free tier. | None. |
| OVHcloud, Z.ai, Kilo | Free endpoints | See "Running for free" in step 1. | None. |
| Anthropic API | Paid, with a monthly spend limit set on the key's workspace in the Console | Not tested here. Each request is capped at 1,024 output tokens, so the table in [What it costs](#what-it-costs) gives the most a day can cost. A request that fails is stored as an API error, never as a failed test. | The Console's usage and cost pages. |

**The limit that bites first is GitHub Actions, while the repository is private.** (This project's repository has been public since 28 December 2026, after the limit was reached that day, so it does not apply now. It would again if the repository were made private.) The $12 is shared by all your private repositories, and at $0.006 a minute for a Linux runner it buys about 2,000 minutes. A full daily run took 76 minutes on 26 December 2026. That alone is about 2,300 minutes over 30 days, before the Monitors job, CI, any second run of a day ([step 13](#13-optional-a-fallback-trigger-for-the-daily-run)) and any retry. So some time in the second half of each month the daily run, the monitors, the backups and the smoke test all stop until the 1st, and the site shows old readings. Two ways out, both free:

- **Make the repository public.** Standard runners then cost nothing. Read "What they hold" under [Backups and restoring](#backups-and-restoring) first: backups are encrypted because a public repository's artifacts can be downloaded by others.
- **Run the jobs on a machine of your own** as a [self-hosted runner](https://docs.github.com/en/actions/concepts/runners/self-hosted-runners). The job's secrets are then present on that machine while it runs.

**If you add a payment method anywhere,** set that service's own cap the same day: a GitHub budget that stops usage, Turso overages left off, Vercel Spend Management with the pause switch on (a budget alone does not stop usage there), and a budget alert on any model provider you pay.

## When the custom domain arrives

The site runs on a `vercel.app` address today. These steps move it to a domain you own and switch on what needs one. Do them in order; steps 10 to 12 above have the detail.

1. **Domain and HTTPS.** Add the domain in Vercel (step 11). Vercel issues the certificate itself. The site already sends `Strict-Transport-Security`.
2. **Tell the site its address.** Set `NEXT_PUBLIC_SITE_URL` to the new address in Vercel (production), in the GitHub variable and in `.env.deploy`, then redeploy. Canonical links, the sitemap, `robots.txt`, `llms.txt`, share images and structured data all follow that one value.
3. **Send the old address to the new one.** In Vercel → **Settings → Domains**, set the `vercel.app` address to redirect to the new domain, so links and anything a search engine has already seen keep working.
4. **Check:** `pnpm preflight --env-file .env.deploy --site https://your-domain.com`, then `node scripts/smoke.ts --site https://your-domain.com`.
5. **Email (step 10).** Add the domain in Resend and copy its DNS records: they are the SPF and DKIM records. Add a DMARC record as well (a `TXT` record at `_dmarc.your-domain.com`; start with `v=DMARC1; p=none; rua=mailto:<an inbox you read>` and tighten it once the reports look right). Then set `RESEND_API_KEY` and `EMAIL_FROM` in Vercel and GitHub.
6. **Test what email switches on,** with a real inbox: create an account and confirm the address from the email, then use "Forgot password" and sign in with the new password. Both flows are covered by tests (`src/server/auth/flows.test.ts`), but until this step they have never sent a real email.
7. **Search engines (step 12),** under the Google account that should own them. With a domain you can use a **Domain** property, verified by a DNS record. Replace `GOOGLE_SITE_VERIFICATION` if you use the HTML tag method again, and submit `sitemap.xml`.
8. **Who runs the site.** The about page, the privacy policy and the terms name whoever is set in `NEXT_PUBLIC_OPERATOR_NAME`. Since 29 December 2026 that is the maintainer's GitHub handle, and the pages offer the repository's public issue tracker (`NEXT_PUBLIC_ISSUES_URL`) as the way to get in touch. Once there is an address you read, set `NEXT_PUBLIC_CONTACT_EMAIL` in Vercel and redeploy: the pages then show the address in place of the issue tracker, which matters most for the privacy policy, because a request about someone's data should not have to be made in public.
9. **Outside checks.** Point any uptime monitor at `https://your-domain.com/api/health`.

## Known limits of this setup

- **GitHub scheduled runs can start late**, especially around the start of each hour ([GitHub: schedule event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)). The daily run is set to 03:41 UTC so that even a late start counts for the same UTC day.
- **The 60-day rule.** In a public repository, GitHub disables scheduled workflows after 60 days with no repository activity (same page). The site keeps showing old data and no alerts go out. To prevent it, push a commit now and then. The check in the Monitors job stops with it, so it cannot tell you. To notice it, run `pnpm preflight --site …` (it warns when the last completed run is older than yesterday) or point an outside uptime checker at `/api/health`, which returns `lastRunDay`. To undo it: **Actions** → the workflow → **Enable workflow**. A keep-alive workflow that commits automatically was not added because it would need write access to the repository.
- **One run a day.** Speed and errors depend on provider load at the hour the run starts, which is 03:41 UTC or later and not the same every day ([step 13](#13-optional-a-fallback-trigger-for-the-daily-run)); a problem that only appears at other hours is not seen. Quality is measured once a day, so a change shows up the day after it happens at the earliest.
- **Job length.** GitHub-hosted jobs stop after 6 hours ([Actions limits](https://docs.github.com/en/actions/reference/limits)); the daily job is capped at 300 minutes. If a provider is extremely slow and the job is cut off, the samples already stored are kept and the next run tops up.
- **Monitors run when GitHub starts the job, not on the minute.** The job is scheduled hourly; GitHub started it about five times a day on 26 and 27 December 2026. A monitor that falls due between two runs waits for the next one, and missed times are skipped, so an hourly monitor runs only as often as the job does.
- **Vercel Hobby** ([Hobby plan](https://vercel.com/docs/plans/hobby), [functions limits](https://vercel.com/docs/functions/limitations), [limits](https://vercel.com/docs/limits)): personal or non-commercial use only; per month 100 GB fast data transfer, 1,000,000 function invocations, 4 hours of active CPU, 360 GB-hours of provisioned memory; functions run at most 300 s; 100 deployments a day; runtime logs kept 1 hour. If you exceed an allowance, Vercel can pause your Hobby team, and a paused team does not resume on its own ([fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines)).
- **Turso Free** ([pricing](https://turso.tech/pricing)): 5 GB storage, 500 million rows read and 10 million rows written per month, 1 day of point-in-time restore. Estimate for this app: the daily run writes 144 samples per model per day (about 1,730 rows a day with 12 models), and the detector rewrites each model's whole metric history every day (about 13 metrics per model per day of history, deleted and re-inserted). That comes to roughly 9,400 rows written per month for every day of history, plus about 52,000 for the samples: around 3.5 million a month after one year, reaching the 10 million limit after a little under three years. Each extra tracked model adds a twelfth of that. Reads grow the same way and stay far below 500 million. These are estimates from the code, not measurements; Turso's dashboard shows the real numbers.
- **Resend Free** ([pricing](https://resend.com/pricing)): 100 emails a day. A spike of alerts or sign-ups above that is not delivered until the next day.
- **GitHub Actions on a private repository** is not free past $12 a month of runner time; see step 3.
- **Provider tokens can expire.** The Kilo token this deployment uses expires on 24 January 2027. After that date the Kilo model's requests are refused and its page shows API errors only, with no reading. Before then, sign in at Kilo, create a new token, and replace `KILO_API_KEY` in the GitHub Actions secrets and in `.env.deploy` ("Rotating other secrets" under [Day-two operations](#day-two-operations)).
- **Rate limits count by IP address.** Sign-up, sign-in and the other limited actions are counted per visitor address, read from the `x-real-ip` and `x-forwarded-for` headers (`src/server/rate-limit.ts`). Vercel's edge overwrites those headers, so this is safe there. On any other host, make sure the proxy in front overwrites them too; with no proxy at all, every visitor falls into one shared bucket (for example five sign-ups an hour for the whole site), and with a proxy that passes client-supplied headers through, a visitor can dodge the limit.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Vercel build log shows pnpm 9 or 10, or the install fails on `pnpm-workspace.yaml` settings | `ENABLE_EXPERIMENTAL_COREPACK` is missing | Add it with value `1` in Vercel, then redeploy. |
| Vercel build fails at `pnpm db:migrate` | Wrong `DATABASE_URL` or `DATABASE_AUTH_TOKEN` in Vercel | Compare with `.env.deploy`; `pnpm preflight --env-file .env.deploy` tells you whether those values work. |
| A push to a branch shows a **Canceled** deployment | Expected: only `main` builds | Nothing to do. |
| Every workflow run fails within seconds with no steps, and its annotation reads "The job was not started because recent account payments have failed or your spending limit needs to be increased" (first seen 28 December 2026) | The account's free Actions minutes for private repositories are used up for the month, and the budget for paid minutes is $0. They are shared with your other private repositories | Nothing runs on GitHub until the allowance returns on the 1st, or until you take one of the two ways out under [Spend caps and billing alerts](#spend-caps-and-billing-alerts). This project took the first on 28 December 2026: jobs started again within a minute of the repository becoming public. Until then, make the day's run from your machine at about 03:41 UTC: `(set -a && . ./.env.deploy && pnpm run:daily)`, then a backup: `(set -a && . ./.env.deploy && pnpm backup create --out ~/noisefloor-backups/noisefloor-$(date -u +%F).nfbak)`. Run the smoke test by hand after a deploy (the command is under [Smoke test and uptime check](#smoke-test-and-uptime-check)). Private monitors do not run meanwhile. |
| No scheduled run appears under **Actions** (no "Daily run" at 03:41 UTC, no "Monitors" runs) although both workflows are enabled | GitHub can take a long time to start honouring the schedules of a new repository, and it skips scheduled runs when it is busy | Start the run by hand: **Actions → Daily run → Run workflow** (or `gh workflow run "Daily run"`). A run started by hand for the whole list counts as that day's run, and a second run on the same day only sends what is missing. When GitHub starts "Monitors" but not the daily run, Monitors starts it, up to two runs a day (step 13). If neither starts, set up the fallback trigger in the same step, which starts them from the site. |
| Site works but never shows new data | Daily run not calling the site, or calling the wrong address | The daily run log says `Revalidation returned HTTP …` or `request failed`. Check the `NEXT_PUBLIC_SITE_URL` variable in GitHub and that `CRON_SECRET` matches Vercel. Pages also refresh on their own within hours. |
| `preflight --site` shows `/api/revalidate` HTTP 503 | `CRON_SECRET` not set in Vercel | Add it, redeploy. |
| Daily run fails with `No model could be run` | No provider key secret is set, or every key is wrong | Step 8; check each model's line in the log. |
| Daily run fails with `Not a tracked model` | Typo in the **model** input | Use the ids from `src/config/models.ts`, such as `anthropic/claude-haiku-5-5`. |
| Monitors fail with a decryption error | `ENCRYPTION_KEY` differs between Vercel and GitHub | Make them identical. Keys stored under a different value must be re-entered. |
| No "Smoke test" run after a deployment | It was a rollback or a promotion, or it was uploaded from a folder with `vercel deploy` instead of built from a commit on `main` | Start it by hand: **Actions → Smoke test → Run workflow**. |
| CI fails at `check-secrets.sh` | A tracked file holds something shaped like a real key | The log names the file and line. If the key is real, replace it at the provider first, then remove it. An invented key in a test must be shorter than a real one. A placeholder after a name such as `..._KEY=` must not look random: write it in lower case, like `paste-the-key`. |
| CI fails at `pnpm audit` | A shipped dependency has a published hole rated high or critical | `pnpm audit --prod` names the package and the fixed version. Update it, or merge Dependabot's pull request. |
| Scheduled runs stopped | 60-day rule, or the workflow was disabled | **Actions** → workflow → **Enable workflow**; push a commit. |
