-- NaijaToken Intelligence
-- Core tables for discovered pools and successful market observations.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.solana_pools (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network TEXT NOT NULL DEFAULT 'solana',
    pool_address TEXT NOT NULL,
    gecko_pool_id TEXT,
    pool_name TEXT,
    base_token_id TEXT,
    quote_token_id TEXT,
    dex_id TEXT,
    pool_created_at TIMESTAMPTZ,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (network, pool_address)
);

CREATE INDEX IF NOT EXISTS idx_solana_pools_network
    ON public.solana_pools (network);
CREATE INDEX IF NOT EXISTS idx_solana_pools_pool_address
    ON public.solana_pools (pool_address);
CREATE INDEX IF NOT EXISTS idx_solana_pools_last_seen_at
    ON public.solana_pools (last_seen_at DESC);

CREATE TABLE IF NOT EXISTS public.pool_snapshots (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pool_id UUID NOT NULL
        REFERENCES public.solana_pools(id)
        ON DELETE CASCADE,
    observed_at TIMESTAMPTZ NOT NULL,
    price_usd NUMERIC,
    price_change_24h NUMERIC,
    volume_24h_usd NUMERIC,
    liquidity_usd NUMERIC,
    transactions_24h JSONB,
    raw_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (pool_id, observed_at)
);

CREATE INDEX IF NOT EXISTS idx_pool_snapshots_observed_at
    ON public.pool_snapshots (observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_pool_snapshots_pool_observed
    ON public.pool_snapshots (pool_id, observed_at DESC);

ALTER TABLE public.solana_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pool_snapshots ENABLE ROW LEVEL SECURITY;

-- Server-side service-role access is used for discovery, collection, and analytics.
