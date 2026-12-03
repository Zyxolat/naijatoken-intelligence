import { NextResponse } from "next/server";
import { getCoinGeckoData } from "@/lib/coingecko/client";
import { supabaseAdmin } from "@/lib/supabase/server";
import { assessPoolRisk, type PoolObservation } from "@/lib/risk/pool-risk";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

function validSolanaAddress(address: string) {
  return address.length >= 32 && address.length <= 44 && BASE58.test(address);
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ poolAddress: string }> }
) {
  const { poolAddress } = await context.params;

  if (!validSolanaAddress(poolAddress)) {
    return NextResponse.json(
      { success: false, error: "Invalid Solana pool address." },
      { status: 400 }
    );
  }

  try {
    const { data: pool, error: poolError } = await supabaseAdmin
      .from("solana_pools")
      .select("id,network,pool_address,gecko_pool_id,pool_name,dex_id,pool_created_at,first_seen_at,last_seen_at,updated_at")
      .eq("network", "solana")
      .eq("pool_address", poolAddress)
      .maybeSingle();

    if (poolError) throw new Error(`Pool lookup failed: ${poolError.message}`);

    if (!pool) {
      return NextResponse.json(
        { success: false, error: "Pool not found in tracked Solana pool data." },
        { status: 404 }
      );
    }

    const snapshots: Array<Record<string, unknown>> = [];
    const pageSize = 1000;

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabaseAdmin
        .from("pool_snapshots")
        .select("observed_at,price_usd,price_change_24h,volume_24h_usd,liquidity_usd,transactions_24h,raw_data")
        .eq("pool_id", pool.id)
        .order("observed_at", { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) throw new Error(`Snapshot retrieval failed: ${error.message}`);
      const page = (data ?? []) as Array<Record<string, unknown>>;
      snapshots.push(...page);
      if (page.length < pageSize) break;
    }

    const observations: PoolObservation[] = snapshots.map((snapshot) => ({
      observedAt: String(snapshot.observed_at),
      priceUsd: snapshot.price_usd as number | string | null,
      volume24hUsd: snapshot.volume_24h_usd as number | string | null,
      liquidityUsd: snapshot.liquidity_usd as number | string | null,
      transactions24h: snapshot.transactions_24h,
    }));

    const risk = assessPoolRisk(
      pool.pool_address as string,
      pool.pool_name as string | null,
      observations
    );

    let live: Record<string, unknown> | null = null;
    let liveError: string | null = null;

    try {
      const result = await getCoinGeckoData(
        `/onchain/networks/solana/pools/multi/${encodeURIComponent(poolAddress)}?include=base_token%2Cdex`
      );
      const item = result.data.find((entry) => {
        const attributes = asObject(asObject(entry).attributes);
        return attributes.address === poolAddress;
      });

      if (item) {
        const record = asObject(item);
        const attributes = asObject(record.attributes);
        const priceChange = asObject(attributes.price_change_percentage);
        const volume = asObject(attributes.volume_usd);
        live = {
          fetchedAt: new Date().toISOString(),
          name: typeof attributes.name === "string" ? attributes.name : null,
          priceUsd: asNumber(attributes.base_token_price_usd),
          priceChange24h: asNumber(priceChange.h24),
          volume24hUsd: asNumber(volume.h24),
          liquidityUsd: asNumber(attributes.reserve_in_usd),
          poolCreatedAt: typeof attributes.pool_created_at === "string" ? attributes.pool_created_at : null,
          transactions24h: attributes.transactions ?? null,
        };
      }
    } catch (error) {
      liveError = error instanceof Error ? error.message : "Live provider data unavailable.";
    }

    return NextResponse.json({
      success: true,
      network: "solana",
      pool,
      observations: snapshots,
      latestObservation: snapshots.at(-1) ?? null,
      risk,
      live,
      liveError,
      source: "CoinGecko / GeckoTerminal live data; Supabase stored observations",
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Pool detail failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { success: false, error: "Unable to load pool intelligence." },
      { status: 502 }
    );
  }
}
