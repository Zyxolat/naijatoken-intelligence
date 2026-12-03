import { NextResponse } from "next/server";
import { connection } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import {
  buildCollectionFreshness,
  type CollectionRunSummary,
} from "@/lib/risk/collection-freshness";
import {
  assessPoolRisk,
  POOL_RISK_METHODOLOGY,
  type PoolObservation,
  type RiskCategory,
} from "@/lib/risk/pool-risk";

type PoolRow = {
  id: string;
  pool_address: string;
  pool_name: string | null;
};

type SnapshotRow = {
  pool_id: string;
  observed_at: string;
  price_usd: number | string | null;
  volume_24h_usd: number | string | null;
  liquidity_usd: number | string | null;
  transactions_24h: unknown;
};

type CollectionRunRow = {
  started_at: string;
  completed_at: string | null;
  status: CollectionRunSummary["status"];
  observed_count: number;
  not_returned_count: number;
  unknown_count: number;
  error_message: string | null;
};

function toCollectionRun(row: CollectionRunRow | null): CollectionRunSummary | null {
  if (!row) return null;
  return {
    startedAt: row.started_at,
    completedAt: row.completed_at,
    status: row.status,
    observedCount: row.observed_count,
    notReturnedCount: row.not_returned_count,
    unknownCount: row.unknown_count,
    errorMessage: row.error_message,
  };
}

export async function GET() {
  await connection();

  try {
    const [latestRunResult, latestSuccessfulRunResult] = await Promise.all([
      supabaseAdmin
        .from("pool_collection_runs")
        .select("started_at,completed_at,status,observed_count,not_returned_count,unknown_count,error_message")
        .eq("network", "solana")
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("pool_collection_runs")
        .select("started_at,completed_at,status,observed_count,not_returned_count,unknown_count,error_message")
        .eq("network", "solana")
        .gt("observed_count", 0)
        .in("status", ["completed", "partial"])
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (latestRunResult.error) throw new Error(`Latest collection run retrieval failed: ${latestRunResult.error.message}`);
    if (latestSuccessfulRunResult.error) throw new Error(`Successful collection retrieval failed: ${latestSuccessfulRunResult.error.message}`);

    const pools: PoolRow[] = [];
    const observationsByPool = new Map<string, PoolObservation[]>();
    const pageSize = 1000;

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabaseAdmin
        .from("solana_pools")
        .select("id,pool_address,pool_name")
        .eq("network", "solana")
        .order("id")
        .range(offset, offset + pageSize - 1);

      if (error) throw new Error(`Pool retrieval failed: ${error.message}`);
      const page = (data ?? []) as PoolRow[];
      pools.push(...page);
      if (page.length < pageSize) break;
    }

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabaseAdmin
        .from("pool_snapshots")
        .select("pool_id,observed_at,price_usd,volume_24h_usd,liquidity_usd,transactions_24h")
        .order("observed_at", { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) throw new Error(`Snapshot retrieval failed: ${error.message}`);
      const page = (data ?? []) as SnapshotRow[];

      for (const snapshot of page) {
        const observations = observationsByPool.get(snapshot.pool_id) ?? [];
        observations.push({
          observedAt: snapshot.observed_at,
          priceUsd: snapshot.price_usd,
          volume24hUsd: snapshot.volume_24h_usd,
          liquidityUsd: snapshot.liquidity_usd,
          transactions24h: snapshot.transactions_24h,
        });
        observationsByPool.set(snapshot.pool_id, observations);
      }

      if (page.length < pageSize) break;
    }

    const poolsByAddress = new Map(pools.map((pool) => [pool.pool_address, pool]));
    const poolsAssessed = [...poolsByAddress.values()].map((pool) =>
      assessPoolRisk(
        pool.pool_address,
        pool.pool_name,
        observationsByPool.get(pool.id) ?? []
      )
    ).sort((a, b) => a.poolAddress.localeCompare(b.poolAddress));

    const distribution: Record<RiskCategory, number> = {
      low: 0,
      moderate: 0,
      high: 0,
      insufficient: 0,
    };

    for (const assessment of poolsAssessed) {
      distribution[assessment.category]++;
    }

    const highestRiskPools = poolsAssessed
      .filter((assessment) => assessment.score !== null)
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.poolAddress.localeCompare(b.poolAddress))
      .slice(0, 10);

    const latestSnapshotAt = poolsAssessed
      .map((pool) => pool.latestObservationAt)
      .filter((timestamp): timestamp is string => timestamp !== null)
      .sort()
      .at(-1) ?? null;
    const freshness = buildCollectionFreshness({
      latestSnapshotAt,
      latestRun: toCollectionRun(latestRunResult.data as CollectionRunRow | null),
      latestSuccessfulRun: toCollectionRun(latestSuccessfulRunResult.data as CollectionRunRow | null),
      stalePoolCount: poolsAssessed.filter((pool) => pool.freshness === "stale").length,
      insufficientPoolCount: distribution.insufficient,
    });

    return NextResponse.json({
      success: true,
      source: "Supabase pool snapshots",
      generatedAt: new Date().toISOString(),
      summary: {
        trackedPools: poolsByAddress.size,
        assessedPools: poolsAssessed.filter((pool) => pool.category !== "insufficient").length,
        insufficientPools: distribution.insufficient,
        stalePools: freshness.stalePoolCount,
        distribution,
      },
      freshness,
      highestRiskPools,
      pools: poolsAssessed,
      methodology: POOL_RISK_METHODOLOGY,
      limitations: [
        "Market-risk evidence may be incomplete when collection runs fail or providers omit pools.",
        "Not returned and unknown audit outcomes are not used as pool-risk evidence.",
        "A low score does not establish token, contract, wallet, or protocol safety.",
      ],
    });
  } catch (error) {
    console.error(
      "Pool risk analytics failed:",
      error instanceof Error ? error.message : "Unknown error"
    );

    return NextResponse.json(
      { success: false, error: "Unable to calculate pool risk intelligence." },
      { status: 502 }
    );
  }
}
