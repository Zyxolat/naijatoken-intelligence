import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";
import { assessPoolRisk, type PoolObservation } from "@/lib/risk/pool-risk";
import { calculateSurvivalCohort } from "@/lib/risk/survival-cohort";
import { buildMarketSignals, type IntelligencePool, type MarketSignal, type MarketSnapshot } from "./market-signals";

const POOL_LIMIT = 5000;
const SNAPSHOT_LIMIT = 50_000;
const AUDIT_LIMIT = 50_000;
const PAGE_SIZE = 1000;
const POOL_BATCH_SIZE = 50;
const DATASET_CACHE_MS = 60_000;

export type CollectionAudit = {
  pool_id: string;
  outcome: "observed" | "not_returned" | "unknown";
  observed_at: string | null;
  created_at: string;
};

export type CollectionRunSummary = {
  started_at: string;
  completed_at: string | null;
  status: "running" | "completed" | "partial" | "failed";
  requested_count: number;
  observed_count: number;
  not_returned_count: number;
  unknown_count: number;
};

export type IntelligenceDataset = {
  generatedAt: string;
  pools: IntelligencePool[];
  snapshotsByPool: Map<string, MarketSnapshot[]>;
  assessments: Map<string, ReturnType<typeof assessPoolRisk>>;
  signals: MarketSignal[];
  audits: CollectionAudit[];
  collection: { totalRuns: number; latestRun: CollectionRunSummary | null };
  coverage: {
    poolLimit: number;
    poolsLoaded: number;
    poolsCapped: boolean;
    snapshotLimit: number;
    snapshotsLoaded: number;
    snapshotsCapped: boolean;
    auditLimit: number;
    auditRecordsLoaded: number;
    auditCapped: boolean;
  };
};

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

let cachedDataset: { expiresAt: number; value: Promise<IntelligenceDataset> } | null = null;

export async function loadIntelligenceDataset(now = new Date()): Promise<IntelligenceDataset> {
  if (cachedDataset && cachedDataset.expiresAt > now.getTime()) return cachedDataset.value;
  const value = loadUncachedIntelligenceDataset(now);
  cachedDataset = { expiresAt: now.getTime() + DATASET_CACHE_MS, value };
  try {
    return await value;
  } catch (error) {
    if (cachedDataset?.value === value) cachedDataset = null;
    throw error;
  }
}

async function loadUncachedIntelligenceDataset(now: Date): Promise<IntelligenceDataset> {
  const { count: poolCount, error: poolCountError } = await supabaseAdmin
    .from("solana_pools")
    .select("id", { count: "exact", head: true })
    .eq("network", "solana");
  if (poolCountError) throw new Error(`Pool count failed: ${poolCountError.message}`);

  const pools: IntelligencePool[] = [];
  for (let offset = 0; offset < POOL_LIMIT; offset += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin
      .from("solana_pools")
      .select("id,pool_address,pool_name,dex_id,first_seen_at")
      .eq("network", "solana")
      .order("pool_address")
      .range(offset, Math.min(offset + PAGE_SIZE, POOL_LIMIT) - 1);
    if (error) throw new Error(`Pool retrieval failed: ${error.message}`);
    const rows = (data ?? []) as Array<{ id: string; pool_address: string; pool_name: string | null; dex_id: string | null; first_seen_at: string }>;
    pools.push(...rows.map((row) => ({ id: row.id, address: row.pool_address, name: row.pool_name, dexId: row.dex_id, firstSeenAt: row.first_seen_at })));
    if (rows.length < PAGE_SIZE) break;
  }

  const snapshotsByPool = new Map<string, MarketSnapshot[]>();
  let snapshotsLoaded = 0;
  for (let batchStart = 0; batchStart < pools.length && snapshotsLoaded < SNAPSHOT_LIMIT; batchStart += POOL_BATCH_SIZE) {
    const batch = pools.slice(batchStart, batchStart + POOL_BATCH_SIZE);
    const remainingBatches = Math.ceil((pools.length - batchStart) / POOL_BATCH_SIZE);
    const batchLimit = Math.max(PAGE_SIZE, Math.ceil((SNAPSHOT_LIMIT - snapshotsLoaded) / remainingBatches));
    const ids = batch.map((pool) => pool.id);
    for (let offset = 0; offset < batchLimit && snapshotsLoaded < SNAPSHOT_LIMIT; offset += PAGE_SIZE) {
      const limit = Math.min(PAGE_SIZE, batchLimit - offset, SNAPSHOT_LIMIT - snapshotsLoaded);
      if (limit <= 0) break;
      const { data, error } = await supabaseAdmin
        .from("pool_snapshots")
        .select("pool_id,observed_at,price_usd,price_change_24h,volume_24h_usd,liquidity_usd,transactions_24h")
        .in("pool_id", ids)
        .order("observed_at", { ascending: false })
        .range(offset, offset + limit - 1);
      if (error) throw new Error(`Snapshot retrieval failed: ${error.message}`);
      const rows = (data ?? []) as Array<{ pool_id: string; observed_at: string; price_usd: number | string | null; price_change_24h: number | string | null; volume_24h_usd: number | string | null; liquidity_usd: number | string | null; transactions_24h: unknown }>;
      for (const row of rows) {
        const snapshots = snapshotsByPool.get(row.pool_id) ?? [];
        snapshots.push({
          observedAt: row.observed_at,
          priceUsd: row.price_usd,
          priceChange24h: row.price_change_24h,
          volume24hUsd: row.volume_24h_usd,
          liquidityUsd: row.liquidity_usd,
          transactions24h: row.transactions_24h,
        });
        snapshotsByPool.set(row.pool_id, snapshots);
      }
      snapshotsLoaded += rows.length;
      if (rows.length < limit) break;
    }
  }

  const [
    { count: auditCount, error: auditCountError },
    { count: totalRuns, error: runsError },
    { data: latestRun, error: latestRunError },
  ] = await Promise.all([
    supabaseAdmin.from("pool_collection_run_pools").select("id", { count: "exact", head: true }),
    supabaseAdmin.from("pool_collection_runs").select("id", { count: "exact", head: true }),
    supabaseAdmin.from("pool_collection_runs").select("started_at,completed_at,status,requested_count,observed_count,not_returned_count,unknown_count").order("started_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (auditCountError) throw new Error(`Collection audit count failed: ${auditCountError.message}`);
  if (runsError) throw new Error(`Collection run count failed: ${runsError.message}`);
  if (latestRunError) throw new Error(`Latest collection run retrieval failed: ${latestRunError.message}`);

  const audits: CollectionAudit[] = [];
  for (let offset = 0; offset < AUDIT_LIMIT; offset += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin
      .from("pool_collection_run_pools")
      .select("pool_id,outcome,observed_at,created_at")
      .order("created_at", { ascending: true })
      .range(offset, Math.min(offset + PAGE_SIZE, AUDIT_LIMIT) - 1);
    if (error) throw new Error(`Collection audit retrieval failed: ${error.message}`);
    const rows = (data ?? []) as CollectionAudit[];
    audits.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }

  const assessments = new Map<string, ReturnType<typeof assessPoolRisk>>();
  const signals: MarketSignal[] = [];
  const latestAuditByPool = new Map<string, CollectionAudit>();
  for (const audit of audits) {
    const latest = latestAuditByPool.get(audit.pool_id);
    if (!latest || audit.created_at > latest.created_at) latestAuditByPool.set(audit.pool_id, audit);
  }
  for (const pool of pools) {
    const snapshots = snapshotsByPool.get(pool.id) ?? [];
    const observations: PoolObservation[] = snapshots.map((row) => ({
      observedAt: row.observedAt,
      priceUsd: row.priceUsd,
      volume24hUsd: row.volume24hUsd,
      liquidityUsd: row.liquidityUsd,
      transactions24h: row.transactions24h,
    }));
    assessments.set(pool.id, assessPoolRisk(pool.id, pool.address, pool.name, observations, now));
    const audit = latestAuditByPool.get(pool.id);
    signals.push(...buildMarketSignals(pool, snapshots, now, audit ? { outcome: audit.outcome, createdAt: audit.created_at } : undefined));
  }

  return {
    generatedAt: now.toISOString(),
    pools,
    snapshotsByPool,
    assessments,
    signals,
    audits,
    collection: { totalRuns: totalRuns ?? 0, latestRun: latestRun as CollectionRunSummary | null },
    coverage: {
      poolLimit: POOL_LIMIT,
      poolsLoaded: pools.length,
      poolsCapped: (poolCount ?? 0) > pools.length,
      snapshotLimit: SNAPSHOT_LIMIT,
      snapshotsLoaded,
      snapshotsCapped: snapshotsLoaded >= SNAPSHOT_LIMIT,
      auditLimit: AUDIT_LIMIT,
      auditRecordsLoaded: audits.length,
      auditCapped: (auditCount ?? 0) > audits.length,
    },
  };
}

export function buildIntelligenceOverview(dataset: IntelligenceDataset, now = new Date()) {
  const distribution = { low: 0, moderate: 0, high: 0, insufficient: 0 };
  let freshPools = 0;
  let stalePools = 0;
  let liquidityChangePools = 0;
  let volumeChangePools = 0;
  let transactionChangePools = 0;
  let liquidityUsd = 0;
  let volume24hUsd = 0;
  const dexCounts = new Map<string, number>();
  const liquidityByPool: Array<{ pool: IntelligencePool; liquidity: number }> = [];
  const baselineByPool = new Map<string, { firstObservedAt: string; observations: string[] }>();
  const auditByPool = new Map<string, CollectionAudit[]>();
  const signalsByPool = new Map<string, MarketSignal[]>();
  const observationTimes: string[] = [];

  for (const signal of dataset.signals) {
    const records = signalsByPool.get(signal.pool.id) ?? [];
    records.push(signal);
    signalsByPool.set(signal.pool.id, records);
  }
  for (const snapshots of dataset.snapshotsByPool.values()) {
    for (const snapshot of snapshots) observationTimes.push(snapshot.observedAt);
  }

  for (const audit of dataset.audits) {
    const records = auditByPool.get(audit.pool_id) ?? [];
    records.push(audit);
    auditByPool.set(audit.pool_id, records);
    if (audit.outcome !== "observed" || !audit.observed_at) continue;
    const history = baselineByPool.get(audit.pool_id);
    if (history) history.observations.push(audit.observed_at);
    else baselineByPool.set(audit.pool_id, { firstObservedAt: audit.observed_at, observations: [audit.observed_at] });
  }

  for (const pool of dataset.pools) {
    const assessment = dataset.assessments.get(pool.id);
    if (assessment) distribution[assessment.category] += 1;
    const latestAt = assessment?.latestObservationAt;
    const ageDays = latestAt ? Math.max(0, (now.getTime() - new Date(latestAt).getTime()) / 86_400_000) : null;
    if (ageDays !== null && ageDays <= 7) freshPools += 1;
    else if (ageDays !== null) stalePools += 1;

    const snapshots = dataset.snapshotsByPool.get(pool.id) ?? [];
    const poolSignals = signalsByPool.get(pool.id) ?? [];
    if (poolSignals.some((signal) => signal.type === "liquidity_increase" || signal.type === "liquidity_decrease")) liquidityChangePools += 1;
    if (poolSignals.some((signal) => signal.type === "volume_increase" || signal.type === "volume_decrease")) volumeChangePools += 1;
    if (poolSignals.some((signal) => signal.type === "transactions_increase" || signal.type === "transactions_decrease")) transactionChangePools += 1;

    const latestLiquidity = snapshots.find((row) => numberOrNull(row.liquidityUsd) !== null && Number(row.liquidityUsd) > 0);
    if (latestLiquidity) {
      const value = Number(latestLiquidity.liquidityUsd);
      liquidityUsd += value;
      liquidityByPool.push({ pool, liquidity: value });
    }
    const latestVolume = snapshots.find((row) => numberOrNull(row.volume24hUsd) !== null);
    if (latestVolume) volume24hUsd += Number(latestVolume.volume24hUsd);
    const dex = pool.dexId?.trim().toLowerCase();
    if (dex) dexCounts.set(dex, (dexCounts.get(dex) ?? 0) + 1);
  }

  const horizons = [7, 30, 90].map((days) => {
    const cohort = calculateSurvivalCohort(baselineByPool, days, now);
    const thresholdForPool = (poolId: string) => {
      const baseline = baselineByPool.get(poolId);
      return baseline ? new Date(new Date(baseline.firstObservedAt).getTime() + days * 86_400_000).getTime() : Number.POSITIVE_INFINITY;
    };
    let notReturnedPools = 0;
    let unknownPools = 0;
    let unresolvedPools = 0;
    const sampleEvidence: Array<{ poolAddress: string; firstObservedAt: string; horizonAt: string; outcome: "reobserved" | "not_returned" | "unknown" | "unresolved"; outcomeAt: string | null }> = [];
    const poolAddressById = new Map(dataset.pools.map((pool) => [pool.id, pool.address]));
    for (const [poolId, history] of baselineByPool) {
      if (now.getTime() - new Date(history.firstObservedAt).getTime() < days * 86_400_000) continue;
      const records = auditByPool.get(poolId) ?? [];
      const threshold = thresholdForPool(poolId);
      const confirmationAt = history.observations.filter((observedAt) => new Date(observedAt).getTime() >= threshold).sort()[0] ?? null;
      const attempts = records.filter((record) => new Date(record.created_at).getTime() >= threshold).sort((a, b) => a.created_at.localeCompare(b.created_at));
      const latestAttempt = attempts.at(-1) ?? null;
      const outcome = confirmationAt ? "reobserved" : latestAttempt?.outcome === "not_returned" ? "not_returned" : latestAttempt?.outcome === "unknown" ? "unknown" : "unresolved";
      if (outcome === "not_returned") notReturnedPools += 1;
      else if (outcome === "unknown") unknownPools += 1;
      else if (outcome === "unresolved") unresolvedPools += 1;
      if (sampleEvidence.length < 20) {
        sampleEvidence.push({
          poolAddress: poolAddressById.get(poolId) ?? poolId,
          firstObservedAt: history.firstObservedAt,
          horizonAt: new Date(threshold).toISOString(),
          outcome,
          outcomeAt: confirmationAt ?? latestAttempt?.created_at ?? null,
        });
      }
    }
    return {
      days,
      status: cohort.eligiblePools === 0 ? "pending" as const : "evaluating" as const,
      eligiblePools: cohort.eligiblePools,
      confirmedReobservations: cohort.reobservedPools,
      notReturnedPools,
      unknownPools,
      unresolvedPools,
      reobservationRate: cohort.reobservationRate,
      sampleEvidence,
      methodology: "A cohort is eligible once its exact horizon from first successful observation has elapsed. Only a successful observation at or after that timestamp confirms re-observation; omissions and unknown outcomes remain unresolved.",
    };
  });

  const distributionTotal = Object.values(distribution).reduce((sum, value) => sum + value, 0);
  const topLiquidityPools = [...liquidityByPool].sort((a, b) => b.liquidity - a.liquidity).slice(0, 10);
  const dexDistribution = [...dexCounts.entries()].map(([dexId, count]) => ({ dexId, pools: count })).sort((a, b) => b.pools - a.pools);
  const recentTracked = dataset.pools.filter((pool) => {
    const age = now.getTime() - new Date(pool.firstSeenAt).getTime();
    return age >= 0 && age <= 7 * 86_400_000;
  }).length;
  const orderedObservationTimes = observationTimes.filter((value) => Number.isFinite(new Date(value).getTime())).sort();

  return {
    success: true as const,
    source: "Stored Supabase pool snapshots and collection audit outcomes",
    generatedAt: dataset.generatedAt,
    summary: {
      trackedPools: dataset.pools.length,
      poolsWithSufficientRiskEvidence: distribution.low + distribution.moderate + distribution.high,
      poolsWithInsufficientEvidence: distribution.insufficient,
      poolsWithFreshObservations: freshPools,
      poolsWithStaleObservations: stalePools,
      significantLiquidityChangePools: liquidityChangePools,
      significantVolumeChangePools: volumeChangePools,
      significantTransactionChangePools: transactionChangePools,
      marketSignals: dataset.signals.length,
      newlyTrackedPoolsLast7Days: recentTracked,
      totalLatestValidLiquidityUsd: liquidityUsd,
      totalLatestValidVolume24hUsd: volume24hUsd,
      riskDistribution: distribution,
      riskDistributionPopulation: distributionTotal,
    },
    insights: {
      population: dataset.pools.length,
      dataPeriod: {
        from: orderedObservationTimes[0] ?? null,
        to: orderedObservationTimes.at(-1) ?? null,
      },
      liquidityConcentration: {
        topTenPoolsLiquidityUsd: topLiquidityPools.reduce((sum, item) => sum + item.liquidity, 0),
        trackedPoolLatestValidLiquidityUsd: liquidityUsd,
        topTenPoolAddresses: topLiquidityPools.map(({ pool, liquidity }) => ({ address: pool.address, name: pool.name, liquidityUsd: liquidity })),
        explanation: "Concentration is calculated only among the loaded tracked Solana pools using each pool's latest valid stored liquidity value; it is not the whole Solana market or a synchronized snapshot.",
      },
      dexDistribution,
      dexDistributionPopulation: dexDistribution.reduce((sum, item) => sum + item.pools, 0),
      riskDistribution: distribution,
      limitedHistoryPools: [...dataset.assessments.values()].filter((item) => item.category === "insufficient").length,
      freshnessPopulation: freshPools + stalePools,
      observationWindow: "Latest stored snapshot per pool; collection is scheduled daily and timestamps can differ.",
    },
    survival: horizons,
    collection: dataset.collection,
    methodology: {
      changeBaseline: "The latest two distinct timestamped valid observations for the same pool and metric; gaps between observations are shown and missing values are skipped, not treated as zero.",
      severity: "Informational for new tracked identities, stale data, insufficient evidence, and risk-category transitions. Change signals are low at liquidity/volume 20%, price 8%, or transactions 20%; moderate at liquidity 35%, volume 40%, price 15%, or transactions 40%; high at liquidity 60%, volume 65%, price 35%, or transactions 80%. Percentage movement is absolute magnitude and uses two comparable samples with a positive baseline. Liquidity-volume divergence is moderate only when both fields cross their moderate thresholds in opposite directions.",
      confidence: "Strong: at least five distinct observations, fresh within seven days, and at least two valid values for three market fields. Moderate: at least three fresh observations and two comparable fields. Limited: at least two fresh observations without the stronger requirements. Insufficient: fewer than two observations. Stale: latest observation is older than seven days. A newer not_returned or unknown collection attempt downgrades otherwise strong or moderate evidence to limited; it does not imply pool inactivity.",
      risk: "Category, score, and dimensions are returned by the existing assessPoolRisk implementation. Signal severity is an independent change threshold and never overrides market-risk category.",
      survival: "Confirmed re-observation after an exact horizon is reported separately from not-returned, unknown, and unresolved outcomes. No missing outcome is labeled pool death.",
      limitations: [
        "Snapshots are provider observations stored by this project, typically collected daily; these are sampled changes, not live alerts.",
        "Pool names may include pair symbols, but the schema has no normalized token-symbol field.",
        "First-seen tracking time is not proof of on-chain pool creation time.",
        "Market-risk assessments are not smart-contract security audits or guarantees of safety.",
        "Aggregate liquidity and volume sum each pool's latest valid value and are not synchronized market totals.",
      ],
    },
    coverage: dataset.coverage,
  };
}
