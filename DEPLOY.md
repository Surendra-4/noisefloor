# Deploying Noisefloor

This is the runbook for putting Noisefloor online for the first time. Do the steps in order. Each one says what to type or click and what you should see. Plan on about an hour and a half, most of it waiting for accounts and the first run.

Plan limits and steps were checked against each provider's own documentation on 2026-12-20, with links. Providers change their plans, so open the link if a number matters to you.

## What you are setting up

| Part | Runs on | What it does |
|---|---|---|
| Website | Vercel (Hobby, free) | Serves the pages. Public pages are cached and re-read the database when the daily run asks them to. |
| Database | Turso (Free) | Stores every sample, metric, change event, user and monitor. |
| Daily run | GitHub Actions, `.github/workflows/daily-run.yml` | Once a day at 03:41 UTC: sends the test suite to every tracked model whose key is set, runs the change detector, tells the site to refresh. |
| Monitors | GitHub Actions, `.github/workflows/monitors.yml` | Every hour at minute 23: runs users' private monitors and sends alerts. |
| CI | GitHub Actions, `.github/workflows/ci.yml` | On every push and pull request: lint, typecheck, tests, migrate an empty database, production build. |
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

Then: [What it costs](#what-it-costs), [Day-two operations](#day-two-operations), [Known limits of this setup](#known-limits-of-this-setup), [Troubleshooting](#troubleshooting).

---

## 1. Accounts and tools

**Accounts**

| Account | Needed? | Notes |
|---|---|---|
| [GitHub](https://github.com/signup) | Yes | A personal account. Vercel's Hobby plan cannot connect to repositories owned by a GitHub organization ([Vercel limits](https://vercel.com/docs/limits)), so create the repository under your own user. |
| [Vercel](https://vercel.com/signup) | Yes | Sign up with "Continue with GitHub". Hobby is for personal or non-commercial use only ([Vercel Terms, section 4](https://vercel.com/legal/terms)); move to Pro before you charge for anything. |
| [Turso](https://app.turso.tech) | Yes | Free plan. |
| Model provider consoles | Three free accounts | Google AI Studio, Cloudflare and Z.ai cover the tracked models at no charge (see "Running for free" below). The other consoles matter only if you track a model that needs a paid key: set up billing there, since the daily run sends 144 requests a day to each model. Key pages: [OpenAI](https://platform.openai.com/api-keys), [Anthropic](https://platform.claude.com/keys/api-keys), [Google AI Studio](https://aistudio.google.com/apikey), [xAI](https://console.x.ai/team/default/api-keys), [Mistral](https://console.mistral.ai), [DeepSeek](https://platform.deepseek.com), [Groq](https://console.groq.com/keys), [Together AI](https://api.together.ai/settings/projects/~current/api-keys). Models whose key you do not add are skipped. Read "Open models on Groq and Together AI" below before adding those two. |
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

Checked on 2026-12-24 with real requests: the thirteen tracked models cost nothing to run every day. The daily run asks each of the 144 items once (144 requests per model), because that is what these free limits can carry.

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

- GitHub Actions is free on public repositories with standard runners ([GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)). A private repository on GitHub Free gets $12 of runner time a month; the hourly monitors job alone runs about 720 times a month, and GitHub rounds every job up to a whole minute ([runner pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing)), so a private repository will likely go over and start billing.
- The code contains no secrets; all of them live in GitHub, Vercel and Turso settings.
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
```

Run each once and save the output in your password manager.

- `ENCRYPTION_KEY` encrypts the API keys users store for their monitors. Vercel and the Monitors workflow must have the **same** value. If you lose it or change it, every stored key becomes unreadable and users must enter their keys again.
- `CRON_SECRET` lets the daily run tell the site to refresh. Vercel and the Daily workflow must have the same value.

## 6. Write your production settings file and migrate

Create a file called `.env.deploy` in the project folder. It is ignored by git (every `.env*` file except `.env.example` is), and it lets you run the checks against production from your machine. Fill in your values:

```bash
# .env.deploy — production values. Never commit this file.
DATABASE_URL=libsql://noisefloor-your-org.turso.io
DATABASE_AUTH_TOKEN=paste-the-token
ENCRYPTION_KEY=paste-the-base64-value
CRON_SECRET=paste-the-hex-value
NEXT_PUBLIC_SITE_URL=https://noisefloor.vercel.app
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
| `NEXT_PUBLIC_SITE_URL` | `https://noisefloor.vercel.app` (your project name) | Yes |
| `DATABASE_URL` | from step 4 | Yes |
| `DATABASE_AUTH_TOKEN` | from step 4 | Yes |
| `ENCRYPTION_KEY` | from step 5 | Yes |
| `CRON_SECRET` | from step 5 | Yes |
| `NEXT_PUBLIC_CONTACT_EMAIL` | an address you read | Optional: shown in the footer, reply-to on emails |
| `NEXT_PUBLIC_REPO_URL` | `https://github.com/YOUR-USER/noisefloor` | Optional: shown on the methodology page |
| `RESEND_API_KEY`, `EMAIL_FROM` | see step 10 | Optional: add later |

Do **not** add the model provider keys to Vercel (the site never calls the models), and never add `ALLOW_MOCK_PROVIDER`.

5. Click **Deploy**.

**What you should see:** a build log that includes `Migrations applied.` and then the Next.js build, ending with the deployment marked **Ready** after a few minutes. Click the screenshot or **Visit**. The home page loads with an empty board: no models have data until the first daily run.

**Confirm the address.** In the project, open **Settings → Domains**. If the production domain is not exactly what you put in `NEXT_PUBLIC_SITE_URL`, change the variable (**Settings → Environment Variables**, edit, save), then redeploy: **Deployments** → the latest one → **⋯** → **Redeploy**. Changes to variables only reach new deployments ([Vercel environment variables](https://vercel.com/docs/environment-variables)). Update `.env.deploy` too.

**Check the deployed site** (replace the address):

```bash
pnpm preflight --env-file .env.deploy --site https://noisefloor.vercel.app
```

Expect `PASS  GET /api/health`, `WARN  Last completed daily run — none yet`, and `PASS` for both `/api/revalidate` lines (the wrong secret is rejected with HTTP 401, the right one accepted).

**About this Vercel setup**

- Only production deployments build. `vercel.json`'s `ignoreCommand` runs `scripts/vercel-ignore.sh`, which cancels builds for preview branches, because a preview build would otherwise run migrations against the production database. Canceled builds still count toward Hobby's 100 deployments per day ([Ignored Build Step](https://vercel.com/docs/project-configuration/project-settings#ignored-build-step)).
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
| `ANTHROPIC_API_KEY` | your key | Daily: `anthropic/claude-fable-5-2`, `anthropic/claude-haiku-5-5` |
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
| `NEXT_PUBLIC_SITE_URL` | the confirmed address from step 7, e.g. `https://noisefloor.vercel.app` | Daily (to refresh the site), Monitors (links in alerts) |
| `NEXT_PUBLIC_CONTACT_EMAIL` | same as in Vercel, if you set it | Monitors (optional) |
| `RUN_REPS_PER_ITEM` | leave unset (default 1) | Daily (optional, see [What it costs](#what-it-costs)) |

## 9. Run the daily workflow by hand

Read [What it costs](#what-it-costs) first. Start with one cheap model to prove the pipeline end to end.

**Smoke test (one model, one repeat: 144 requests):**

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
pnpm preflight --env-file .env.deploy --site https://noisefloor.vercel.app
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

GitHub does not promise that a scheduled workflow starts on time, or at all: it delays and drops scheduled runs when it is busy, and on this project's first day it started none. The site can start the run itself as a fallback.

How it works: `vercel.json` declares one cron job. Once a day, some time between 04:00 and 04:59 UTC, Vercel calls `/api/cron/daily-run` on the production site with the `CRON_SECRET`. That endpoint asks GitHub whether a "Daily run" has started that UTC day and is still going or has succeeded. If not, it starts one. It does the same for "Monitors" (no run in the last 50 minutes). When GitHub's own schedule works, the fallback finds the 03:41 UTC run and does nothing.

Set it up:

1. On GitHub: your profile picture → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Name it, pick the longest expiry offered, choose **Only select repositories** and select this repository, and under **Repository permissions** set **Actions** to **Read and write**. Generate it and copy the token.
2. In Vercel, add the production variable `GITHUB_DISPATCH_TOKEN` with that token, marked sensitive, and **Redeploy**. From a terminal with the token on the clipboard: `pbpaste | vercel env add GITHUB_DISPATCH_TOKEN production --sensitive`.
3. Check it: `curl -s -H "Authorization: Bearer <CRON_SECRET>" https://<your-site>/api/cron/daily-run`. The answer names what it did for each workflow: `dispatched`, `skipped` (with the run it found) or `failed` (with GitHub's status code; 401 or 403 means the token is wrong or lacks the permission).

Limits to know: on Vercel's free plan a cron job runs once a day, so this covers the daily run fully but starts "Monitors" only once a day, not hourly. Vercel does not retry a failed call. When the token expires the fallback answers 502 until you replace it; GitHub emails you before a token expires.

---

## What it costs

**Hosting: $0** at launch on the free plans above. GitHub Actions minutes are free if the repository is public.

**Model API calls: $0 for the thirteen tracked models** (see "Running for free" in step 1). The site's cost charts still show what the answers would cost at list price.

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
| GPT-6.3 Astra | $8.00 / $40.00 | $0.069 | $1.80 | $5.97 |
| GPT-6 Luna | $0.10 / $0.50 | $0.001 | $0.02 | $0.07 |
| Claude Fable 5.2 | $8.00 / $40.00 | $0.069 | $1.80 | $5.97 |
| Claude Haiku 5.5 | $0.10 / $0.50 | $0.001 | $0.02 | $0.07 |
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
| **The 19 priced models that are not tracked** | | | **≈ $6.20 / day (≈ $186 / 30 days)** | **≈ $21 / day (≈ $616 / 30 days)** |

Worked example, GPT-6.3 Astra at 300 output tokens: 8,640 × $8 / 1,000,000 = $0.069 input; 43,200 × $40 / 1,000,000 = $1.73 output; $1.80 a day.

These are list prices. The four larger Google models are free on Google's free tier too, but capped at 20 requests a day. Two flagship models (GPT-6.3 Astra and Claude Fable 5.2) are about 58% of the total. To start cheaply, add keys only for the small models first (Luna, Haiku, Mistral Large, Grok): about $0.42 a day at 300 output tokens, $1.36 at the ceiling. The five open models on Groq and Together add about $0.18 a day ($0.60 at the ceiling). Set a monthly spend limit in each provider's console as a safety net.

**`RUN_REPS_PER_ITEM` trades cost against sensitivity.** The default is 1, the most the free limits of the tracked models carry (at 3, Qwen on OVHcloud alone would take almost four hours a day). Requests, cost and run time scale in direct proportion: 3 repeats are three times 1. More repeats shrink the day-to-day noise in each model's daily score, so the detector can flag smaller changes. Roughly, the noise from sampling falls with the square root of the number of samples, so halving the smallest detectable change takes about four times the repeats; differences between days that are not sampling noise do not shrink at all. The methodology page shows the detection power at the current setting. To change it, edit the default in `src/config/monitoring.ts`, run `pnpm audit:detector` (about 12 minutes; it simulates the suite at that number and rewrites the report the methodology page prints), and push both.

## Day-two operations

**Adding a tracked model.** Add an entry to `TRACKED_MODELS` in `src/config/models.ts`: id, provider, the provider's exact API model id, and `pricing` with the price **and the URL of the provider page it came from** plus the date checked. The site shows cost charts and the price source; a price without a source would break the project's rule that no number appears without one (if you cannot find a list price, use `pricing: null`). If the provider is new to the daily workflow, add its key as a secret and add one line to the `env:` block of the "Run suite and detector" step in `.github/workflows/daily-run.yml` (the key names are in `src/core/providers/registry.ts`). Push. Check it with `pnpm preflight --env-file .env.deploy --live`. The new model starts calibrating on its first day.

**Removing a tracked model.** Delete its entry and push. The next daily run marks it inactive; its history stays in the database.

**Changing the test suite or graders.** Anything that changes what a model is asked or how it is graded changes the suite version (a hash in `src/core/suite`). Results are only compared within one version, so every model starts a new series and calibrates again (7–10 days without flags). Batch such changes.

**Rotating `ENCRYPTION_KEY`: not supported.** There is no re-encryption tool. Changing the key makes every stored provider key unreadable; users would have to delete and re-add their keys. Only do it if the key leaked, and tell your users.

**Rotating other secrets.** `CRON_SECRET`, the Turso token and provider keys can be replaced at any time: update the value in Vercel (then redeploy) and/or GitHub. For Turso, create a new token with `turso db tokens create noisefloor`; to invalidate old ones, see `turso db tokens --help`.

**Backing up the database.** The Free plan keeps 1 day of point-in-time restore. For your own copies:

```bash
turso db shell noisefloor .dump > noisefloor-$(date +%F).sql
```

Restore into a new database with `turso db shell <new-db> < noisefloor-2026-12-20.sql` ([`db shell`](https://docs.turso.tech/cli/db/shell)). Keep dumps out of the repository; they contain users' emails and encrypted keys.

**Reading logs.**
- Daily run and monitors: **Actions** → the workflow → a run. The **Summary** shows the per-model table; click the job, then a step, for the full log.
- The website: Vercel project → **Logs**. Hobby keeps runtime logs for 1 hour ([Vercel limits](https://vercel.com/docs/limits)), so look soon after a problem.

**When a provider key fails.** The summary line for those models says `stopped early: first … calls failed (auth)` or shows many errors. Create a new key in the provider console, replace the GitHub secret, then re-run with **model** set to the affected ids. A re-run on the same day only sends the requests that do not yet have a valid answer, so it does not double-charge.

**When a provider changes or retires a model id.** `preflight --live` shows `not_found`. Update `apiModel` in `src/config/models.ts`. If it is a genuinely different model, give it a new `id` rather than continuing the old series.

## Known limits of this setup

- **GitHub scheduled runs can start late**, especially around the start of each hour ([GitHub: schedule event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)). The daily run is set to 03:41 UTC so that even a late start counts for the same UTC day.
- **The 60-day rule.** In a public repository, GitHub disables scheduled workflows after 60 days with no repository activity (same page). The site keeps showing old data and no alerts go out. To prevent it, push a commit now and then. To notice it, run `pnpm preflight --site …` (it warns when the last completed run is older than yesterday) or point an uptime checker at `/api/health`, which returns `lastRunDay`. To undo it: **Actions** → the workflow → **Enable workflow**. A keep-alive workflow that commits automatically was not added because it would need write access to the repository.
- **One run a day, at one time.** Speed and errors depend on provider load at 03:41 UTC; a problem that only appears at other hours is not seen. Quality is measured once a day, so a change shows up the day after it happens at the earliest.
- **Job length.** GitHub-hosted jobs stop after 6 hours ([Actions limits](https://docs.github.com/en/actions/reference/limits)); the daily job is capped at 300 minutes. If a provider is extremely slow and the job is cut off, the samples already stored are kept and the next run tops up.
- **Monitors run hourly, not on the minute.** A monitor that falls due between two runs waits for the next one, so an hourly monitor runs once in each hour, up to about an hour after its due time.
- **Vercel Hobby** ([Hobby plan](https://vercel.com/docs/plans/hobby), [functions limits](https://vercel.com/docs/functions/limitations), [limits](https://vercel.com/docs/limits)): personal or non-commercial use only; per month 100 GB fast data transfer, 1,000,000 function invocations, 4 hours of active CPU, 360 GB-hours of provisioned memory; functions run at most 300 s; 100 deployments a day; runtime logs kept 1 hour. If you exceed an allowance, Vercel can pause your Hobby team, and a paused team does not resume on its own ([fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines)).
- **Turso Free** ([pricing](https://turso.tech/pricing)): 5 GB storage, 500 million rows read and 10 million rows written per month, 1 day of point-in-time restore. Estimate for this app: the daily run writes 144 samples per model per day (about 1,730 rows a day with 12 models), and the detector rewrites each model's whole metric history every day (about 13 metrics per model per day of history, deleted and re-inserted). That comes to roughly 9,400 rows written per month for every day of history, plus about 52,000 for the samples: around 3.5 million a month after one year, reaching the 10 million limit after a little under three years. Each extra tracked model adds a twelfth of that. Reads grow the same way and stay far below 500 million. These are estimates from the code, not measurements; Turso's dashboard shows the real numbers.
- **Resend Free** ([pricing](https://resend.com/pricing)): 100 emails a day. A spike of alerts or sign-ups above that is not delivered until the next day.
- **GitHub Actions on a private repository** is not free past $12 a month of runner time; see step 3.
- **Rate limits count by IP address.** Sign-up, sign-in and the other limited actions are counted per visitor address, read from the `x-real-ip` and `x-forwarded-for` headers (`src/server/rate-limit.ts`). Vercel's edge overwrites those headers, so this is safe there. On any other host, make sure the proxy in front overwrites them too; with no proxy at all, every visitor falls into one shared bucket (for example five sign-ups an hour for the whole site), and with a proxy that passes client-supplied headers through, a visitor can dodge the limit.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Vercel build log shows pnpm 9 or 10, or the install fails on `pnpm-workspace.yaml` settings | `ENABLE_EXPERIMENTAL_COREPACK` is missing | Add it with value `1` in Vercel, then redeploy. |
| Vercel build fails at `pnpm db:migrate` | Wrong `DATABASE_URL` or `DATABASE_AUTH_TOKEN` in Vercel | Compare with `.env.deploy`; `pnpm preflight --env-file .env.deploy` tells you whether those values work. |
| A push to a branch shows a **Canceled** deployment | Expected: only `main` builds | Nothing to do. |
| No scheduled run appears under **Actions** (no "Daily run" at 03:41 UTC, no hourly "Monitors") although both workflows are enabled | GitHub can take a long time to start honouring the schedules of a new repository, and it skips scheduled runs when it is busy | Start the run by hand: **Actions → Daily run → Run workflow** (or `gh workflow run "Daily run"`). A run started by hand for the whole list counts as that day's run, and a second run on the same day only sends what is missing. If schedules still do not start, set up the fallback trigger in step 13, which starts the daily run from the site when GitHub has not. |
| Site works but never shows new data | Daily run not calling the site, or calling the wrong address | The daily run log says `Revalidation returned HTTP …` or `request failed`. Check the `NEXT_PUBLIC_SITE_URL` variable in GitHub and that `CRON_SECRET` matches Vercel. Pages also refresh on their own within hours. |
| `preflight --site` shows `/api/revalidate` HTTP 503 | `CRON_SECRET` not set in Vercel | Add it, redeploy. |
| Daily run fails with `No model could be run` | No provider key secret is set, or every key is wrong | Step 8; check each model's line in the log. |
| Daily run fails with `Not a tracked model` | Typo in the **model** input | Use the ids from `src/config/models.ts`, such as `anthropic/claude-haiku-5-5`. |
| Monitors fail with a decryption error | `ENCRYPTION_KEY` differs between Vercel and GitHub | Make them identical. Keys stored under a different value must be re-entered. |
| Scheduled runs stopped | 60-day rule, or the workflow was disabled | **Actions** → workflow → **Enable workflow**; push a commit. |
