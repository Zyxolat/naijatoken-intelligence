
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getCoinGeckoData } from "@/lib/coingecko/client";
import { supabaseAdmin } from "@/lib/supabase/server";

type JsonObject = Record<string, unknown>;

type StoredPool = {
  id: string;
  pool_address: string;
};

function asObject(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : {};
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function relationshipId(
  relationships: JsonObject,
  name: string
): string | null {
  const relationship = asObject(relationships[name]);
  const data = asObject(relationship.data);
  return asText(data.id);
}

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const supplied = request.headers.get("authorization");

  if (!secret || !supplied) return false;

  const expectedBuffer = Buffer.from(`Bearer ${secret}`);
  const suppliedBuffer = Buffer.from(supplied);

  return (
    expectedBuffer.length === suppliedBuffer.length &&
    timingSafeEqual(expectedBuffer, suppliedBuffer)
  );
}

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];

  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size));
  }

  return result;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json(
      { success: false, error: "Unauthorized." },
      { status: 401 }
    );
  }

  const startedAt = new Date().toISOString();

  // Create an audit record before beginning collection.
  const { data: run, error: runError } = await supabaseAdmin
    .from("pool_collection_runs")
    .insert({
      source: "coingecko_geckoterminal",
      network: "solana",
      started_at: startedAt,
      status: "running",
    })
    .select("id")
    .single();

  if (runError || !run) {
    console.error("Could not create collection run:", runError?.message);

    return NextResponse.json(
      { success: false, error: "Could not create collection audit record." },
      { status: 502 }
    );
  }

  const runId = run.id;

  try {
    // 1. Discover newly created Solana pools.
    const discovery = await getCoinGeckoData(
      "/onchain/networks/solana/new_pools?include=base_token%2Cdex&page=1"
    );

    const records = discovery.data.flatMap((item) => {
      const pool = asObject(item);
      const attributes = asObject(pool.attributes);
      const relationships = asObject(pool.relationships);
      const address = asText(attributes.address);

      if (!address) return [];

      return [{
        network: "solana",
        pool_address: address,
        gecko_pool_id: asText(pool.id),
        pool_name: asText(attributes.name),
        base_token_id: relationshipId(relationships, "base_token"),
        quote_token_id: relationshipId(relationships, "quote_token"),
        dex_id: relationshipId(relationships, "dex"),
        pool_created_at: asText(attributes.pool_created_at),
        updated_at: startedAt,
      }];
    });

    // 2. Store discovered pools. Discovery alone does not mean observed.
    if (records.length > 0) {
      const { error } = await supabaseAdmin
        .from("solana_pools")
        .upsert(records, {
          onConflict: "network,pool_address",
        });

      if (error) {
        throw new Error(`Pool storage failed: ${error.message}`);
      }
    }

    // 3. Retrieve every stored pool.
    const allPools: StoredPool[] = [];
    const pageSize = 1000;

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabaseAdmin
        .from("solana_pools")
        .select("id,pool_address")
        .order("id")
        .range(offset, offset + pageSize - 1);

      if (error) {
        throw new Error(`Pool retrieval failed: ${error.message}`);
      }

      const page = (data ?? []) as StoredPool[];
      allPools.push(...page);

      if (page.length < pageSize) break;
    }

    let snapshotCount = 0;
    let batchNumber = 0;

    // 4. Record and refresh every pool in batches.
    for (const batch of chunks(allPools, 50)) {
      batchNumber++;

      const poolIds = batch.map((pool) => pool.id);
      const poolIdsByAddress = new Map(
        batch.map((pool) => [pool.pool_address, pool.id])
      );

      // Initially unknown. Only a successful API response can change this.
      const { error: auditInsertError } = await supabaseAdmin
        .from("pool_collection_run_pools")
        .insert(
          batch.map((pool) => ({
            run_id: runId,
            pool_id: pool.id,
            batch_number: batchNumber,
            outcome: "unknown",
          }))
        );

      if (auditInsertError) {
        throw new Error(
          `Audit pool registration failed: ${auditInsertError.message}`
        );
      }

      try {
        const addresses = batch.map((pool) => pool.pool_address);

        const path =
          `/onchain/networks/solana/pools/multi/${addresses.join(",")}` +
          "?include=base_token%2Cdex";

        const result = await getCoinGeckoData(path);
        const observedAt = new Date().toISOString();

        const snapshotsByPoolId = new Map<
          string,
          Record<string, unknown>
        >();

        for (const item of result.data) {
          const pool = asObject(item);
          const attributes = asObject(pool.attributes);
          const address = asText(attributes.address);

          if (!address) continue;

          const poolId = poolIdsByAddress.get(address);
          if (!poolId) continue;

          const priceChange = asObject(
            attributes.price_change_percentage
          );
          const volume = asObject(attributes.volume_usd);

          snapshotsByPoolId.set(poolId, {
            pool_id: poolId,
            observed_at: observedAt,
            price_usd: asNumber(attributes.base_token_price_usd),
            price_change_24h: asNumber(priceChange.h24),
            volume_24h_usd: asNumber(volume.h24),
            liquidity_usd: asNumber(attributes.reserve_in_usd),
            transactions_24h: attributes.transactions ?? null,
            raw_data: item,
          });
        }

        const snapshots = Array.from(snapshotsByPoolId.values());
        const observedIds = Array.from(snapshotsByPoolId.keys());
        const observedSet = new Set(observedIds);

        const notReturnedIds = poolIds.filter(
          (poolId) => !observedSet.has(poolId)
        );

        // Store snapshots before marking pools as observed.
        if (snapshots.length > 0) {
          const { data: insertedSnapshots, error } = await supabaseAdmin
            .from("pool_snapshots")
            .upsert(snapshots, {
              onConflict: "pool_id,observed_at",
              ignoreDuplicates: true,
            })
            .select("pool_id");

          if (error) {
            throw new Error(`Snapshot storage failed: ${error.message}`);
          }

          snapshotCount += insertedSnapshots?.length ?? 0;
        }

        // 5. Mark pools confirmed by the successful API response.
        if (observedIds.length > 0) {
          const { error } = await supabaseAdmin
            .from("pool_collection_run_pools")
            .update({
              outcome: "observed",
              observed_at: observedAt,
              error_message: null,
            })
            .eq("run_id", runId)
            .in("pool_id", observedIds);

          if (error) {
            throw new Error(`Observed audit update failed: ${error.message}`);
          }

          // last_seen_at now means a successfully stored observation.
          const { error: poolUpdateError } = await supabaseAdmin
            .from("solana_pools")
            .update({
              last_seen_at: observedAt,
              updated_at: observedAt,
            })
            .in("id", observedIds);

          if (poolUpdateError) {
            console.error(
              "Pool last_seen_at update failed:",
              poolUpdateError.message
            );
          }
        }

        // A successful response that omitted a requested pool is
        // recorded as not_returned, not as confirmed inactive.
        if (notReturnedIds.length > 0) {
          const { error } = await supabaseAdmin
            .from("pool_collection_run_pools")
            .update({
              outcome: "not_returned",
              error_message: null,
            })
            .eq("run_id", runId)
            .in("pool_id", notReturnedIds);

          if (error) {
            throw new Error(
              `Not-returned audit update failed: ${error.message}`
            );
          }
        }
      } catch (batchError) {
        // Keep unconfirmed records unknown. Never call a failed request
        // evidence of pool inactivity.
        const message = errorMessage(batchError);

        console.error(`Collection batch ${batchNumber} failed:`, message);

        const { error } = await supabaseAdmin
          .from("pool_collection_run_pools")
          .update({ error_message: message })
          .eq("run_id", runId)
          .in("pool_id", poolIds)
          .eq("outcome", "unknown");

        if (error) {
          throw new Error(`Failed to record batch error: ${error.message}`);
        }
      }
    }

    // 6. Calculate final counts from persisted audit records.
    const { data: auditRows, error: auditReadError } = await supabaseAdmin
      .from("pool_collection_run_pools")
      .select("outcome")
      .eq("run_id", runId);

    if (auditReadError) {
      throw new Error(`Audit summary failed: ${auditReadError.message}`);
    }

    const outcomes = auditRows ?? [];

    const observedCount = outcomes.filter(
      (row) => row.outcome === "observed"
    ).length;

    const notReturnedCount = outcomes.filter(
      (row) => row.outcome === "not_returned"
    ).length;

    const unknownCount = outcomes.filter(
      (row) => row.outcome === "unknown"
    ).length;

    const requestedCount = outcomes.length;

    const status =
      unknownCount === 0
        ? "completed"
        : observedCount > 0
          ? "partial"
          : "failed";

    const completedAt = new Date().toISOString();

    const { error: finalUpdateError } = await supabaseAdmin
      .from("pool_collection_runs")
      .update({
        completed_at: completedAt,
        status,
        discovered_count: records.length,
        requested_count: requestedCount,
        observed_count: observedCount,
        not_returned_count: notReturnedCount,
        unknown_count: unknownCount,
      })
      .eq("id", runId);

    if (finalUpdateError) {
      throw new Error(
        `Collection run finalization failed: ${finalUpdateError.message}`
      );
    }

    return NextResponse.json({
      success: true,
      runId,
      network: "solana",
      source: "CoinGecko / GeckoTerminal",
      status,
      discovered: records.length,
      totalStoredPools: allPools.length,
      requested: requestedCount,
      observed: observedCount,
      notReturned: notReturnedCount,
      unknown: unknownCount,
      snapshots: snapshotCount,
      collectedAt: completedAt,
    });
  } catch (error) {
    const message = errorMessage(error);

    console.error("Pool collection failed:", message);

    const { error: runUpdateError } = await supabaseAdmin
      .from("pool_collection_runs")
      .update({
        completed_at: new Date().toISOString(),
        status: "failed",
        error_message: message,
      })
      .eq("id", runId);

    if (runUpdateError) {
      console.error("Could not record failed collection run:", runUpdateError.message);
    }

    return NextResponse.json(
      {
        success: false,
        runId,
        error: "Pool collection failed.",
      },
      { status: 502 }
    );
  }
}


// Vercel Cron invokes scheduled routes with GET.
export async function GET(request: Request) {
  return POST(request);
}
