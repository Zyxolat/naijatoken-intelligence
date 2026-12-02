import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";

type Snapshot = {
  pool_id: string;
  observed_at: string;
  liquidity_usd: number | string | null;
  volume_24h_usd: number | string | null;
};

function toNumber(value: number | string | null): number {
  if (value === null) return 0;

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function GET() {
  try {
    const [
      { count: totalPools, error: poolsError },
      { count: totalSnapshots, error: snapshotsError },
    ] = await Promise.all([
      supabaseAdmin
        .from("solana_pools")
        .select("id", { count: "exact", head: true }),

      supabaseAdmin
        .from("pool_snapshots")
        .select("id", { count: "exact", head: true }),
    ]);

    if (poolsError) {
      throw new Error(`Pool count failed: ${poolsError.message}`);
    }

    if (snapshotsError) {
      throw new Error(`Snapshot count failed: ${snapshotsError.message}`);
    }

    // Fetch observations newest first, in pages.
    const latestByPool = new Map<string, Snapshot>();
    const pageSize = 1000;

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabaseAdmin
        .from("pool_snapshots")
        .select("pool_id,observed_at,liquidity_usd,volume_24h_usd")
        .order("observed_at", { ascending: false })
        .range(offset, offset + pageSize - 1);

      if (error) {
        throw new Error(`Snapshot retrieval failed: ${error.message}`);
      }

      const page = (data ?? []) as Snapshot[];

      for (const snapshot of page) {
        if (!latestByPool.has(snapshot.pool_id)) {
          latestByPool.set(snapshot.pool_id, snapshot);
        }
      }

      if (page.length < pageSize) break;
    }

    let totalLiquidityUsd = 0;
    let totalVolume24hUsd = 0;
    let latestObservationAt: string | null = null;

    for (const snapshot of latestByPool.values()) {
      totalLiquidityUsd += toNumber(snapshot.liquidity_usd);
      totalVolume24hUsd += toNumber(snapshot.volume_24h_usd);

      if (
        !latestObservationAt ||
        snapshot.observed_at > latestObservationAt
      ) {
        latestObservationAt = snapshot.observed_at;
      }
    }

    return NextResponse.json({
      success: true,
      network: "solana",
      source: "Supabase pool observations",
      generatedAt: new Date().toISOString(),
      metrics: {
        totalTrackedPools: totalPools ?? 0,
        totalSnapshots: totalSnapshots ?? 0,
        poolsWithObservations: latestByPool.size,
        totalLiquidityUsd,
        totalVolume24hUsd,
        latestObservationAt,
      },
    });
  } catch (error) {
    console.error(
      "Analytics overview failed:",
      error instanceof Error ? error.message : "Unknown error"
    );

    return NextResponse.json(
      {
        success: false,
        error: "Unable to calculate analytics overview.",
      },
      { status: 502 }
    );
  }
}
