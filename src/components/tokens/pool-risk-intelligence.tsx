"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, BarChart3, ShieldCheck, Waves } from "lucide-react";
import type { PoolRiskAssessment, RiskCategory } from "@/lib/risk/pool-risk";

type RiskResponse = {
  success: boolean;
  summary: {
    trackedPools: number;
    assessedPools: number;
    insufficientPools: number;
    distribution: Record<RiskCategory, number>;
  };
  highestRiskPools: PoolRiskAssessment[];
  pools: PoolRiskAssessment[];
  methodology: {
    scoreDirection: string;
    weights: Record<string, number>;
  };
  limitations: string[];
};

const categoryStyles: Record<RiskCategory, string> = {
  low: "border-emerald-400/20 bg-emerald-400/10 text-emerald-300",
  moderate: "border-amber-400/20 bg-amber-400/10 text-amber-300",
  high: "border-red-400/20 bg-red-400/10 text-red-300",
  insufficient: "border-slate-400/20 bg-slate-400/10 text-slate-300",
};

function formatCategory(category: RiskCategory) {
  return category === "insufficient" ? "Insufficient data" : `${category[0].toUpperCase()}${category.slice(1)} risk`;
}

export default function PoolRiskIntelligence() {
  const [data, setData] = useState<RiskResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadRisk() {
    try {
      setLoading(true);
      setError("");
      const response = await fetch("/api/analytics/risk", { cache: "no-store" });
      const result: RiskResponse = await response.json();
      if (!response.ok || !result.success) throw new Error("Unable to load pool risk intelligence.");
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load pool risk intelligence.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void loadRisk(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  if (loading) {
    return <section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-6 text-sm text-slate-400">Loading Pool Risk Intelligence…</section>;
  }

  if (error) {
    return (
      <section className="rounded-2xl border border-red-400/20 bg-red-400/5 p-6">
        <p className="text-sm text-red-300">{error}</p>
        <button onClick={loadRisk} className="mt-3 text-xs text-white underline">Try again</button>
      </section>
    );
  }

  if (!data) return null;

  const distribution = data.summary.distribution;
  const rankedPools = data.pools.slice().sort((a, b) => {
    if (a.category === "insufficient") return 1;
    if (b.category === "insufficient") return -1;
    return (b.score ?? 0) - (a.score ?? 0);
  }).slice(0, 8);

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-lg font-semibold text-white">Pool Risk Intelligence</p>
          <p className="mt-1 text-xs text-slate-500">Explainable market-risk assessment from CoinGecko / GeckoTerminal observations stored in Supabase</p>
        </div>
        <span className="rounded-lg border border-violet-400/20 bg-violet-400/10 px-3 py-2 text-[10px] text-violet-300">
          HIGHER SCORE = HIGHER RISK
        </span>
      </div>

      {data.summary.trackedPools === 0 ? (
        <div className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-10 text-center text-sm text-slate-400">
          No tracked pools are available yet. Risk assessments require successful stored observations.
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {([
              ["Low", distribution.low, "emerald"],
              ["Moderate", distribution.moderate, "amber"],
              ["High", distribution.high, "red"],
              ["Insufficient", distribution.insufficient, "slate"],
            ] as const).map(([label, count, color]) => (
              <div key={label} className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5">
                <p className={`text-xs text-${color}-400`}>{label} risk</p>
                <p className="mt-3 text-2xl font-bold text-white">{count}</p>
                <p className="mt-2 text-[10px] text-slate-500">of {data.summary.trackedPools} tracked pools</p>
              </div>
            ))}
          </div>

          <div className="grid gap-5 xl:grid-cols-[1fr_1.7fr]">
            <div className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5">
              <div className="flex items-center gap-2"><AlertTriangle size={17} className="text-red-400" /><p className="text-sm font-semibold text-white">Highest-risk pools</p></div>
              {data.highestRiskPools.length === 0 ? (
                <p className="mt-6 text-xs text-slate-500">No pool has sufficient evidence for ranking.</p>
              ) : (
                <div className="mt-5 space-y-3">
                  {data.highestRiskPools.map((pool) => (
                    <div key={pool.poolId} className="flex items-center justify-between rounded-xl border border-white/[0.06] p-3">
                      <div className="min-w-0 pr-3">
                        <p className="truncate text-xs font-semibold text-white">{pool.poolName || pool.poolAddress.slice(0, 14)}</p>
                        <p className="mt-1 text-[10px] text-slate-500">{pool.observationCount} observations</p>
                      </div>
                      <div className="text-right"><p className="text-lg font-bold text-white">{pool.score}</p><p className="text-[9px] text-slate-500">/ 100</p></div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#11151d]">
              <div className="border-b border-white/[0.07] p-5"><p className="text-sm font-semibold text-white">Pool evidence</p><p className="mt-1 text-xs text-slate-500">Individual market-risk dimensions</p></div>
              {rankedPools.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">Waiting for sufficient historical observations.</div>
              ) : (
                <div className="divide-y divide-white/[0.05]">
                  {rankedPools.map((pool) => (
                    <details key={pool.poolId} className="group">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
                        <div className="min-w-0"><p className="truncate text-xs font-semibold text-white">{pool.poolName || pool.poolAddress}</p><p className="mt-1 text-[10px] text-slate-500">Latest: {pool.latestObservationAt ? new Date(pool.latestObservationAt).toLocaleString() : "Not observed"}</p></div>
                        <span className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[10px] ${categoryStyles[pool.category]}`}>{pool.score === null ? formatCategory(pool.category) : `${pool.score} · ${formatCategory(pool.category)}`}</span>
                      </summary>
                      <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
                        {pool.dimensions.map((item) => (
                          <div key={item.key} className="rounded-xl border border-white/[0.06] p-3">
                            <div className="flex items-center justify-between"><p className="text-[11px] font-semibold text-slate-300">{item.label}</p><p className="text-[10px] text-slate-500">{item.weight}% weight</p></div>
                            <p className="mt-2 text-xs text-white">{item.status === "insufficient" ? "Insufficient data" : `${item.score}/100`}</p>
                            <p className="mt-2 text-[10px] leading-5 text-slate-500">{item.reasons.join(" ")}</p>
                          </div>
                        ))}
                        <p className="text-[10px] leading-5 text-amber-300 sm:col-span-2">{pool.summary}</p>
                      </div>
                    </details>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-3 rounded-2xl border border-violet-400/15 bg-violet-400/5 p-5 text-[10px] leading-5 text-slate-400 md:grid-cols-3">
            <p className="flex gap-2"><Waves size={14} className="shrink-0 text-violet-300" />Liquidity and volume come from successful snapshot observations.</p>
            <p className="flex gap-2"><BarChart3 size={14} className="shrink-0 text-violet-300" />Requires at least 2 successful observations at distinct valid timestamps, at least 2 valid core values across liquidity, 24-hour volume, or positive price, and a latest observation no older than 7 days.</p>
            <p className="flex gap-2"><ShieldCheck size={14} className="shrink-0 text-violet-300" />Market-risk intelligence is not a smart-contract or security audit.</p>
          </div>
        </>
      )}
    </section>
  );
}
