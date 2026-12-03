import { NextResponse } from "next/server";
import { connection } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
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
  transactions_24h: number | string | null;
};

export async function GET() {
  await connection();

  try {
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

    const poolsAssessed = pools.map((pool) =>
      assessPoolRisk(
        pool.id,
        pool.pool_address,
        pool.pool_name,
        observationsByPool.get(pool.id) ?? []
      )
    );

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
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
      .slice(0, 10);

    return NextResponse.json({
      success: true,
      source: "Supabase pool snapshots",
      generatedAt: new Date().toISOString(),
      summary: {
        trackedPools: pools.length,
        assessedPools: poolsAssessed.filter((pool) => pool.category !== "insufficient").length,
        insufficientPools: distribution.insufficient,
        distribution,
      },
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
