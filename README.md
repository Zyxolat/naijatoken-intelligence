# NaijaToken Intelligence
[![Watch the Demo](https://img.youtube.com/vi/mCRE-VwQ8N4/0.jpg)](https://youtu.be/mCRE-VwQ8N4)

**Demo video:** https://youtu.be/mCRE-VwQ8N4

A Next.js dashboard for discovering Solana pools and analyzing stored pool observations with Supabase and CoinGecko/GeckoTerminal data. It addresses a practical research gap: emerging pools often have little dependable history, and missing observations are easily mistaken for failure or safety. NaijaToken Intelligence keeps provider discovery, stored evidence, and unknown outcomes distinct.

**Production demo:** https://naijatoken-intelligence.vercel.app/

**3-minute judge demonstration:** [DEMO.md](DEMO.md)

## Implemented product status

- Implemented: Solana pool discovery, tracked-pair/address search, pool detail, stored observation charts, existing market-risk intelligence, Research Assistant reports, browser-local Watchlist, audited collection/survival analytics, and the Intelligence Engine.
- Implemented: live CoinGecko / GeckoTerminal discovery is separated from timestamped Supabase observations.
- Not implemented: wallet analytics, holder/insider tracking, smart-contract audits, predictive AI, guaranteed safety predictions, continuous real-time monitoring, or account-synced Watchlists.

## Production screenshots

These screenshots were captured from the working production application and show real provider and stored-observation data at capture time.

### Dashboard

![NaijaToken Intelligence production dashboard](docs/screenshots/dashboard.png)

### Pool discovery and search

![Tracked pool discovery and search](docs/screenshots/pool-discovery.png)

### Individual pool detail and historical charts

![Pool detail, provider attribution, and historical charts](docs/screenshots/pool-detail.png)

### Explainable risk evidence

![Historical risk evidence in the production dashboard](docs/screenshots/risk-evidence.png)

## Features

- Live newly discovered Solana pools
- Pool and snapshot analytics
- Liquidity history and survival cohorts
- Explainable pool risk assessments
- Audited collection runs for observed, omitted, and unknown outcomes
- Evidence-based Research Assistant for tracked Solana pools

## Intelligence Engine

The `/intelligence` workspace combines stored `solana_pools`, `pool_snapshots`, and collection-audit records into a searchable feed of reproducible sampled changes. It reuses `assessPoolRisk`; signal severity is a separate movement threshold and never changes the existing market-risk category. The tracked dataset is not the whole Solana market, and these observations are not financial advice, predictions, or a smart-contract security assessment.

### Supported signals and severity

Signals are generated only from valid stored values and distinct timestamps: liquidity increase/decrease, 24-hour volume increase/decrease, sampled price movement, 24-hour transaction activity increase/decrease, liquidity/volume divergence, an existing risk-category transition, stale observations, insufficient evidence, and recently tracked pool identities. “Recently tracked” uses `first_seen_at`; it does not claim an on-chain creation date. Risk-category transitions compare the existing risk engine applied to the latest observation prefix with its current assessment; the schema does not persist past risk assessments.

For movement signals, severity uses absolute percentage change between the latest two comparable observations for that pool and metric. Low starts at liquidity/volume 20%, price 8%, and transactions 20%. Moderate starts at liquidity 35%, volume 40%, price 15%, and transactions 40%. High starts at liquidity 60%, volume 65%, price 35%, and transactions 80%. The moderate/high liquidity, volume, and price boundaries reuse thresholds already documented by the risk methodology; low is half the moderate boundary, and transaction high is twice its existing 40% decline threshold. Transaction thresholds apply symmetrically to increases and decreases. Values below the low boundary do not create a movement signal. A previous value of zero or a missing baseline makes percentage change unavailable, not infinite. Liquidity/volume divergence is moderate only when both comparable changes cross their moderate boundaries in opposite directions. Newly tracked, stale, insufficient-evidence, and risk-category-transition signals are informational except that a risk transition is labeled moderate; their severity is not a risk score.

### Historical comparison and confidence

Each movement compares the two latest valid, distinct timestamped values for the same pool and metric. Missing values are skipped, not treated as zero; the previous/current timestamps make any gap visible. The engine does not calculate an anomaly baseline from unrelated pools, and it does not label ordinary changes below the published thresholds. Snapshot frequency is typically daily, so results describe sampled changes rather than intraday activity.

Data confidence is distinct from market risk: strong requires at least five distinct observations, freshness within seven days, and two valid values in at least three market fields; moderate requires at least three fresh observations and two comparable fields; limited means at least two fresh observations without those stronger conditions; insufficient means fewer than two observations; stale means the newest observation is older than seven days. A newer `not_returned` or `unknown` collection outcome downgrades otherwise strong/moderate evidence to limited and is explicitly not interpreted as pool inactivity. These are transparent evidence tiers, not statistical certainty.

The risk panel uses the existing risk engine's category, score, dimensions, and reasons. Missing or stale evidence can leave risk insufficient. This market/liquidity assessment is not a smart-contract audit, token-safety verdict, or guarantee. Survival sections reuse the collection-audit definition: a pool is eligible at the exact 7-, 30-, or 90-day boundary from its first successful observation, and only a successful observation on or after that boundary confirms re-observation. `not_returned`, `unknown`, and unresolved outcomes are shown separately; they do not mean dead or inactive.

### APIs and limits

- `GET /api/intelligence/overview` returns summary, tracked-population insights, risk distribution, survival cohorts, methodology, collection status, and coverage metadata.
- `GET /api/intelligence/signals` accepts `q`, `category`, `severity`, `risk`, `dex`, `freshness`, `sort`, `page`, and `pageSize`. Search is case-insensitive across stored pool name/pair labels, address, and DEX. A normalized token-symbol column does not exist.
- `GET /api/intelligence/signals/{signalId}` recalculates and returns the current signal evidence, existing risk dimensions, and investigation links. Signal IDs can expire when underlying observations change.

Handlers use server-only Supabase access and `Cache-Control: no-store`; the bounded dataset is reused for up to 60 seconds within a warm server process, and responses include its generation time. No migration or paid service was added. Dataset reads are capped at 5,000 pool identities, 50,000 snapshots, and 50,000 audit rows per request. Responses disclose when a cap is reached; summaries and filters then apply only to the loaded scope. Liquidity and volume aggregate each pool's latest valid value, whose timestamps may differ. DEX distribution and concentration describe only tracked records. There are no durable alerts or subscriptions, intraday collection, normalized token symbols, holder/wallet-flow data, or contract-security analysis.

Run the unit suite with `npm test`; run `npm run lint`, `npx tsc --noEmit`, and `npm run build` for static and production checks.

## Requirements

- Node.js 20+
- A Supabase project
- A CoinGecko Pro API key

## Environment variables

Create `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
SUPABASE_SECRET_KEY=your-server-secret-key
COINGECKO_API_KEY=your-coingecko-key
COINGECKO_API_BASE_URL=https://pro-api.coingecko.com/api/v3
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
CRON_SECRET=generate-a-long-random-secret
```

`SUPABASE_SECRET_KEY` is server-only and must not be exposed as a `NEXT_PUBLIC_*` variable.
`SOLANA_RPC_URL` is an optional server-only override; the default is the public Solana mainnet endpoint. RPC access is best-effort and rate-limited. The integration only performs read-only account lookups.

## Local setup

1. Install dependencies:

```bash
npm install
```

2. Create a local environment file from the checked-in template:

```bash
cp .env.example .env.local
```

Replace every placeholder in `.env.local` with values from your own services. `.env.local` is ignored by Git. At minimum, configure the two public Supabase values, the server-only `SUPABASE_SECRET_KEY`, and `COINGECKO_API_KEY`. `COINGECKO_API_BASE_URL` may use the checked-in placeholder, `SOLANA_RPC_URL` is optional, and `CRON_SECRET` is required for the protected collector route.

3. Create and configure a Supabase project, then apply the SQL migrations. The repository migrations are `supabase/migrations/202612020001_collection_audit.sql` and `supabase/migrations/202612020002_core_pool_tables.sql`. Either run them in the Supabase SQL editor in filename order or use the Supabase CLI:

```bash
supabase db push
```

4. Configure your CoinGecko / GeckoTerminal API access through `COINGECKO_API_KEY`. The application calls only the supported `/onchain/` paths configured in `src/lib/coingecko/client.ts`.

5. Start the development server:

```bash
npm run dev
```

Open `http://localhost:3000`. If Supabase or provider configuration is missing, read-only setup/data errors will be shown in the relevant API and UI states rather than as fabricated observations.

Before submitting or deploying, run:

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
```

## Collection cron

The collector is exposed at `POST /api/cron/collect-pools` and requires authorization:

```bash
curl -X POST http://localhost:3000/api/cron/collect-pools \
  -H "Authorization: Bearer $CRON_SECRET"
```

`vercel.json` schedules this route daily with the expression `0 0 * * *`. Vercel Hobby supports at most one cron invocation per day; on Hobby it may run any time from 00:00 through 00:59 UTC, rather than at an exact minute. It does not support the every-15-minute schedule previously suggested here. The scheduled route requires `CRON_SECRET` in the Vercel Production environment, and Vercel Cron sends it as a bearer token. Scheduled runs apply only to production deployments. Check Vercel's Cron Job logs and the dashboard's collection status or `pool_collection_runs` table to confirm execution; Vercel does not automatically retry a failed invocation. This repository cannot verify project settings, whether cron jobs are disabled, or provider availability.

Each run saves its start and completion times. A snapshot's `observed_at` is set when the provider response arrives, rather than at run start. The collector upserts on `(pool_id, observed_at)` and ignores a duplicate timestamp, so the same observation timestamp is not inserted twice. Per-pool outcomes remain `observed`, `not_returned`, or `unknown`; omitted provider records are not treated as dead pools. Failed requests are logged and recorded as unknown or failed in the audit tables. On Hobby, daily is the most frequent supported schedule; a tighter cadence requires an external scheduler or a plan that supports it, and should not be assumed available.

## Commands

```bash
npm run dev
npm run lint
npm test
npm run build
npm start
```

## Data model

The migrations create:

- `solana_pools` — discovered pool metadata
- `pool_snapshots` — successful market observations
- `pool_collection_runs` — collection run audit records
- `pool_collection_run_pools` — per-pool observed, omitted, or unknown outcomes

Missing provider responses are recorded without inferring that a pool is inactive or failed.

## Risk methodology

Pool risk is calculated only from successful stored observations. Each assessment is identified by its unique pool address; pool names are display labels only. The response includes the overall score/category, per-dimension scores, observed evidence, missing evidence, observation count, latest snapshot timestamp, and freshness.

### Transaction JSONB

The collector stores GeckoTerminal's `attributes.transactions` object unchanged in `pool_snapshots.transactions_24h`. The observed shape contains time windows such as `m5`, `m15`, `m30`, `h1`, `h6`, and `h24`; each window can contain `buys`, `sells`, `buyers`, `sellers`, and `unique_traders`. The risk engine reads only non-negative integer `h24.buys` and `h24.sells`, sums them as the observed rolling 24-hour trade count, and compares the latest two valid samples. Sample timestamps come from the enclosing snapshot's `observed_at`; the transaction object itself has no timestamp. Buyer, seller, and unique-trader counts are evidence fields from the provider but are not used in the score. Missing/malformed fields or fewer than two timestamped samples make this dimension insufficient; a zero baseline is not assigned a percentage decline.

### Weights and evidence

Dimension scores range from 0 (no triggered heuristic) to 100 (strongest configured signal), with higher meaning more market/liquidity risk. The weighted mean uses liquidity 30%, 24-hour volume 25%, price volatility 25%, transaction activity 10%, and observation confidence 10%. Weights are renormalized over available dimensions with valid evidence; a missing market dimension is excluded, never scored as zero. Observation confidence is insufficient for an overall assessment until the pool meets the minimum evidence requirements.

A pool assessment requires at least two successful observations at distinct valid timestamps, at least two valid core values across liquidity, 24-hour volume, or positive price observations, and a latest observation no older than seven days. Thus two liquidity values, two volume values, or two positive prices can satisfy the core-evidence rule, while missing evidence does not produce a high-risk result. The observation count and per-pool latest timestamp refer to stored snapshots, not the live discovery feed.

Configured heuristics: current liquidity below $10,000 scores 30, or below $2,500 scores 55 instead; liquidity declines of at least 35% add 25 and at least 60% add 45. Volume declines of at least 40% add 35 and at least 65% add 55; volume/liquidity below 5% adds 25. The largest observed absolute price change scores 60 at 15% and 100 at 35%. A decline of at least 40% in h24 buys+sells scores transaction activity 75. Dimension scores are capped at 100. Overall scores 0–34 are low, 35–64 moderate, and 65–100 high. These thresholds are heuristics, not calibrated probabilities or predicted outcomes.

The dashboard reports the latest successful collection completion, latest snapshot timestamp and age, latest run status and observed/not-returned/unknown counts, plus stale and insufficient pool counts. A live discovery fetch timestamp is shown separately. Failed and partial runs remain visible in the audit status; `not_returned` is not proof of pool death. This is market-risk intelligence only, not a smart-contract security verdict, proof of fraud, or investment recommendation.

## What Was Built During the Hackathon (Starting December 1, 2026)

The repository already contained the base Next.js dashboard, CoinGecko / GeckoTerminal discovery, Supabase observation storage, collection audit data model, and an initial market-risk/survival foundation by December 1. Verified commits from December 1 onward expanded that foundation into distinct, judge-facing work rather than changing live provider or database infrastructure:

### Intelligence Engine — December 5, 2026

Commit `d7798c6` added the `/intelligence` workspace and deterministic market-signals feature. It combines stored `solana_pools`, `pool_snapshots`, and collection-audit records to present:

- A market overview, tracked-population context, existing risk distribution, DEX distribution, and 7/30/90-day cohort status.
- Deterministic liquidity, 24-hour volume, price, and 24-hour transaction movement signals.
- Liquidity/volume divergence, risk-category changes, newly tracked pools, stale observations, insufficient evidence, and informational or severity-ranked findings.
- Absolute and percentage changes from the latest two valid, timestamped observations, with missing values skipped rather than treated as zero.
- Low, moderate, and high severity classifications for movement thresholds, plus informational classifications for selected evidence-state and tracking signals.
- Confidence tiers derived from observation count, freshness, field coverage, and collection outcomes.
- Search and filtering by pool name/pair label, address, DEX, signal category, severity, risk, freshness, and sort order.
- Evidence dialogs showing prior/current values and timestamps, change calculations, observation confidence, existing risk dimensions, methodology, unresolved coverage, and links to pool detail, research, and watchlist workflows.

This is distinct from the underlying market-data infrastructure because it turns existing observations into a reproducible current-change feed with published thresholds and an evidence-first review workflow.

### Research Assistant — December 5, 2026

Commit `65d748d` added the `/research` workspace. It searches tracked records by pair/provider name or pool address, then produces a deterministic report from stored observations and the existing risk engine. Reports include:

- Latest liquidity, volume, price, and h24 transaction evidence.
- Observation timestamps, missing fields, freshness, snapshot limits, and historical changes.
- Existing pool-risk categories, dimension scores, reasons, and weights.
- 7/30/90-day survival status and explicit unresolved questions.
- Positive and warning signals only where evidence supports them.
- A copyable evidence summary and links to pool detail and browser-local watchlist workflows.

The Assistant does not generate paid-AI conclusions. It keeps unresolved findings explicit instead of inventing conclusions.

### Watchlist — December 5, 2026

Commit `6a5c74a` added a persistent browser-local watchlist, with empty/loading state improvements in `966b173`. It supports adding and removing pools, browser persistence, stored-observation refresh, filtering, sorting, and error/retry handling. Cards show liquidity, volume, and price changes when comparable evidence exists, plus observations, freshness, risk category, and links to pool detail or research.

Watchlist entries are stored only in the current browser. They are not synchronized across devices or accounts and are not continuous real-time monitoring.

### Other verified work from December 1 onward

- December 2–3: pool detail and discovery work, risk consistency/freshness improvements, survival cohorts, removal of demo data, and navigation/search fixes.
- December 4: collection-observation integrity and cross-route risk consistency work.
- December 4: read-only Solana account verification and submission documentation work.
- December 5: the current compliance sprint corrected public documentation and verified implementation claims.

Only commit references and dates that can be verified from this repository's Git history are listed above. No earlier base feature is described as newly built during the hackathon.

## Three-minute demo

`DEMO.md` is a written demonstration script; it does not satisfy the public-video requirement.

1. **0:00–0:25 — Problem and dashboard.** Open the production dashboard. Explain the distinction among live provider discovery, timestamped Supabase observations, and collection audit outcomes. State that missing observations remain unknown rather than proof of failure or safety.
2. **0:25–0:55 — Discover and search.** Show the CoinGecko / GeckoTerminal discovery feed and tracked-pool discovery. Search by pair/provider name or an exact pool address, then explain that tracked results come from stored observations rather than live discovery values.
3. **0:55–1:25 — Pool detail and evidence.** Open a real pool. Compare provider fields, timestamped observations, risk evidence, charts, and the separately labeled read-only Solana RPC account check.
4. **1:25–2:15 — Research and risk.** Open the Research Assistant and demonstrate missing/stale evidence, historical changes, existing risk dimensions, unresolved findings, and survival status.
5. **2:15–2:45 — Watchlist and Intelligence Engine.** Add or open a real pool in the browser-local watchlist; then filter Intelligence Engine signals and open one evidence dialog.
6. **2:45–3:00 — Limits.** Summarize provider/collection limits, the 24-hour or sampled nature of observations, deterministic methodology, and the absence of contract-security or predictive conclusions.

**Public demo video (YouTube, Loom, or X; maximum three minutes): TO BE ADDED BEFORE SUBMISSION.**

## How CoinGecko API Is Used

NaijaToken Intelligence uses CoinGecko / GeckoTerminal as the upstream provider for Solana pool discovery and market observations:

- `GET /onchain/networks/solana/new_pools` discovers newly indexed Solana pools.
- `GET /onchain/networks/solana/pools/multi/{addresses}` refreshes tracked pool identities in batches and retrieves current provider fields.
- The collector validates provider records, stores successful numeric fields and transaction JSONB in Supabase `pool_snapshots`, and records collection outcomes separately.
- Live provider values are discovery/refresh data. Supabase stores timestamped observations for historical charts, overview aggregates, risk assessment, Research Assistant reports, and Intelligence Engine signals.
- Price, liquidity, 24-hour volume, transaction counts, risk categories, confidence tiers, changes, survival cohorts, and signal severity are calculated internally from observed data or the existing methodology. They are not invented provider metrics or provider-supplied risk scores.
- Missing, malformed, stale, or unavailable provider data remains unresolved. The application does not relabel omitted observations as inactive pools or convert provider failures into safety conclusions.
- Visible provider-powered views identify CoinGecko / GeckoTerminal near the data. Stored and calculated analytics are labeled as Supabase observations or internally calculated evidence.

## How Solana Is Used

- The application operates on Solana ecosystem pool data; tracked identities are Solana network pool addresses.
- Pool detail pages provide an optional, read-only Solana mainnet account lookup.
- The lookup uses Solana RPC `getAccountInfo` and validates the supplied Base58 account address as exactly 32 bytes.
- It reports account existence, owner program ID, RPC context slot, and check time.
- The check requires no wallet connection or transaction signature and incurs no transaction fee.
- It does not decode DEX pool state or prove that an address belongs to a particular pool or DEX.
- It is not a contract-security audit and does not prove that a token or pool is safe.
