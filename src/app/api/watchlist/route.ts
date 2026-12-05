import { NextResponse } from "next/server";
import { isValidSolanaPoolAddress } from "@/lib/pool-address";
import { supabaseAdmin } from "@/lib/supabase/server";
import { assessPoolRisk, type PoolObservation } from "@/lib/risk/pool-risk";
import { compareLatestValues, isObservationFresh } from "@/lib/watchlist/watchlist-metrics";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const addresses = [...new Set((url.searchParams.get("addresses") ?? "")
    .split(",")
    .map((address) => address.trim())
    .filter((address) => isValidSolanaPoolAddress(address))
  )].slice(0, 100);

  if (addresses.length === 0) {
    return NextResponse.json({ success: true, entries: [], generatedAt: new Date().toISOString(), source: "Supabase pool observations" }, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    const { data: pools, error: poolError } = await supabaseAdmin
      .from("solana_pools")
      .select("id,pool_address,pool_name,dex_id,base_token_id,quote_token_id")
      .eq("network", "solana")
      .in("pool_address", addresses);

    if (poolError) throw poolError;

    const rows = (pools ?? []) as Array<{ id: string; pool_address: string; pool_name: string | null; dex_id: string | null }>;

    if (rows.length === 0) {
      const entries = addresses.map((address) => ({
        address,
        name: null,
        dexId: null,
        latestLiquidityUsd: null,
        latestVolume24hUsd: null,
        latestPriceUsd: null,
        latestObservedAt: null,
        observationCount: 0,
        riskCategory: "insufficient" as const,
        riskScore: null,
        previousRiskCategory: null,
        riskCategoryChanged: false,
        fresh: false,
        stale: false,
        liquidityChange: { status: "missing", previousValue: null, currentValue: null, previousAt: null, currentAt: null, absoluteDifference: null, percentageDifference: null, summary: "No comparable liquidity observations are available." },
        volumeChange: { status: "missing", previousValue: null, currentValue: null, previousAt: null, currentAt: null, absoluteDifference: null, percentageDifference: null, summary: "No comparable 24h volume observations are available." },
        priceChange: { status: "missing", previousValue: null, currentValue: null, previousAt: null, currentAt: null, absoluteDifference: null, percentageDifference: null, summary: "No comparable price observations are available." },
        transactionChange: { status: "missing", previousValue: null, currentValue: null, previousAt: null, currentAt: null, absoluteDifference: null, percentageDifference: null, summary: "No comparable transaction observations are available." },
        previousRiskScore: null,
      }));
      return NextResponse.json({ success: true, entries, generatedAt: new Date().toISOString(), source: "Supabase pool observations" }, { headers: { "Cache-Control": "no-store" } });
    }

    const snapshotsByPool = new Map<string, Array<{ poolId: string; observedAt: string; priceUsd: number | string | null; volume24hUsd: number | string | null; liquidityUsd: number | string | null; transactions24h: unknown }>>();

    for (let offset = 0; offset < rows.length; offset += 500) {
      const batch = rows.slice(offset, offset + 500);
      const { data, error } = await supabaseAdmin
        .from("pool_snapshots")
        .select("pool_id,observed_at,price_usd,volume_24h_usd,liquidity_usd,transactions_24h")
        .in("pool_id", batch.map((pool) => pool.id))
        .order("observed_at", { ascending: true })
        .limit(5000);
      if (error) throw error;
      for (const snapshot of (data ?? []) as Array<{ pool_id: string; observed_at: string; price_usd: number | string | null; volume_24h_usd: number | string | null; liquidity_usd: number | string | null; transactions_24h: unknown }>) {
        const list = snapshotsByPool.get(snapshot.pool_id) ?? [];
        list.push({ poolId: snapshot.pool_id, observedAt: snapshot.observed_at, priceUsd: snapshot.price_usd, volume24hUsd: snapshot.volume_24h_usd, liquidityUsd: snapshot.liquidity_usd, transactions24h: snapshot.transactions_24h });
        snapshotsByPool.set(snapshot.pool_id, list);
      }
    }

    const now = new Date();
    const entries = rows.map((pool) => {
      const snapshots = snapshotsByPool.get(pool.id) ?? [];
      const observations: PoolObservation[] = snapshots.map((snapshot) => ({ observedAt: snapshot.observedAt, priceUsd: snapshot.priceUsd, volume24hUsd: snapshot.volume24hUsd, liquidityUsd: snapshot.liquidityUsd, transactions24h: snapshot.transactions24h }));
      const risk = assessPoolRisk(pool.id, pool.pool_address, pool.pool_name, observations, now);
      const ordered = [...snapshots].sort((a, b) => new Date(a.observedAt).getTime() - new Date(b.observedAt).getTime());
      const latest = ordered.at(-1) ?? null;
      const numberValue = (value: unknown) => value === null || value === undefined || value === "" ? null : (Number.isFinite(Number(value)) ? Number(value) : null);
      const liquidity = latest ? numberValue(latest.liquidityUsd) : null;
      const volume = latest ? numberValue(latest.volume24hUsd) : null;
      const price = latest ? numberValue(latest.priceUsd) : null;
      const watchSnapshots = snapshots.map((snapshot) => ({ observedAt: snapshot.observedAt, priceUsd: snapshot.priceUsd, volume24hUsd: snapshot.volume24hUsd, liquidityUsd: snapshot.liquidityUsd, transactions24h: snapshot.transactions24h }));
      const latestTimestamp = risk.latestObservationAt;
      const latestSnapshotIndex = ordered.length - 1;
      const previousRisk = latestSnapshotIndex > 0
        ? assessPoolRisk(
            pool.id,
            pool.pool_address,
            pool.pool_name,
            ordered.slice(0, latestSnapshotIndex).map((snapshot) => ({
              observedAt: snapshot.observedAt,
              priceUsd: snapshot.priceUsd,
              volume24hUsd: snapshot.volume24hUsd,
              liquidityUsd: snapshot.liquidityUsd,
              transactions24h: snapshot.transactions24h,
            })),
            now
          )
        : null;

      return {
        address: pool.pool_address,
        name: pool.pool_name,
        dexId: pool.dex_id,
        latestLiquidityUsd: liquidity !== null && liquidity > 0 ? liquidity : null,
        latestVolume24hUsd: volume,
        latestPriceUsd: price !== null && price > 0 ? price : null,
        latestObservedAt: latestTimestamp,
        observationCount: risk.observationCount,
        riskCategory: risk.category,
        riskScore: risk.score,
        previousRiskCategory: previousRisk?.category ?? null,
        riskCategoryChanged: previousRisk !== null && previousRisk.category !== risk.category,
        fresh: isObservationFresh(latestTimestamp, now),
        stale: latestTimestamp !== null && !isObservationFresh(latestTimestamp, now),
        liquidityChange: compareLatestValues(watchSnapshots, "liquidity", "Liquidity"),
        volumeChange: compareLatestValues(watchSnapshots, "volume", "24h volume"),
        priceChange: compareLatestValues(watchSnapshots, "price", "Price"),
        transactionChange: compareLatestValues(watchSnapshots, "transactions", "Transaction activity"),
        previousRiskScore: previousRisk?.score ?? null,
      };
    });

    return NextResponse.json({ success: true, entries, generatedAt: now.toISOString(), source: "Supabase pool observations" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Watchlist metrics failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ success: false, error: "Unable to retrieve watchlist market observations." }, { status: 502 });
  }
}
