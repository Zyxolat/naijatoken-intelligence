import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";

type Snapshot = {
  pool_id: string;
  observed_at: string;
  liquidity_usd: number | string | null;
};

type HistoryPoint = {
  observedAt: string;
  totalLiquidityUsd: number;
  poolsObserved: number;
};

export async function GET() {
  try {
    const grouped = new Map<string, HistoryPoint>();
    const poolIdsByTimestamp = new Map<string, Set<string>>();
    const pageSize = 1000;

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabaseAdmin
        .from("pool_snapshots")
        .select("pool_id,observed_at,liquidity_usd")
        .order("observed_at", { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) {
        throw new Error(`Liquidity history retrieval failed: ${error.message}`);
      }

      const snapshots = (data ?? []) as Snapshot[];

      for (const snapshot of snapshots) {
        const key = snapshot.observed_at;
        const parsed =
          snapshot.liquidity_usd === null
            ? null
            : Number(snapshot.liquidity_usd);
        const safeLiquidity =
          Number.isFinite(parsed) && parsed !== null && parsed > 0
            ? parsed
            : null;

        if (safeLiquidity === null) continue;

        const poolIds = poolIdsByTimestamp.get(key) ?? new Set<string>();
        if (poolIds.has(snapshot.pool_id)) continue;
        poolIds.add(snapshot.pool_id);
        poolIdsByTimestamp.set(key, poolIds);

        const existing = grouped.get(key);

        if (existing) {
          existing.totalLiquidityUsd += safeLiquidity;
          existing.poolsObserved += 1;
        } else {
          grouped.set(key, {
            observedAt: key,
            totalLiquidityUsd: safeLiquidity,
            poolsObserved: 1,
          });
        }
      }

      if (snapshots.length < pageSize) break;
    }

    const history = Array.from(grouped.values()).sort(
      (a, b) =>
        new Date(a.observedAt).getTime() -
        new Date(b.observedAt).getTime()
    );

    return NextResponse.json({
      success: true,
      source: "Supabase pool snapshots",
      points: history.length,
      history,
    });
  } catch (error) {
    console.error(
      "Liquidity history failed:",
      error instanceof Error ? error.message : "Unknown error"
    );

    return NextResponse.json(
      {
        success: false,
        error: "Unable to retrieve liquidity history.",
      },
      { status: 502 }
    );
  }
}
