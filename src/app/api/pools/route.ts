import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { assessPoolRisk, type PoolObservation } from "@/lib/risk/pool-risk";

function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const search = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const risk = url.searchParams.get("risk") ?? "all";
  const sort = url.searchParams.get("sort") ?? "liquidity";
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get("pageSize") ?? 20) || 20));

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

    const observations = new Map<string, PoolObservation[]>();
    const latestPriceChange = new Map<string, number | null>();
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabaseAdmin
        .from("pool_snapshots")
        .select("pool_id,observed_at,price_usd,price_change_24h,volume_24h_usd,liquidity_usd,transactions_24h")
        .order("observed_at", { ascending: true })
        .range(offset, offset + 999);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Array<{ pool_id: string; observed_at: string; price_usd: number | string | null; price_change_24h: number | string | null; volume_24h_usd: number | string | null; liquidity_usd: number | string | null; transactions_24h: unknown }>;
      for (const row of rows) {
        const existing = observations.get(row.pool_id) ?? [];
        existing.push({ observedAt: row.observed_at, priceUsd: row.price_usd, volume24hUsd: row.volume_24h_usd, liquidityUsd: row.liquidity_usd, transactions24h: row.transactions_24h });
        latestPriceChange.set(row.pool_id, numberValue(row.price_change_24h));
      }
      if (rows.length < 1000) break;
    }

    const rows = pools.map((pool) => {
      const history = observations.get(pool.id) ?? [];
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
        priceChange24h: latestPriceChange.get(pool.id) ?? null,
        volume24hUsd: numberValue(latest?.volume24hUsd),
        liquidityUsd: numberValue(latest?.liquidityUsd),
        latestObservationAt: assessment.latestObservationAt,
        observationCount: assessment.observationCount,
        riskCategory: assessment.category,
        riskScore: assessment.score,
      };
    });

    const filtered = rows.filter((row) => {
      const textMatch = !search || row.address.toLowerCase().includes(search) || (row.name ?? "").toLowerCase().includes(search);
      const riskMatch = risk === "all" || row.riskCategory === risk;
      return textMatch && riskMatch;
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
