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
        const existing = grouped.get(key);

        const liquidity = Number(snapshot.liquidity_usd ?? 0);
        const safeLiquidity = Number.isFinite(liquidity) ? liquidity : 0;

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
