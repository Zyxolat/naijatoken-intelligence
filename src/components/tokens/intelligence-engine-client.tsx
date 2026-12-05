"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Activity, AlertTriangle, BarChart3, ChevronLeft, ChevronRight, Compass, Cpu, Eye, LayoutDashboard, Menu, RefreshCw, Search, ShieldAlert, Sparkles, X, Zap } from "lucide-react";
import WatchlistButton from "@/components/watchlist/watchlist-button";
import { poolDetailHref, workspaceDestinations } from "@/lib/workspace-navigation";
import { SIGNAL_TYPES } from "@/lib/intelligence/signal-query";
import type { MarketSignal, SignalType } from "@/lib/intelligence/market-signals";

type Overview = {
  generatedAt: string;
  summary: {
    trackedPools: number;
    poolsWithSufficientRiskEvidence: number;
    poolsWithInsufficientEvidence: number;
    poolsWithFreshObservations: number;
    poolsWithStaleObservations: number;
    significantLiquidityChangePools: number;
    significantVolumeChangePools: number;
    significantTransactionChangePools: number;
    marketSignals: number;
    newlyTrackedPoolsLast7Days: number;
    totalLatestValidLiquidityUsd: number;
    totalLatestValidVolume24hUsd: number;
    riskDistribution: Record<string, number>;
  };
  insights: {
    population: number;
    dataPeriod: { from: string | null; to: string | null };
    liquidityConcentration: { topTenPoolsLiquidityUsd: number; trackedPoolLatestValidLiquidityUsd: number; topTenPoolAddresses: Array<{ address: string; name: string | null; liquidityUsd: number }>; explanation: string };
    dexDistribution: Array<{ dexId: string; pools: number }>;
    dexDistributionPopulation: number;
    limitedHistoryPools: number;
    freshnessPopulation: number;
    observationWindow: string;
  };
  survival: Array<{ days: number; status: "pending" | "evaluating"; eligiblePools: number; confirmedReobservations: number; notReturnedPools: number; unknownPools: number; unresolvedPools: number; reobservationRate: number | null; sampleEvidence: Array<{ poolAddress: string; firstObservedAt: string; horizonAt: string; outcome: string; outcomeAt: string | null }>; methodology: string }>;
  collection: { totalRuns: number; latestRun: { started_at: string; completed_at: string | null; status: string; requested_count: number; observed_count: number; not_returned_count: number; unknown_count: number } | null };
  methodology: { changeBaseline: string; severity: string; confidence: string; risk: string; survival: string; limitations: string[] };
  coverage: { poolLimit: number; poolsLoaded: number; poolsCapped: boolean; snapshotLimit: number; snapshotsLoaded: number; snapshotsCapped: boolean; auditLimit: number; auditRecordsLoaded: number; auditCapped: boolean };
};

type SignalResponse = {
  success: boolean;
  error?: string;
  generatedAt: string;
  overview: Overview;
  facets: { dexes: string[] };
  signals: MarketSignal[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  coverage: Overview["coverage"];
};

type SignalDetail = {
  success: boolean;
  error?: string;
  signal: MarketSignal;
  evidence?: { methodology: string; confidenceLimitation: string; observationCount: number; evidenceCount: number; nextInvestigation: string; links: { pool: string; research: string } };
};

const navIcons = { Overview: LayoutDashboard, "Discover Tokens": Compass, "Survival Intelligence": Activity, "Research Assistant": Sparkles, Watchlist: Eye, "Intelligence Engine": Cpu };
const labels: Record<SignalType, string> = {
  liquidity_increase: "Liquidity increase", liquidity_decrease: "Liquidity decrease", volume_increase: "Volume increase", volume_decrease: "Volume decrease",
  price_movement: "Price movement", transactions_increase: "Transaction increase", transactions_decrease: "Transaction decrease",
  risk_category_change: "Risk category change", newly_tracked_pool: "Newly tracked pool", stale_data: "Stale data",
  insufficient_evidence: "Insufficient evidence", liquidity_volume_divergence: "Liquidity / volume divergence",
};
const severityTone: Record<MarketSignal["severity"], string> = {
  informational: "border-white/10 bg-white/[0.03] text-slate-400",
  low: "border-sky-400/20 bg-sky-400/5 text-sky-300",
  moderate: "border-amber-400/20 bg-amber-400/5 text-amber-300",
  high: "border-red-400/20 bg-red-400/5 text-red-300",
};
const confidenceLabel: Record<MarketSignal["confidence"], string> = {
  strong: "Strong evidence", moderate: "Moderate evidence", limited: "Limited evidence", insufficient: "Insufficient evidence", stale: "Stale evidence",
};

function usd(value: number | null) {
  return value === null ? "Not available" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: Math.abs(value) >= 10_000 ? "compact" : "standard", maximumFractionDigits: Math.abs(value) < 1 ? 8 : 2 }).format(value);
}
function number(value: number | null) { return value === null ? "Not available" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value); }
function pct(value: number | null) { return value === null ? "Not calculable from a zero or missing baseline" : `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`; }
function date(value: string | null) { return value ? new Date(value).toLocaleString() : "No stored observation"; }
function metricValue(label: string, value: number) { return label.includes("USD") || label.includes("liquidity") || label.includes("volume") || label.includes("price") ? usd(value) : number(value); }

export default function IntelligenceEngineClient() {
  const [signals, setSignals] = useState<MarketSignal[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [dexes, setDexes] = useState<string[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [risk, setRisk] = useState("all");
  const [dex, setDex] = useState("all");
  const [freshness, setFreshness] = useState("all");
  const [sort, setSort] = useState("recent");
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [detail, setDetail] = useState<SignalDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      const params = new URLSearchParams({ q: query.trim(), category, severity, risk, dex: dex === "all" ? "" : dex, freshness, sort, page: String(pagination.page), pageSize: String(pagination.pageSize) });
      try {
        const response = await fetch(`/api/intelligence/signals?${params}`, { cache: "no-store", signal: controller.signal });
        const result = await response.json() as SignalResponse;
        if (!response.ok || !result.success) throw new Error(result.error || "Unable to load intelligence signals.");
        setSignals(result.signals);
        setOverview(result.overview);
        setDexes(result.facets.dexes);
        setPagination(result.pagination);
      } catch (caught) {
        if (caught instanceof Error && caught.name === "AbortError") return;
        setError(caught instanceof Error ? caught.message : "Unable to load intelligence signals.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, category, severity, risk, dex, freshness, sort, pagination.page, pagination.pageSize, refreshKey]);

  async function openDetail(signal: MarketSignal) {
    setDetail({ success: true, signal });
    setDetailLoading(true);
    setDetailError("");
    try {
      const response = await fetch(`/api/intelligence/signals/${encodeURIComponent(signal.id)}`, { cache: "no-store" });
      const result = await response.json() as SignalDetail;
      if (!response.ok || !result.success) throw new Error(result.error || "Unable to load signal evidence.");
      setDetail(result);
    } catch (caught) {
      setDetailError(caught instanceof Error ? caught.message : "Unable to load signal evidence.");
    } finally {
      setDetailLoading(false);
    }
  }

  function resetPage(update: () => void) { update(); setPagination((current) => ({ ...current, page: 1 })); }
  const navItems = workspaceDestinations.map((item) => ({ ...item, icon: navIcons[item.label] }));
  const summary = overview?.summary;
  const summaryMetrics = summary ? [
    ["Tracked pools", summary.trackedPools, "Loaded tracked Solana pool identities; not a health count."],
    ["Sufficient evidence", summary.poolsWithSufficientRiskEvidence, "Pools with an overall score from the existing risk engine."],
    ["Insufficient evidence", summary.poolsWithInsufficientEvidence, "Missing evidence is not treated as high risk."],
    ["Fresh observations", summary.poolsWithFreshObservations, "Latest stored observation is no more than 7 days old."],
    ["Stale observations", summary.poolsWithStaleObservations, "Latest stored observation is older than 7 days."],
    ["Liquidity changes", summary.significantLiquidityChangePools, "Pools crossing a documented sampled-change threshold."],
    ["Volume changes", summary.significantVolumeChangePools, "Pools crossing a documented sampled-change threshold."],
    ["Transaction changes", summary.significantTransactionChangePools, "Pools crossing a documented sampled-change threshold."],
    ["Newly tracked · 7d", summary.newlyTrackedPoolsLast7Days, "First recorded in this dataset; not on-chain creation time."],
  ] as const : [];

  return <main className="min-h-screen bg-[#090c12] text-slate-200"><div className="flex min-h-screen">
    {mobileMenu && <button aria-label="Close navigation" onClick={() => setMobileMenu(false)} className="fixed inset-0 z-40 bg-black/60 lg:hidden" />}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-white/[0.07] bg-[#0d1119] p-5 transition-transform lg:static lg:translate-x-0 ${mobileMenu ? "translate-x-0" : "-translate-x-full"}`}>
      <div className="flex items-center justify-between"><Link href="/" className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-emerald-400"><Zap size={22}/></div><div><h1 className="text-sm font-bold text-white">NAIJATOKEN</h1><p className="text-[10px] tracking-[0.25em] text-violet-400">INTELLIGENCE</p></div></Link><button onClick={() => setMobileMenu(false)} className="text-slate-400 lg:hidden" aria-label="Close menu"><X size={20}/></button></div>
      <nav className="mt-10 space-y-1">{navItems.map((item) => { const Icon = item.icon; const active = item.label === "Intelligence Engine"; return item.href ? <Link key={item.label} href={item.href} onClick={() => setMobileMenu(false)} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm ${active ? "bg-violet-500/15 text-violet-300" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`}><Icon size={18}/>{item.label}</Link> : <button key={item.label} disabled className="flex w-full cursor-not-allowed items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-600 opacity-45"><Icon size={18}/>{item.label}<span className="ml-auto text-[9px]">Unavailable</span></button>; })}</nav>
      <div className="mt-auto rounded-2xl border border-violet-400/15 bg-violet-500/5 p-4"><p className="text-xs font-semibold text-violet-300">Evidence-based signals</p><p className="mt-2 text-xs leading-5 text-slate-400">Sampled stored observations, existing market-risk assessments, and collection audit outcomes.</p></div>
    </aside>
    <section className="min-w-0 flex-1"><header className="sticky top-0 z-30 flex min-h-[72px] items-center justify-between gap-3 border-b border-white/[0.07] bg-[#090c12]/90 px-5 py-3 backdrop-blur-xl md:px-8"><div className="flex items-center gap-3"><button onClick={() => setMobileMenu(true)} className="text-slate-300 lg:hidden" aria-label="Open menu"><Menu size={22}/></button><div><p className="text-xs text-slate-500">Workspace / Intelligence Engine</p><h2 className="text-sm font-semibold text-white md:text-base">Market Intelligence</h2></div></div><button onClick={() => setRefreshKey((current) => current + 1)} disabled={loading} className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300"><RefreshCw size={14} className={loading ? "animate-spin" : ""}/>Refresh</button></header>
      <div className="mx-auto max-w-[1600px] space-y-6 p-4 md:p-8">
        <section className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-300">Recorded market evidence</p><h1 className="text-2xl font-bold text-white md:text-3xl">Intelligence Engine</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">Changes and evidence calculated from tracked Solana pool snapshots. Signals describe sampled market movement; they are not forecasts or contract-security findings.</p><p className="mt-2 text-[10px] leading-5 text-slate-500">Market observations: CoinGecko / GeckoTerminal. Signals, risk, and survival are calculated from stored Supabase records.</p></div><p className="text-[10px] text-slate-500">Updated {overview ? date(overview.generatedAt) : "Loading"}</p></section>

        {error && <div role="alert" className="flex flex-col justify-between gap-3 rounded-xl border border-red-400/20 bg-red-400/5 p-4 text-sm text-red-300 sm:flex-row sm:items-center"><p>{error}</p><button onClick={() => setRefreshKey((current) => current + 1)} className="inline-flex items-center gap-2 self-start rounded-lg border border-red-300/20 px-3 py-2 text-xs"><RefreshCw size={14}/>Retry</button></div>}
        {!overview && loading && <div className="rounded-xl border border-white/[0.07] bg-[#11151d] p-8 text-center text-xs text-slate-400">Loading stored market evidence…</div>}
        {summary && <>
          <section aria-label="Intelligence overview" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">{summaryMetrics.map(([label, value, note]) => <Metric key={label} label={label} value={String(value)} note={note}/>)}</section>
          <section className="grid gap-4 xl:grid-cols-[1.2fr_1fr]"><div className="rounded-xl border border-white/[0.07] bg-[#11151d] p-4 md:p-5"><div className="flex items-center gap-2"><BarChart3 size={16} className="text-violet-300"/><h2 className="text-sm font-semibold text-white">Tracked market context</h2></div><p className="mt-1 text-[10px] leading-5 text-slate-500">{overview?.insights.population} tracked pools · {date(overview?.insights.dataPeriod.from ?? null)} to {date(overview?.insights.dataPeriod.to ?? null)}. Latest valid values per pool; not synchronized or representative of all Solana markets.</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><Metric label="Latest valid liquidity" value={usd(summary.totalLatestValidLiquidityUsd)} note="Sum of latest positive stored value per pool."/><Metric label="Latest 24h volume" value={usd(summary.totalLatestValidVolume24hUsd)} note="Sum of latest stored value per pool; snapshot times differ."/><Metric label="Signal records" value={String(summary.marketSignals)} note="Current deterministic findings in the loaded evidence scope."/><Metric label="Limited histories" value={String(overview?.insights.limitedHistoryPools ?? 0)} note="Pools where existing risk evidence remains insufficient."/></div><p className="mt-4 text-[10px] leading-5 text-slate-500">Liquidity concentration: top 10 tracked pools contribute {usd(overview?.insights.liquidityConcentration.topTenPoolsLiquidityUsd ?? 0)} of {usd(overview?.insights.liquidityConcentration.trackedPoolLatestValidLiquidityUsd ?? 0)} loaded latest valid liquidity. {overview?.insights.liquidityConcentration.explanation}</p></div>
            <div className="rounded-xl border border-white/[0.07] bg-[#11151d] p-4 md:p-5"><h2 className="text-sm font-semibold text-white">Existing risk distribution</h2><p className="mt-1 text-[10px] text-slate-500">Market-risk categories from the existing risk engine; not security ratings.</p><div className="mt-4 grid grid-cols-2 gap-3">{Object.entries(summary.riskDistribution).map(([name, value]) => <div key={name} className="flex items-center justify-between border-b border-white/[0.06] py-2 text-xs"><span className="capitalize text-slate-400">{name}</span><span className="font-semibold text-white">{value}</span></div>)}</div><h3 className="mt-5 text-xs font-semibold text-white">Tracked DEX distribution</h3><div className="mt-2 max-h-32 space-y-1 overflow-y-auto">{overview?.insights.dexDistribution.slice(0, 8).map((item) => <p key={item.dexId} className="flex justify-between gap-3 text-[10px] text-slate-400"><span className="truncate">{item.dexId}</span><span>{item.pools}</span></p>)}</div></div></section>
          <section className="rounded-xl border border-white/[0.07] bg-[#11151d] p-4 md:p-5"><div className="flex items-center gap-2"><Activity size={16} className="text-emerald-300"/><h2 className="text-sm font-semibold text-white">Survival re-observation cohorts</h2></div><p className="mt-1 text-[10px] leading-5 text-slate-500">{overview.collection.totalRuns} recorded collection runs · latest {overview.collection.latestRun ? `${overview.collection.latestRun.status} at ${date(overview.collection.latestRun.started_at)} (${overview.collection.latestRun.observed_count}/${overview.collection.latestRun.requested_count} observed)` : "no collection run recorded"}. A confirmed re-observation is not a survival probability. Omitted and unknown collection outcomes remain unresolved.</p><div className="mt-4 grid gap-3 md:grid-cols-3">{overview?.survival.map((cohort) => <div key={cohort.days} className="border-t border-white/[0.08] pt-3"><div className="flex items-center justify-between"><h3 className="text-xs font-semibold text-white">{cohort.days}-day</h3><span className="text-[10px] capitalize text-amber-300">{cohort.status}</span></div><dl className="mt-3 grid grid-cols-2 gap-y-2 text-[10px]"><dt className="text-slate-500">Eligible</dt><dd className="text-right text-slate-200">{cohort.eligiblePools}</dd><dt className="text-slate-500">Re-observed</dt><dd className="text-right text-emerald-300">{cohort.confirmedReobservations}</dd><dt className="text-slate-500">Not returned</dt><dd className="text-right text-slate-300">{cohort.notReturnedPools}</dd><dt className="text-slate-500">Unknown / unresolved</dt><dd className="text-right text-slate-300">{cohort.unknownPools + cohort.unresolvedPools}</dd></dl><p className="mt-3 text-[10px] leading-4 text-slate-500">{cohort.methodology}</p>
{cohort.sampleEvidence.length > 0 && <details className="mt-3"><summary className="cursor-pointer text-[10px] text-violet-300">Pool dates and outcomes ({cohort.sampleEvidence.length} shown, max 20)</summary><div className="mt-2 space-y-2">{cohort.sampleEvidence.map((item) => <div key={item.poolAddress} className="border-l border-white/10 pl-2 text-[9px] leading-4 text-slate-400"><p className="break-all text-slate-300">{item.poolAddress} · {item.outcome}</p><p>First observed {date(item.firstObservedAt)} · Horizon {date(item.horizonAt)} · Outcome {date(item.outcomeAt)}</p></div>)}</div></details>}
</div>)}</div></section>
        </>}

        <section className="space-y-4" aria-label="Intelligence explorer"><div><div className="flex items-center gap-2"><ShieldAlert size={16} className="text-amber-300"/><h2 className="text-sm font-semibold text-white">Market signals</h2><span className="text-[10px] text-slate-500">{pagination.total} matching</span></div><p className="mt-1 text-[10px] text-slate-500">Severity reflects measured movement thresholds. It is separate from the existing market-risk category.</p></div>
          <div className="grid gap-2 rounded-xl border border-white/[0.07] bg-[#11151d] p-3 sm:grid-cols-2 xl:grid-cols-7"><label className="flex min-w-0 items-center gap-2 rounded-lg border border-white/10 px-3 xl:col-span-2"><Search size={14} className="shrink-0 text-slate-500"/><input value={query} onChange={(event) => resetPage(() => setQuery(event.target.value))} aria-label="Search pool name or address" placeholder="Pair/provider name or pool address" className="h-10 min-w-0 w-full bg-transparent text-xs text-white outline-none placeholder:text-slate-500"/></label>
            <select aria-label="Signal category" value={category} onChange={(event) => resetPage(() => setCategory(event.target.value))} className="h-10 min-w-0 rounded-lg border border-white/10 bg-[#11151d] px-2 text-[11px] text-slate-300"><option value="all">All signal types</option>{SIGNAL_TYPES.map((type) => <option key={type} value={type}>{labels[type]}</option>)}</select>
            <select aria-label="Signal severity" value={severity} onChange={(event) => resetPage(() => setSeverity(event.target.value))} className="h-10 min-w-0 rounded-lg border border-white/10 bg-[#11151d] px-2 text-[11px] text-slate-300"><option value="all">All severity</option>{["informational", "low", "moderate", "high"].map((item) => <option key={item} value={item}>{item}</option>)}</select>
            <select aria-label="Existing risk category" value={risk} onChange={(event) => resetPage(() => setRisk(event.target.value))} className="h-10 min-w-0 rounded-lg border border-white/10 bg-[#11151d] px-2 text-[11px] text-slate-300"><option value="all">All risk</option>{["low", "moderate", "high", "insufficient"].map((item) => <option key={item} value={item}>{item}</option>)}</select>
            <select aria-label="Filter by DEX" value={dex} onChange={(event) => resetPage(() => setDex(event.target.value))} className="h-10 min-w-0 rounded-lg border border-white/10 bg-[#11151d] px-2 text-[11px] text-slate-300"><option value="all">All DEXes</option>{dexes.map((item) => <option key={item} value={item}>{item}</option>)}</select>
            <select aria-label="Observation freshness" value={freshness} onChange={(event) => resetPage(() => setFreshness(event.target.value))} className="h-10 min-w-0 rounded-lg border border-white/10 bg-[#11151d] px-2 text-[11px] text-slate-300"><option value="all">All freshness</option><option value="fresh">Fresh</option><option value="stale">Stale</option><option value="insufficient">Insufficient</option></select>
            <select aria-label="Sort signals" value={sort} onChange={(event) => resetPage(() => setSort(event.target.value))} className="h-10 min-w-0 rounded-lg border border-white/10 bg-[#11151d] px-2 text-[11px] text-slate-300"><option value="recent">Most recent</option><option value="severity">Severity</option><option value="change">Largest percentage</option></select>
          </div>
          {error && !overview ? null : loading && !signals.length ? <div className="rounded-xl border border-white/[0.07] bg-[#11151d] p-8 text-center text-xs text-slate-400">Loading signals from stored observations…</div> : signals.length === 0 ? <div className="rounded-xl border border-dashed border-white/10 bg-[#11151d]/50 p-8 text-center"><p className="text-sm font-semibold text-white">No signals match these filters</p><p className="mt-2 text-xs text-slate-500">Try another category or clear the pool search. No placeholder results are shown.</p></div> : <div className="divide-y divide-white/[0.07] overflow-hidden rounded-xl border border-white/[0.07] bg-[#11151d]">{signals.map((signal) => <SignalRow key={signal.id} signal={signal} open={() => void openDetail(signal)}/>)}</div>}
          {pagination.totalPages > 1 && <div className="flex items-center justify-between gap-3"><p className="text-[10px] text-slate-500">Page {pagination.page} of {pagination.totalPages}</p><div className="flex gap-2"><button aria-label="Previous page" disabled={pagination.page <= 1 || loading} onClick={() => setPagination((current) => ({ ...current, page: current.page - 1 }))} className="rounded-lg border border-white/10 p-2 text-slate-300 disabled:opacity-40"><ChevronLeft size={16}/></button><button aria-label="Next page" disabled={pagination.page >= pagination.totalPages || loading} onClick={() => setPagination((current) => ({ ...current, page: current.page + 1 }))} className="rounded-lg border border-white/10 p-2 text-slate-300 disabled:opacity-40"><ChevronRight size={16}/></button></div></div>}
        </section>

        {overview && <section className="rounded-xl border border-white/[0.07] bg-[#11151d] p-4 md:p-5"><div className="flex items-center gap-2"><AlertTriangle size={15} className="text-violet-300"/><h2 className="text-sm font-semibold text-white">Methodology and data limits</h2></div><div className="mt-4 grid gap-4 md:grid-cols-2"><Method label="Historical comparison" text={overview.methodology.changeBaseline}/><Method label="Signal severity" text={overview.methodology.severity}/><Method label="Data confidence" text={overview.methodology.confidence}/><Method label="Risk integration" text={overview.methodology.risk}/><Method label="Survival evidence" text={overview.methodology.survival}/></div><ul className="mt-4 list-disc space-y-1 pl-5 text-[10px] leading-5 text-slate-500">{overview.methodology.limitations.map((item) => <li key={item}>{item}</li>)}</ul>{(overview.coverage.poolsCapped || overview.coverage.snapshotsCapped || overview.coverage.auditCapped) && <p role="status" className="mt-4 text-xs text-amber-300">This response reached a documented data cap. Loaded coverage: {overview.coverage.poolsLoaded} pools, {overview.coverage.snapshotsLoaded} snapshots, and {overview.coverage.auditRecordsLoaded} audit outcomes. Summary and filters apply to this bounded scope.</p>}</section>}
      </div>
    </section>
  </div>
  {detail && <SignalDialog detail={detail} loading={detailLoading} error={detailError} close={() => { setDetail(null); setDetailError(""); }}/ >}
  </main>;
}

function SignalRow({ signal, open }: { signal: MarketSignal; open: () => void }) {
  const valueKind = signal.type === "price_movement" ? "price" : signal.type.includes("liquidity") || signal.type.includes("volume") ? "liquidity" : "";
  const formatValue = (value: number | null) => value === null ? "Not available" : metricValue(valueKind, value);
  return <article className="p-4 md:p-5"><div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-md border px-2 py-1 text-[9px] uppercase ${severityTone[signal.severity]}`}>{signal.severity}</span><span className="rounded-md border border-white/10 px-2 py-1 text-[9px] text-slate-400">{labels[signal.type]}</span><span className="text-[10px] capitalize text-slate-500">Risk: {signal.riskCategory}{signal.riskScore !== null ? ` · ${signal.riskScore}/100` : ""}</span></div><h3 className="mt-3 truncate text-sm font-semibold text-white">{signal.pool.name || "Tracked Solana pool"}</h3><p className="mt-1 break-all text-[10px] text-slate-500">{signal.pool.address} · {signal.pool.dexId || "DEX not identified"}</p><p className="mt-3 text-xs leading-5 text-slate-300">{signal.explanation}</p></div><div className="flex shrink-0 items-center gap-2"><button onClick={open} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] text-slate-300">Evidence</button><WatchlistButton address={signal.pool.address} name={signal.pool.name} className="px-2"/></div></div><div className="mt-4 grid grid-cols-2 gap-3 text-[10px] sm:grid-cols-4"><Value label="Previous" value={formatValue(signal.previousValue)}/><Value label="Current" value={formatValue(signal.currentValue)}/><Value label="Absolute change" value={signal.absoluteChange === null ? "Not calculable" : formatValue(signal.absoluteChange)}/><Value label="Percentage change" value={pct(signal.percentageChange)}/></div><div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[9px] text-slate-500"><span>Previous {date(signal.previousAt)} · Current {date(signal.currentAt)}</span><span>{signal.observationCount} observations · {confidenceLabel[signal.confidence]}</span></div></article>;
}

function SignalDialog({ detail, loading, error, close }: { detail: SignalDetail; loading: boolean; error: string; close: () => void }) {
  const signal = detail.signal;
  const current = signal.currentValue;
  const unit = signal.type.includes("liquidity") || signal.type.includes("volume") ? "USD" : signal.type.includes("transactions") ? "transactions / 24h" : signal.type === "price_movement" ? "USD per token" : "observed value";
  return <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/70 p-3 md:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}><section role="dialog" aria-modal="true" aria-labelledby="signal-dialog-title" className="my-6 max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-white/10 bg-[#0d1119] shadow-2xl"><header className="sticky top-0 flex items-start justify-between gap-4 border-b border-white/[0.08] bg-[#0d1119] p-4 md:p-5"><div><p className="text-[10px] uppercase text-violet-300">Signal evidence · {labels[signal.type]}</p><h2 id="signal-dialog-title" className="mt-2 text-lg font-semibold text-white">{signal.pool.name || "Tracked Solana pool"}</h2><p className="mt-1 break-all text-[10px] text-slate-500">{signal.pool.address} · {signal.pool.dexId || "DEX not identified"}</p></div><button aria-label="Close signal details" onClick={close} className="rounded-lg border border-white/10 p-2 text-slate-300"><X size={16}/></button></header><div className="space-y-5 p-4 md:p-5"><div className="flex flex-wrap gap-2"><span className={`rounded-md border px-2 py-1 text-[10px] capitalize ${severityTone[signal.severity]}`}>{signal.severity} signal</span><span className="rounded-md border border-white/10 px-2 py-1 text-[10px] capitalize text-slate-300">Existing risk: {signal.riskCategory}{signal.riskScore !== null ? ` · ${signal.riskScore}/100` : ""}</span><span className="rounded-md border border-white/10 px-2 py-1 text-[10px] text-slate-300">{confidenceLabel[signal.confidence]}</span></div><p className="text-sm leading-6 text-slate-300">{signal.explanation}</p>{loading && <p className="text-xs text-slate-500">Retrieving reproducible evidence…</p>}{error && <p role="alert" className="text-xs text-red-300">{error}</p>}<dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">{[["Previous value", signal.previousValue === null ? "Not available" : `${number(signal.previousValue)} ${unit}`], ["Current value", current === null ? "Not available" : `${number(current)} ${unit}`], ["Absolute change", signal.absoluteChange === null ? "Not calculable" : `${number(signal.absoluteChange)} ${unit}`], ["Percentage change", pct(signal.percentageChange)], ["Previous observation", date(signal.previousAt)], ["Current observation", date(signal.currentAt)], ["Evidence samples", String(signal.evidenceCount)], ["Pool history in scope", String(signal.observationCount)], ["Freshness age", signal.freshnessAgeDays === null ? "Unknown" : `${signal.freshnessAgeDays.toFixed(1)} days`]].map(([label, value]) => <div key={label} className="border-t border-white/[0.08] pt-2"><dt className="text-[10px] text-slate-500">{label}</dt><dd className="mt-1 break-words text-xs text-white">{value}</dd></div>)}</dl><p className="rounded-lg border border-white/[0.06] p-3 text-xs leading-5 text-slate-400">Confidence limitation: {detail.evidence?.confidenceLimitation ?? signal.confidenceReason}</p><section><h3 className="text-xs font-semibold text-white">Existing risk dimensions</h3><div className="mt-2 space-y-2">{signal.riskDimensions.map((dimension) => <div key={dimension.key} className="border-l-2 border-violet-400/30 pl-3"><p className="text-[10px] text-slate-300">{dimension.label}: {dimension.status === "available" ? `${dimension.score}/100` : "Insufficient evidence"}</p>{dimension.reasons.map((reason) => <p key={reason} className="mt-1 text-[10px] leading-4 text-slate-500">{reason}</p>)}</div>)}</div></section><p className="text-xs leading-5 text-slate-400">{detail.evidence?.nextInvestigation ?? "Review the next stored observation and compare the pool detail with the existing risk assessment."} Signal severity is not a safety verdict; market data does not establish smart-contract security.</p><div className="flex flex-wrap gap-2"><Link href={poolDetailHref(signal.pool.address)} onClick={close} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300">Pool detail</Link><Link href="/research" onClick={close} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300">Research Assistant</Link><WatchlistButton address={signal.pool.address} name={signal.pool.name}/></div></div></section></div>;
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) { return <div className="rounded-lg border border-white/[0.07] bg-[#11151d] p-4"><p className="text-[10px] uppercase tracking-widest text-slate-500">{label}</p><p className="mt-2 text-xl font-semibold text-white">{value}</p><p className="mt-2 text-[10px] leading-4 text-slate-500">{note}</p></div>; }
function Value({ label, value }: { label: string; value: string }) { return <p className="min-w-0"><span className="block text-slate-500">{label}</span><span className="mt-1 block truncate text-slate-200">{value}</span></p>; }
function Method({ label, text }: { label: string; text: string }) { return <div className="border-l-2 border-violet-400/30 pl-3"><h3 className="text-[11px] font-semibold text-white">{label}</h3><p className="mt-1 text-[10px] leading-5 text-slate-400">{text}</p></div>; }
