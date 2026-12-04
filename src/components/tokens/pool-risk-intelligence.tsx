"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, BarChart3, RefreshCw, ShieldCheck, Waves } from "lucide-react";
import type { PoolRiskAssessment, RiskCategory } from "@/lib/risk/pool-risk";
import type { CollectionFreshness } from "@/lib/risk/collection-freshness";
import Link from "next/link";

type RiskResponse = {
  success: boolean;
  summary: {
    trackedPools: number;
    assessedPools: number;
    insufficientPools: number;
    stalePools: number;
    distribution: Record<RiskCategory, number>;
  };
  freshness: CollectionFreshness;
  highestRiskPools: PoolRiskAssessment[];
  pools: PoolRiskAssessment[];
  methodology: {
    scoreDirection: string;
    weights: Record<string, number>;
    thresholds: Record<string, number>;
    minimumEvidence: string;
    transactionInterpretation: string;
    aggregation: string;
    limitations: string;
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

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString() : "No recorded collection";
}

function formatAge(hours: number | null) {
  if (hours === null) return "No historical observations";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} minutes`;
  if (hours < 24) return `${hours.toFixed(1)} hours`;
  return `${(hours / 24).toFixed(1)} days`;
}

function shortenAddress(address: string) {
  return `${address.slice(0, 8)}...${address.slice(-6)}`;
}

function formatThreshold(key: string, value: number) {
  if (key.endsWith("Percent")) return `${value}%`;
  if (key.endsWith("Ratio")) return `${(value * 100).toFixed(1)}%`;
  if (key.endsWith("Usd")) return `$${value.toLocaleString()}`;
  return String(value);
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
    return (b.score ?? 0) - (a.score ?? 0) || a.poolAddress.localeCompare(b.poolAddress);
  }).slice(0, 8);

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-lg font-semibold text-white">Pool Risk Intelligence</p>
          <p className="mt-1 text-xs text-slate-500">Historical market-risk assessments from CoinGecko / GeckoTerminal observations stored in Supabase</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-lg border border-violet-400/20 bg-violet-400/10 px-3 py-2 text-[10px] text-violet-300">HIGHER SCORE = HIGHER RISK</span>
          <button onClick={loadRisk} aria-label="Refresh risk intelligence" title="Refresh risk intelligence" className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/5">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      <div className="grid gap-3 rounded-xl border border-white/[0.07] bg-[#11151d] p-4 text-xs sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-slate-500">Latest successful collection</p>
          <p className="mt-2 text-slate-200">{formatDate(data.freshness.latestSuccessfulCollectionAt)}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-slate-500">Latest historical snapshot</p>
          <p className="mt-2 text-slate-200">{formatDate(data.freshness.latestSnapshotAt)}</p>
          <p className="mt-1 text-[10px] text-slate-500">Age: {formatAge(data.freshness.latestSnapshotAgeHours)}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-slate-500">Latest collection status</p>
          <p className="mt-2 capitalize text-slate-200">{data.freshness.latestRunStatus.replace("_", " ")}</p>
          <p className="mt-1 text-[10px] text-slate-500">{data.freshness.latestRunObservedCount} pools observed · {data.freshness.latestRunNotReturnedCount} not returned · {data.freshness.latestRunUnknownCount} unknown</p>
          {data.freshness.latestRunHasError && <p className="mt-1 text-[10px] text-amber-300">This run recorded an error or unknown pool outcomes.</p>}
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-slate-500">Pool data coverage</p>
          <p className="mt-2 text-slate-200">{data.freshness.stalePoolCount} stale · {data.freshness.insufficientPoolCount} insufficient</p>
          <p className="mt-1 text-[10px] text-slate-500">Latest run started: {formatDate(data.freshness.latestRunStartedAt)}</p>
        </div>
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
                    <Link href={`/pools/${encodeURIComponent(pool.poolAddress)}`} key={pool.poolAddress} className="flex items-center justify-between rounded-xl border border-white/[0.06] p-3 hover:border-violet-400/30 hover:bg-white/[0.02]">
                      <div className="min-w-0 pr-3">
                        <p className="truncate text-xs font-semibold text-white">{pool.poolName || shortenAddress(pool.poolAddress)}</p>
                        <p className="mt-1 text-[10px] text-slate-500" title={pool.poolAddress}>{shortenAddress(pool.poolAddress)}</p>
                        <p className="mt-1 text-[10px] text-slate-500">{pool.observationCount} observations</p>
                      </div>
                      <div className="text-right"><p className="text-lg font-bold text-white">{pool.score}</p><p className="text-[9px] text-slate-500">/ 100</p></div>
                    </Link>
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
                    <details key={pool.poolAddress} className="group">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
                        <div className="min-w-0"><p className="truncate text-xs font-semibold text-white">{pool.poolName || shortenAddress(pool.poolAddress)}</p><p className="mt-1 text-[10px] text-slate-500" title={pool.poolAddress}>{shortenAddress(pool.poolAddress)} · {pool.observationCount} observations · age {formatAge(pool.observationAgeHours)} · latest snapshot {pool.latestObservationAt ? new Date(pool.latestObservationAt).toLocaleString() : "not observed"}</p></div>
                        <span className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[10px] ${categoryStyles[pool.category]}`}>{pool.score === null ? formatCategory(pool.category) : `${pool.score} · ${formatCategory(pool.category)}`}</span>
                      </summary>
                      <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
                        {pool.dimensions.map((item) => (
                          <div key={item.key} className="rounded-xl border border-white/[0.06] p-3">
                            <div className="flex items-center justify-between"><p className="text-[11px] font-semibold text-slate-300">{item.label}</p><p className="text-[10px] text-slate-500">{item.weight}% weight</p></div>
                            <p className="mt-2 text-xs text-white">{item.status === "insufficient" ? "Insufficient data" : `${item.score}/100`}</p>
                            {item.evidence.length > 0 && <p className="mt-2 text-[10px] leading-5 text-slate-400">Evidence: {item.evidence.join(" ")}</p>}
                            <p className="mt-2 text-[10px] leading-5 text-slate-500">{item.reasons.join(" ")}</p>
                          </div>
                        ))}
                        <p className="text-[10px] leading-5 text-amber-300 sm:col-span-2">{pool.summary}</p>
                        {pool.missingEvidence.length > 0 && <p className="text-[10px] leading-5 text-slate-500 sm:col-span-2">Missing evidence: {pool.missingEvidence.join(" ")}</p>}
                      </div>
                    </details>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-3 rounded-2xl border border-violet-400/15 bg-violet-400/5 p-5 text-[10px] leading-5 text-slate-400 md:grid-cols-3">
            <p className="flex gap-2"><Waves size={14} className="shrink-0 text-violet-300" />Liquidity and volume come from successful snapshot observations.</p>
            <p className="flex gap-2"><BarChart3 size={14} className="shrink-0 text-violet-300" />{data.methodology.scoreDirection} Available dimensions are reweighted using the documented weights.</p>
            <p className="flex gap-2"><ShieldCheck size={14} className="shrink-0 text-violet-300" />Market-risk intelligence is not a smart-contract or security audit.</p>
          </div>

          <details className="rounded-xl border border-white/[0.07] bg-[#11151d] px-5 py-4">
            <summary className="cursor-pointer text-xs font-semibold text-slate-300">Scoring methodology and limitations</summary>
            <div className="mt-4 space-y-3 text-[10px] leading-5 text-slate-400">
              <p>{data.methodology.minimumEvidence}</p>
              <p>{data.methodology.aggregation}</p>
              <p>{data.methodology.transactionInterpretation}</p>
              <p>Weights: {Object.entries(data.methodology.weights).map(([key, weight]) => `${key} ${weight}%`).join(" · ")}.</p>
              <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                {Object.entries(data.methodology.thresholds).map(([key, value]) => (
                  <p key={key}>{key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}: {formatThreshold(key, value)}</p>
                ))}
              </div>
              <p>{data.methodology.limitations}</p>
              {data.limitations.map((limitation) => <p key={limitation}>{limitation}</p>)}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
