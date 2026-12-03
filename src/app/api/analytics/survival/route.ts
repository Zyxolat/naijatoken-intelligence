import { NextResponse } from "next/server";
import { calculateSurvivalCohort } from "@/lib/risk/survival-cohort";
import { supabaseAdmin } from "@/lib/supabase/server";

type AuditRecord = {
  pool_id: string;
  outcome: "observed" | "not_returned" | "unknown";
  observed_at: string | null;
};

type PoolHistory = {
  firstObservedAt: string;
  observations: string[];
};

const COHORTS = [
  { days: 7, label: "7-day" },
  { days: 30, label: "30-day" },
  { days: 90, label: "90-day" },
];

export async function GET() {
  try {
    const [
      { count: totalRuns, error: runsError },
      { data: latestRun, error: latestRunError },
    ] = await Promise.all([
      supabaseAdmin
        .from("pool_collection_runs")
        .select("id", { count: "exact", head: true }),

      supabaseAdmin
        .from("pool_collection_runs")
        .select("started_at,status,requested_count,observed_count")
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (runsError) throw new Error(runsError.message);
    if (latestRunError) throw new Error(latestRunError.message);

    const historyByPool = new Map<string, PoolHistory>();
    const pageSize = 1000;

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabaseAdmin
        .from("pool_collection_run_pools")
        .select("pool_id,outcome,observed_at")
        .order("created_at", { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) throw new Error(error.message);

      const records = (data ?? []) as AuditRecord[];

      for (const record of records) {
        if (record.outcome !== "observed" || !record.observed_at) {
          continue;
        }

        const existing = historyByPool.get(record.pool_id);

        if (!existing) {
          historyByPool.set(record.pool_id, {
            firstObservedAt: record.observed_at,
            observations: [record.observed_at],
          });
        } else {
          existing.observations.push(record.observed_at);
        }
      }

      if (records.length < pageSize) break;
    }

    const cohorts = COHORTS.map(({ days, label }) => {
      const result = calculateSurvivalCohort(historyByPool, days, new Date());
      return {
        label,
        days,
        status: result.eligiblePools === 0 ? "pending" : "evaluating",
        ...result,
      };
    });

    return NextResponse.json({
      success: true,
      source: "Supabase collection audit",
      generatedAt: new Date().toISOString(),
      summary: {
        collectionRuns: totalRuns ?? 0,
        baselinePools: historyByPool.size,
        latestCollection: latestRun ?? null,
      },
      cohorts,
      methodology: {
        metric: "confirmed_reobservation",
        description:
          "A pool is re-observed when a successful observation exists at or after its cohort horizon from its first observation.",
        missingObservations:
          "Not returned and unknown outcomes are unresolved, not proof of inactivity or death.",
      },
    });
  } catch (error) {
    console.error(
      "Survival analytics failed:",
      error instanceof Error ? error.message : "Unknown error"
    );

    return NextResponse.json(
      {
        success: false,
        error: "Unable to calculate survival analytics.",
      },
      { status: 502 }
    );
  }
}
