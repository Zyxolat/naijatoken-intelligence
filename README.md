# NaijaToken Intelligence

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

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

Apply the Supabase migrations with the Supabase CLI or SQL editor:

```bash
supabase db push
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

## Hackathon product overview

NaijaToken Intelligence is a Solana ecosystem analytics product for discovering pools, reviewing evidence-backed market observations, and understanding why survival and risk indicators remain pending. Long-tail pools often have fragmented liquidity and historical context; this application combines CoinGecko/GeckoTerminal discovery with Supabase snapshots and explainable calculations.

### Target users

- Solana traders and researchers evaluating emerging pools
- Long-tail market analysts comparing liquidity and activity
- Hackathon judges and developers reviewing transparent data pipelines

### Core implementation

- Pool discovery by token name, symbol, or exact pool address
- Dedicated pool detail routes backed by tracked database identities
- Chronological price, liquidity, volume, and transaction activity charts
- Explainable four-dimension risk intelligence
- Collection audit outcomes and cohort survival reporting
- Paginated, filterable tracked-pool discovery
- Honest live versus stored data presentation
- CoinGecko attribution on provider-powered views

## Architecture

1. A daily authenticated cron discovery run requests GeckoTerminal new-pool data.
2. Pool identities are upserted in `solana_pools` using `(network, pool_address)`.
3. Stored pool addresses are refreshed in batches of 50.
4. Successful market records become `pool_snapshots`; omitted and failed records remain audit outcomes.
5. Risk and survival calculations read the Supabase audit and snapshot data.
6. Dashboard APIs aggregate or rank observations and return evidence for the UI.

Pool detail also offers a user-triggered, read-only Solana mainnet `getAccountInfo` request. It reports account presence or absence, owner program ID, RPC context slot, and check time. Successful outcomes are cached for 60 seconds; each running application instance allows up to 30 uncached checks per minute. Invalid, missing, timed-out, rate-limited, or unavailable responses are not presented as successful checks. Account existence and an owner ID do not prove liquidity-pool identity or identify a DEX; RPC verification is separate from CoinGecko / GeckoTerminal indexed market data.

## Data attribution

Market discovery, latest market metrics, and the original observations feeding historical risk and charts are powered by **CoinGecko / GeckoTerminal**. Historical charts and analytics are calculated from stored **Supabase** observations collected from those provider responses. Attribution appears on dashboard market metrics, the discovery feed, pool-risk evidence, and individual pool pages. A live provider response is not presented as a historical Supabase snapshot; the independent RPC account check is labeled separately.

## CoinGecko endpoints used

- `GET /onchain/networks/solana/new_pools` — discovery feed
- `GET /onchain/networks/solana/pools/multi/{addresses}` — batched pool refresh and observed market fields

The collector validates returned records, stores numeric fields and transaction JSONB, and upserts snapshots only for the pool identities it confirmed. It does not claim Analyst-only endpoints or paid account capabilities.

## Solana integration

Tracked identities are Solana network pool addresses, never token symbols. Addresses are decoded as Base58 and must represent exactly 32 bytes. Pool detail pages expose the full address, link to Solscan, and link to the corresponding GeckoTerminal market page. The opt-in mainnet RPC account check is read-only and reports chain account facts only; it does not certify a pool, safety, or DEX ownership. RPC status is displayed separately from CoinGecko's indexed market data. There is no wallet connection, signing, or transaction/signature decoration.

## Liquidity coverage and discrepancy handling

The dashboard intentionally distinguishes three separate views:

- **Overview liquidity** is the latest valid liquidity snapshot for each pool, summed across pools that have a positive finite value. The overview does not use the discovery endpoint or the live provider feed.
- **Tracked Pool Liquidity chart** is collection-run liquidity: for each snapshot timestamp it sums positive finite liquidity rows observed at that exact timestamp. Coverage can differ as pools arrive, return, or are omitted.
- **Live discovery** is a CoinGecko / GeckoTerminal provider refresh shown with its own fetch timestamp. It is never substituted for Supabase observation counts or historical liquidity.

A chart point does not imply that all tracked pools were observed in that run. Missing, zero, invalid, and negative values are excluded from totals and are not silently relabeled as confirmed market values. Pool discovery identities come from `solana_pools(pool_address)` and snapshots join to those identities through `pool_snapshots.pool_id`; pool names remain display labels, not identities.

## Survival methodology

A pool becomes a baseline when a successful observed audit record exists. A cohort is eligible only after the configured 7-, 30-, or 90-day horizon elapsed from that baseline. A confirmed re-observation requires a successful observed record at or after the exact horizon. Duplicate observations remain one pool record. `not_returned` and `unknown` outcomes are unresolved; they are never counted as death or inactivity.

## Security

- `SUPABASE_SECRET_KEY` and `COINGECKO_API_KEY` are server-only
- Public browser code has no service-role access
- Supabase data tables have RLS enabled
- Cron requests require a timing-safe bearer-token comparison
- External records are validated before storage
- API inputs use address validation and fixed pagination limits
- Logs avoid credentials and raw secrets

## What Was Built During the Hackathon (Starting December 1, 2026)

The existing collection, audit trail, risk engine, and dashboard were audited and preserved. During the implementation sprint beginning December 1, the project added dedicated pool detail routes, chronological pool charts and observation history, paginated tracked-pool search and filtering, dashboard links to pool identities, live-versus-historical provider labeling, individual pool risk evidence, a testable survival cohort utility, and a safe environment template. The final compliance work adds strict Solana public-key decoding, an opt-in read-only mainnet account check with bounded caching, and four production screenshots. No mock market data was introduced.

## Three-minute demo

1. **0:00–0:25 — Problem and framing.** Open the production dashboard. Explain that emerging Solana pools often have sparse histories, so a missing refresh must not be mistaken for a dead pool or proof of safety. This is evidence tracking, not a rug-pull predictor or contract audit.
2. **0:25–0:55 — Discovery.** Show the CoinGecko / GeckoTerminal newly discovered feed and tracked-pool search. Search for a name, symbol, or address, then note that tracked-pool results use stored observations rather than live discovery values.
3. **0:55–1:25 — Pool identity and data sources.** Open a pool detail page. Compare live provider fields with timestamped Supabase observations and historical charts. Point out provider attribution and distinguish it from the optional, separately labeled Solana RPC account check.
4. **1:25–2:15 — Explainable risk intelligence.** Expand the pool's evidence dimensions. Explain the liquidity, volume, price-volatility, and transaction heuristics, observation count, freshness, and missing evidence. The score summarizes observed market risk; it neither predicts a rug pull nor evaluates contract code.
5. **2:15–2:45 — Honest survival tracking.** Return to collection status and survival cohorts. A cohort becomes eligible only after its full horizon, and requires explicit re-observation; omitted or unknown pools stay unresolved instead of being called dead.
6. **2:45–3:00 — Differentiator and limits.** Close with explainable evidence backed by historical observations and honest survival tracking. Mention limited collection cadence, provider/RPC availability, and that sparse data can leave risk or survival results insufficient.

## Submission description

NaijaToken Intelligence discovers Solana pools and turns CoinGecko / GeckoTerminal market observations into transparent pool histories, evidence-backed market-risk assessments, and carefully defined survival cohorts. It keeps live indexed data separate from stored snapshots and Solana RPC account checks. Missing observations remain unresolved rather than being presented as failure. The product is research intelligence, not a rug-pull prediction, proof of safety, smart-contract audit, or investment advice.

## Feature summary

- Live Solana pool discovery and searchable tracked-pool identities.
- Individual pool views with provider market fields, chronological observations, and price, liquidity, volume, and transaction charts.
- Four-dimension, explainable market-risk heuristics with evidence, freshness, and insufficient-data states.
- Audited collection outcomes and horizon-based survival cohorts that do not infer death from missing provider responses.
- Optional read-only Solana mainnet account lookup with owner program, slot, timestamp, caching, and explicit limits.

## What makes it different

The core differentiator is explainable risk intelligence backed by historical observations and honest survival tracking. The interface exposes evidence and coverage limits instead of hiding them behind a binary safety label, and it treats unknown outcomes as unknown.

## Limitations

- Risk thresholds are heuristics, not calibrated probabilities; the product does not predict rug pulls, prove safety, or audit smart contracts.
- Sparse, stale, or missing observations can yield insufficient evidence. A provider omission is unresolved, not proof of pool death.
- Survival rates require sufficient follow-up time and successful re-observations; recent cohorts can correctly remain pending.
- Collection cadence and coverage depend on Vercel plan settings, cron execution, database, and provider availability.
- Public Solana RPC is best-effort and rate-limited. The account check establishes account presence/absence and reports an owner ID only; it does not establish liquidity-pool identity or DEX ownership.
- Provider metrics are indexed market data, not a chain-level validation of prices or liquidity.
- Data shown is not investment advice.

## Production

- Demo: https://naijatoken-intelligence.vercel.app/
- Repository: https://github.com/Zyxolat/naijatoken-intelligence

## Evidence-Based Research Assistant

The `/research` route provides a deterministic evidence-based report for one tracked Solana pool. It searches real `solana_pools` records, retrieves at most 365 snapshots by default (API maximum 1,000), reuses `assessPoolRisk`, and displays recorded observations, existing-risk evidence, historical changes, missing fields, freshness, survival horizons, and unresolved investigations.

Data flow: browser search → `/api/pools?lookup=1` → selection → `/api/research?address=<poolAddress>&limit=<limit>` → server-side Supabase `solana_pools`, `pool_snapshots`, and collection-audit queries → existing risk engine and bounded report calculations. The API validates Solana Base58 pool addresses, limits history, uses parameterized Supabase queries, never returns service credentials, and uses `no-store` caching.

The assistant does not call an LLM or paid AI provider. Missing liquidity, volume, price, transactions, and survival evidence remain missing; they are not converted to zero or interpreted as inactivity or safety. The report is market/liquidity research, not a smart-contract audit or investment recommendation.

## Watchlist

The Watchlist is browser-local for the first version. It stores only validated pool addresses, display names, and save timestamps in `localStorage` under `naijatoken.watchlist.v1`. There is no authentication in the application, so this avoids inventing users or maintaining shared public watchlists. Entries persist across refreshes in the same browser, but are not synced across devices or browsers and may be lost if browser storage is cleared.

The user journey is Discover Tokens or Pool Detail or Research Assistant → Add to Watchlist → Watchlist monitoring → Pool Detail or Research Assistant. Duplicate addresses are prevented and removal is idempotent.

Watchlist metrics use stored Supabase snapshots. The `/api/watchlist` endpoint accepts only validated, distinct Solana pool addresses, returns at most 100, and loads bounded snapshot batches. It exposes latest valid market fields, existing risk assessments, freshness, observation counts, and comparable latest-to-previous field changes. Zero and missing values are not substituted for one another. A first observation is a baseline, not a trend. Risk-category changes compare assessments built from the existing risk engine on progressively larger observation histories; this is market/liquidity monitoring, not continuous real-time monitoring or a smart-contract audit.
