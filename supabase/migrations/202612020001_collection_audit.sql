-- NaijaToken Intelligence
-- Core pool tables required by collection audit migration.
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

CREATE TABLE IF NOT EXISTS public.pool_snapshots (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pool_id UUID NOT NULL REFERENCES public.solana_pools(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS idx_solana_pools_network ON public.solana_pools (network);
CREATE INDEX IF NOT EXISTS idx_solana_pools_pool_address ON public.solana_pools (pool_address);
CREATE INDEX IF NOT EXISTS idx_solana_pools_last_seen_at ON public.solana_pools (last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_pool_snapshots_observed_at ON public.pool_snapshots (observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_pool_snapshots_pool_observed ON public.pool_snapshots (pool_id, observed_at DESC);

ALTER TABLE public.solana_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pool_snapshots ENABLE ROW LEVEL SECURITY;

-- NaijaToken Intelligence
-- Migration: Collection run audit trail
-- Purpose: Track pool observation outcomes without treating missing
-- provider responses as proof of inactivity.

CREATE TABLE IF NOT EXISTS public.pool_collection_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    source TEXT NOT NULL DEFAULT 'coingecko_geckoterminal',
    network TEXT NOT NULL DEFAULT 'solana',

    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,

    status TEXT NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'completed', 'partial', 'failed')),

    discovered_count INTEGER NOT NULL DEFAULT 0
        CHECK (discovered_count >= 0),

    requested_count INTEGER NOT NULL DEFAULT 0
        CHECK (requested_count >= 0),

    observed_count INTEGER NOT NULL DEFAULT 0
        CHECK (observed_count >= 0),

    not_returned_count INTEGER NOT NULL DEFAULT 0
        CHECK (not_returned_count >= 0),

    unknown_count INTEGER NOT NULL DEFAULT 0
        CHECK (unknown_count >= 0),

    error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pool_collection_run_pools (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    run_id UUID NOT NULL
        REFERENCES public.pool_collection_runs(id)
        ON DELETE CASCADE,

    pool_id UUID NOT NULL
        REFERENCES public.solana_pools(id)
        ON DELETE RESTRICT,

    batch_number INTEGER NOT NULL DEFAULT 1
        CHECK (batch_number > 0),

    outcome TEXT NOT NULL DEFAULT 'unknown'
        CHECK (outcome IN ('observed', 'not_returned', 'unknown')),

    observed_at TIMESTAMPTZ,

    error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (run_id, pool_id)
);

CREATE INDEX IF NOT EXISTS idx_collection_runs_started_at
    ON public.pool_collection_runs (started_at DESC);

CREATE INDEX IF NOT EXISTS idx_collection_runs_status
    ON public.pool_collection_runs (status);

CREATE INDEX IF NOT EXISTS idx_run_pools_run_id
    ON public.pool_collection_run_pools (run_id);

CREATE INDEX IF NOT EXISTS idx_run_pools_pool_id
    ON public.pool_collection_run_pools (pool_id);

CREATE INDEX IF NOT EXISTS idx_run_pools_outcome
    ON public.pool_collection_run_pools (outcome);

CREATE INDEX IF NOT EXISTS idx_run_pools_pool_observed
    ON public.pool_collection_run_pools (pool_id, observed_at DESC);

-- Enable Row Level Security.
ALTER TABLE public.pool_collection_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pool_collection_run_pools ENABLE ROW LEVEL SECURITY;

-- No public policies are created.
-- Server-side service-role access is used by the collector.
