import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { assessPoolRisk } from "@/lib/risk/pool-risk";
import { filterPoolsByQuery } from "@/lib/pool-search";
import { addPoolSnapshot, type PoolSnapshotHistory, type PoolSnapshotRow } from "@/lib/pool-snapshots";

function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const search = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const lookupOnly = url.searchParams.get("lookup") === "1";
  const risk = url.searchParams.get("risk") ?? "all";
  const sort = url.searchParams.get("sort") ?? "liquidity";
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get("pageSize") ?? 20) || 20));

  if (lookupOnly && !search) {
    return NextResponse.json({ success: true, pools: [] });
  }

  try {
    const pools: Array<{ id: string; pool_address: string; pool_name: string | null }> = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabaseAdmin
        .from("solana_pools")
        .select("id,pool_address,pool_name")
        .eq("network", "solana")
        .order("pool_address")
        .range(offset, offset + 999);
      if (error) throw new Error(error.message);
      const pageRows = (data ?? []) as typeof pools;
      pools.push(...pageRows);
      if (pageRows.length < 1000) break;
    }

    if (lookupOnly) {
      const matches = filterPoolsByQuery(
        pools.map((pool) => ({ address: pool.pool_address, name: pool.pool_name })),
        search
      );
      return NextResponse.json({ success: true, pools: matches.slice(0, pageSize) });
    }

    const snapshotHistories = new Map<string, PoolSnapshotHistory>();
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabaseAdmin
        .from("pool_snapshots")
        .select("pool_id,observed_at,price_usd,price_change_24h,volume_24h_usd,liquidity_usd,transactions_24h")
        .order("observed_at", { ascending: true })
        .range(offset, offset + 999);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as PoolSnapshotRow[];
      for (const row of rows) {
        addPoolSnapshot(snapshotHistories, row);
      }
      if (rows.length < 1000) break;
    }

    const rows = pools.map((pool) => {
      const poolHistory = snapshotHistories.get(pool.id);
      const history = poolHistory?.observations ?? [];
      const assessment = assessPoolRisk(
        pool.id,
        pool.pool_address,
        pool.pool_name,
        history
      );
      const latest = history.at(-1);
      return {
        id: pool.id,
        address: pool.pool_address,
        name: pool.pool_name,
        priceUsd: numberValue(latest?.priceUsd),
        priceChange24h: poolHistory?.latestPriceChange24h ?? null,
        volume24hUsd: numberValue(latest?.volume24hUsd),
        liquidityUsd: numberValue(latest?.liquidityUsd),
        latestObservationAt: assessment.latestObservationAt,
        observationCount: assessment.observationCount,
        riskCategory: assessment.category,
        riskScore: assessment.score,
      };
    });

    const filtered = filterPoolsByQuery(rows, search).filter((row) => {
      const riskMatch = risk === "all" || row.riskCategory === risk;
      return riskMatch;
    });

    filtered.sort((a, b) => {
      if (sort === "volume") return (b.volume24hUsd ?? -1) - (a.volume24hUsd ?? -1);
      if (sort === "risk") return (b.riskScore ?? -1) - (a.riskScore ?? -1);
      if (sort === "freshness") return (b.latestObservationAt ?? "").localeCompare(a.latestObservationAt ?? "");
      if (sort === "price-change") return (b.priceChange24h ?? -1) - (a.priceChange24h ?? -1);
      return (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1);
    });

    const total = filtered.length;
    const start = (page - 1) * pageSize;
    return NextResponse.json({ success: true, source: "Supabase pool observations", page, pageSize, total, hasMore: start + pageSize < total, pools: filtered.slice(start, start + pageSize) });
  } catch (error) {
    console.error("Pool discovery failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ success: false, error: "Unable to retrieve tracked pools." }, { status: 502 });
  }
}
