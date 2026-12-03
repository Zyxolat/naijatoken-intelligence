# NaijaToken Intelligence

A Next.js dashboard for discovering Solana pools and analyzing stored pool observations with Supabase and CoinGecko/GeckoTerminal data.

## Features

- Live newly discovered Solana pools
- Pool and snapshot analytics
- Liquidity history and survival cohorts
- Explainable pool risk assessments
- Audited collection runs for observed, omitted, and unknown outcomes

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
CRON_SECRET=generate-a-long-random-secret
```

`SUPABASE_SECRET_KEY` is server-only and must not be exposed as a `NEXT_PUBLIC_*` variable.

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

Dimension scores range from 0 (no triggered heuristic) to 100 (strongest configured signal), with higher meaning more market/liquidity risk. The weighted mean uses liquidity 35%, 24-hour volume 30%, price volatility 25%, and transaction activity 10%. Weights are renormalized over dimensions with valid evidence; a missing dimension is excluded, never scored as zero. A pool score requires at least two distinct successful observations, two valid positive prices, at least two valid liquidity or volume values, and a latest observation no older than seven days. Otherwise the overall result is `insufficient`, not high risk. The observation count and per-pool latest timestamp refer to stored snapshots, not the live discovery feed.

Configured heuristics: current liquidity below $10,000 scores 30, or below $2,500 scores 55 instead; liquidity declines of at least 35% add 25 and at least 60% add 45. Volume declines of at least 40% add 35 and at least 65% add 55; volume/liquidity below 5% adds 25. The largest observed absolute price change scores 60 at 15% and 100 at 35%. A decline of at least 40% in h24 buys+sells scores transaction activity 75. Dimension scores are capped at 100. Overall scores 0–34 are low, 35–64 moderate, and 65–100 high. These thresholds are heuristics, not calibrated probabilities or predicted outcomes.

The dashboard reports the latest successful collection completion, latest snapshot timestamp and age, latest run status and observed/not-returned/unknown counts, plus stale and insufficient pool counts. A live discovery fetch timestamp is shown separately. Failed and partial runs remain visible in the audit status; `not_returned` is not proof of pool death. This is market-risk intelligence only, not a smart-contract security verdict, proof of fraud, or investment recommendation.
