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

Configure the deployment platform to call this route periodically. A common schedule is every 15 minutes. The route records collection runs and pool outcomes in Supabase.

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

Pool risk is calculated only from successful stored observations and is not a smart-contract audit or investment recommendation. The assessment requires sufficient observations and marks stale or incomplete evidence as insufficient.
