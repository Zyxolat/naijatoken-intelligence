import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";
import { isValidSolanaPoolAddress } from "@/lib/pool-address";
import {
  assessPoolRisk,
  normalizeTransactionActivity,
  POOL_RISK_METHODOLOGY,
  type PoolObservation,
  type PoolRiskAssessment,
} from "@/lib/risk/pool-risk";

export type ResearchSnapshot = {
  observedAt: string;
  priceUsd: number | null;
  priceChange24h: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  transactionActivity: { buys: number; sells: number; total: number } | null;
};

export type ResearchReport = {
  success: true;
  generatedAt: string;
  pool: {
    id: string;
    address: string;
    name: string | null;
    network: "solana";
    geckoPoolId: string | null;
    dexId: string | null;
    baseTokenId: string | null;
    quoteTokenId: string | null;
    poolCreatedAt: string | null;
    firstSeenAt: string;
    lastSeenAt: string | null;
  };
  marketPicture: {
    latestLiquidityUsd: number | null;
    latestVolume24hUsd: number | null;
    latestPriceUsd: number | null;
    latestTransactions24h: number | null;
    latestTransactionBuys: number | null;
    latestTransactionSells: number | null;
    latestObservedAt: string | null;
  };
  risk: PoolRiskAssessment;
  methodology: typeof POOL_RISK_METHODOLOGY;
  evidence: {
    observationCount: number;
    snapshotLimit: number;
    snapshotsReturned: number;
    oldestObservationAt: string | null;
    latestObservationAt: string | null;
    missingFields: string[];
    stale: boolean;
    ageDays: number | null;
  };
  historicalChanges: {
    liquidityUsd: number | null;
    volume24hUsd: number | null;
    priceUsd: number | null;
    transactionCount24h: number | null;
    period: { from: string; to: string } | null;
  };
  snapshots: ResearchSnapshot[];
  survival: {
    status: "insufficient" | "pending" | "eligible";
    baselineAt: string | null;
    observationCount: number;
    horizons: Array<{ days: number; label: string; status: "pending" | "confirmed" | "unresolved" }>;
  };
  positiveSignals: string[];
  warningSignals: string[];
  unresolvedQuestions: string[];
  suggestedInvestigations: string[];
  limitations: string[];
};

export class ResearchError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function validPositive(value: unknown): number | null {
  const number = numberValue(value);
  return number !== null && number > 0 ? number : null;
}

function percentChange(previous: number | null, current: number | null): number | null {
  if (previous === null || current === null || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

function latestPositive(snapshots: ResearchSnapshot[], field: "liquidityUsd" | "volume24hUsd" | "priceUsd"): number | null {
  for (let index = snapshots.length - 1; index >= 0; index -= 1) {
    const value = snapshots[index][field];
    if (value !== null && value > 0) return value;
  }
  return null;
}

export async function buildResearchReport(address: string, now = new Date(), snapshotLimit = 365): Promise<ResearchReport> {
  if (!isValidSolanaPoolAddress(address)) {
    throw new ResearchError(400, "Invalid Solana pool address.");
  }

  const limit = Math.min(1000, Math.max(1, snapshotLimit));
  const { data: pool, error: poolError } = await supabaseAdmin
    .from("solana_pools")
    .select("id,network,pool_address,gecko_pool_id,pool_name,dex_id,base_token_id,quote_token_id,pool_created_at,first_seen_at,last_seen_at")
    .eq("network", "solana")
    .eq("pool_address", address)
    .maybeSingle();

  if (poolError) throw new ResearchError(502, "Unable to retrieve pool identity data.");
  if (!pool) throw new ResearchError(404, "Pool not found in tracked Solana pool data.");

  const { data, error } = await supabaseAdmin
    .from("pool_snapshots")
    .select("observed_at,price_usd,price_change_24h,volume_24h_usd,liquidity_usd,transactions_24h")
    .eq("pool_id", pool.id)
    .order("observed_at", { ascending: false })
    .limit(limit);

  if (error) throw new ResearchError(502, "Unable to retrieve pool observations.");

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const uniqueByTimestamp = new Map<number, ResearchSnapshot>();
  for (const row of rows) {
    const timestamp = new Date(String(row.observed_at)).getTime();
    if (!Number.isFinite(timestamp)) continue;
    uniqueByTimestamp.set(timestamp, {
      observedAt: new Date(timestamp).toISOString(),
      priceUsd: validPositive(row.price_usd),
      priceChange24h: numberValue(row.price_change_24h),
      volume24hUsd: numberValue(row.volume_24h_usd),
      liquidityUsd: validPositive(row.liquidity_usd),
      transactionActivity: normalizeTransactionActivity(row.transactions_24h),
    });
  }
  const snapshots = [...uniqueByTimestamp.entries()].sort(([a], [b]) => a - b).map(([, snapshot]) => snapshot);

  const observations: PoolObservation[] = snapshots.map((snapshot) => ({
    observedAt: snapshot.observedAt,
    priceUsd: snapshot.priceUsd,
    volume24hUsd: snapshot.volume24hUsd,
    liquidityUsd: snapshot.liquidityUsd,
    transactions24h: snapshot.transactionActivity
      ? { h24: { buys: snapshot.transactionActivity.buys, sells: snapshot.transactionActivity.sells } }
      : null,
  }));

  const risk = assessPoolRisk(String(pool.id), address, pool.pool_name as string | null, observations, now);
  const latest = snapshots.at(-1) ?? null;
  const oldest = snapshots.at(0) ?? null;
  const latestLiquidity = latestPositive(snapshots, "liquidityUsd");
  const latestVolume = [...snapshots].reverse().map((snapshot) => snapshot.volume24hUsd).find((value) => value !== null && value >= 0) ?? null;
  const latestPrice = latestPositive(snapshots, "priceUsd");
  const latestWithTransactions = [...snapshots].reverse().find((snapshot) => snapshot.transactionActivity !== null);
  const latestTransaction = latestWithTransactions?.transactionActivity?.total ?? null;
  const latestTransactionBuys = latestWithTransactions?.transactionActivity?.buys ?? null;
  const latestTransactionSells = latestWithTransactions?.transactionActivity?.sells ?? null;

  const firstLiquidity = snapshots.find((snapshot) => snapshot.liquidityUsd !== null)?.liquidityUsd ?? null;
  const firstVolume = snapshots.find((snapshot) => snapshot.volume24hUsd !== null)?.volume24hUsd ?? null;
  const firstPrice = snapshots.find((snapshot) => snapshot.priceUsd !== null)?.priceUsd ?? null;
  const firstTransactions = snapshots.find((snapshot) => snapshot.transactionActivity !== null)?.transactionActivity?.total ?? null;

  const historicalChanges = {
    liquidityUsd: percentChange(firstLiquidity, latestLiquidity),
    volume24hUsd: percentChange(firstVolume, latestVolume ?? null),
    priceUsd: percentChange(firstPrice, latestPrice),
    transactionCount24h: percentChange(firstTransactions, latestTransaction),
    period: oldest && latest ? { from: oldest.observedAt, to: latest.observedAt } : null,
  };

  const missingFields: string[] = [];
  if (!snapshots.some((snapshot) => snapshot.liquidityUsd !== null)) missingFields.push("liquidity_usd");
  if (!snapshots.some((snapshot) => snapshot.volume24hUsd !== null)) missingFields.push("volume_24h_usd");
  if (!snapshots.some((snapshot) => snapshot.priceUsd !== null)) missingFields.push("price_usd");
  if (!snapshots.some((snapshot) => snapshot.transactionActivity !== null)) missingFields.push("transactions_24h.h24.buys/sells");

  const latestTimestamp = risk.latestObservationAt ? new Date(risk.latestObservationAt).getTime() : null;
  const ageDays = latestTimestamp ? Math.max(0, (now.getTime() - latestTimestamp) / 86_400_000) : null;

  const { data: auditRows, error: auditError } = await supabaseAdmin
    .from("pool_collection_run_pools")
    .select("outcome,observed_at,created_at")
    .eq("pool_id", pool.id)
    .eq("outcome", "observed")
    .not("observed_at", "is", null)
    .order("observed_at", { ascending: true })
    .limit(limit);

  if (auditError) throw new ResearchError(502, "Unable to retrieve survival evidence.");

  const auditObservations = ((auditRows ?? []) as Array<{ observed_at: string }>)
    .map((row) => row.observed_at)
    .filter((value) => Number.isFinite(new Date(value).getTime()));
  const uniqueAudit = [...new Set(auditObservations)].sort();
  const baselineAt = uniqueAudit.at(0) ?? null;
  const horizons = [7, 30, 90].map((days) => {
    if (!baselineAt) return { days, label: `${days}-day`, status: "pending" as const };
    const threshold = new Date(new Date(baselineAt).getTime() + days * 86_400_000);
    if (now.getTime() < threshold.getTime()) return { days, label: `${days}-day`, status: "pending" as const };
    const confirmed = uniqueAudit.some((timestamp) => new Date(timestamp).getTime() >= threshold.getTime());
    return { days, label: `${days}-day`, status: confirmed ? "confirmed" as const : "unresolved" as const };
  });

  const positiveSignals: string[] = [];
  const warningSignals: string[] = [];
  for (const dimension of risk.dimensions) {
    if (dimension.status === "available") {
      for (const reason of dimension.reasons) {
        if (/declined|below 5|very-low|low-liquidity|decline|high-volatility|exceeding/i.test(reason)) {
          warningSignals.push(`${dimension.label}: ${reason}`);
        } else {
          positiveSignals.push(`${dimension.label}: ${reason}`);
        }
      }
    }
  }

  const unresolvedQuestions: string[] = [];
  if (missingFields.length > 0) unresolvedQuestions.push(`The history does not contain observed values for: ${missingFields.join(", ")}.`);
  if (risk.category === "insufficient") unresolvedQuestions.push(`The existing risk engine says this pool's evidence is insufficient: ${risk.summary}`);
  if (snapshots.length < 2) unresolvedQuestions.push("A measurable historical trend cannot be established with fewer than two valid timestamped observations.");
  if (ageDays !== null && ageDays > 7) unresolvedQuestions.push("It is unclear whether the latest recorded market state remains representative because the evidence is stale.");
  unresolvedQuestions.push("Available market observations do not establish token legitimacy, smart-contract safety, or intent.");

  const suggestedInvestigations = [
    "Compare the newest snapshot with direct pool-detail data and verify the exact observed timestamps.",
    missingFields.length > 0 ? "Investigate why provider records omit the missing fields before relying on a market conclusion." : "Check whether the next collector run confirms the latest liquidity, volume, price, and activity values.",
    "Review pool account ownership and DEX metadata separately through the pool-detail RPC and provider evidence.",
  ];

  const limitations = [
    "This report uses stored Supabase observations; it is not a live market quote.",
    "Missing values remain missing and are not interpreted as zero or failure.",
    "The existing risk category is market/liquidity intelligence, not a smart-contract audit or investment recommendation.",
  ];

  return {
    success: true,
    generatedAt: now.toISOString(),
    pool: {
      id: String(pool.id),
      address,
      name: pool.pool_name as string | null,
      network: "solana",
      geckoPoolId: pool.gecko_pool_id as string | null,
      dexId: pool.dex_id as string | null,
      baseTokenId: pool.base_token_id as string | null,
      quoteTokenId: pool.quote_token_id as string | null,
      poolCreatedAt: pool.pool_created_at as string | null,
      firstSeenAt: String(pool.first_seen_at),
      lastSeenAt: pool.last_seen_at as string | null,
    },
    marketPicture: {
      latestLiquidityUsd: latestLiquidity,
      latestVolume24hUsd: latestVolume ?? null,
      latestPriceUsd: latestPrice,
      latestTransactions24h: latestTransaction,
      latestTransactionBuys: latestTransactionBuys,
      latestTransactionSells: latestTransactionSells,
      latestObservedAt: latest?.observedAt ?? null,
    },
    risk,
    methodology: POOL_RISK_METHODOLOGY,
    evidence: {
      observationCount: risk.observationCount,
      snapshotLimit: limit,
      snapshotsReturned: rows.length,
      oldestObservationAt: oldest?.observedAt ?? null,
      latestObservationAt: risk.latestObservationAt,
      missingFields,
      stale: ageDays !== null && ageDays > 7,
      ageDays,
    },
    historicalChanges,
    snapshots,
    survival: {
      status: !baselineAt ? "insufficient" : horizons.every((horizon) => horizon.status === "pending") ? "pending" : "eligible",
      baselineAt,
      observationCount: uniqueAudit.length,
      horizons,
    },
    positiveSignals,
    warningSignals,
    unresolvedQuestions,
    suggestedInvestigations,
    limitations,
  };
}
