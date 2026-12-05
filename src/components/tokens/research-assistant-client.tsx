"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Copy, ExternalLink, RefreshCw, Search, Sparkles, Menu, X, LayoutDashboard, Compass, Activity, Cpu, Eye, Wallet, Zap } from "lucide-react";
import { poolDetailHref, workspaceDestinations } from "@/lib/workspace-navigation";
import WatchlistButton from "@/components/watchlist/watchlist-button";
import { shouldShowPoolSearch } from "@/lib/research/search-state";

type SearchResult = { address: string; name: string | null };
type ResearchReport = {
  success: true;
  generatedAt: string;
  pool: { address: string; name: string | null; dexId: string | null; baseTokenId: string | null; quoteTokenId: string | null; poolCreatedAt: string | null; firstSeenAt: string; lastSeenAt: string | null };
  marketPicture: { latestLiquidityUsd: number | null; latestVolume24hUsd: number | null; latestPriceUsd: number | null; latestTransactions24h: number | null; latestTransactionBuys: number | null; latestTransactionSells: number | null; latestObservedAt: string | null };
  risk: { category: "low" | "moderate" | "high" | "insufficient"; score: number | null; summary: string; observationCount: number; latestObservationAt: string | null; dimensions: Array<{ key: string; label: string; weight: number; status: "available" | "insufficient"; score: number | null; reasons: string[] }> };
  evidence: { observationCount: number; snapshotLimit: number; snapshotsReturned: number; oldestObservationAt: string | null; latestObservationAt: string | null; missingFields: string[]; stale: boolean; ageDays: number | null };
  historicalChanges: { liquidityUsd: number | null; volume24hUsd: number | null; priceUsd: number | null; transactionCount24h: number | null; period: { from: string; to: string } | null };
  snapshots: Array<{ observedAt: string; priceUsd: number | null; volume24hUsd: number | null; liquidityUsd: number | null; transactionActivity: { buys: number; sells: number; total: number } | null }>;
  survival: { status: "insufficient" | "pending" | "eligible"; baselineAt: string | null; observationCount: number; horizons: Array<{ days: number; label: string; status: "pending" | "confirmed" | "unresolved" }> };
  positiveSignals: string[];
  warningSignals: string[];
  unresolvedQuestions: string[];
  suggestedInvestigations: string[];
  limitations: string[];
};

const navIcons = { Overview: LayoutDashboard, "Discover Tokens": Compass, "Survival Intelligence": Activity, "Research Assistant": Sparkles, Watchlist: Eye, "Intelligence Engine": Cpu };

function usd(value: number | null) {
  return value === null ? "Missing" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: value < 1 ? 8 : 2 }).format(value);
}
function date(value: string | null) { return value ? new Date(value).toLocaleString() : "Missing"; }
function change(value: number | null) { return value === null ? "Not calculable" : `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`; }

export default function ResearchAssistantClient() {
  const [mobileMenu, setMobileMenu] = useState(false);
  const [query, setQuery] = useState(() => typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("address")?.trim() ?? "");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<ResearchReport | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const address = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("address")?.trim();
    if (!address) return;
    const deepLinkAddress: string = address;
    const controller = new AbortController();
    async function loadDeepLink() {
      setAnalyzing(true); setError("");
      try {
        const response = await fetch(`/api/research?address=${encodeURIComponent(deepLinkAddress)}&limit=365`, { cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || "Unable to generate the research report.");
        setReport(result);
        setResults([]);
        setError("");
      } catch (caught) {
        if (caught instanceof Error && caught.name === "AbortError") return;
        setReport(null); setError(caught instanceof Error ? caught.message : "Unable to generate the research report.");
      } finally { if (!controller.signal.aborted) setAnalyzing(false); }
    }
    void loadDeepLink();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const normalized = query.trim();
    if (!shouldShowPoolSearch(query, Boolean(selected))) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true); setError("");
      try {
        const response = await fetch(`/api/pools?q=${encodeURIComponent(normalized)}&lookup=1&pageSize=8`, { signal: controller.signal, cache: "no-store" });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || "Search is temporarily unavailable.");
        setResults((result.pools ?? []).slice(0, 8));
      } catch (caught) {
        if (caught instanceof Error && caught.name === "AbortError") return;
        setResults([]); setError(caught instanceof Error ? caught.message : "Search is temporarily unavailable.");
      } finally { if (!controller.signal.aborted) setSearching(false); }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, selected]);

  async function analyze(address: string) {
    setAnalyzing(true); setError("");
    try {
      const response = await fetch(`/api/research?address=${encodeURIComponent(address)}&limit=365`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Unable to generate the research report.");
      setReport(result); setQuery(""); setResults([]);
    } catch (caught) { setReport(null); setError(caught instanceof Error ? caught.message : "Unable to generate the research report."); }
    finally { setAnalyzing(false); }
  }

  function submit(event: FormEvent) { event.preventDefault(); if (selected) void analyze(selected.address); else if (results[0]) { setSelected(results[0]); void analyze(results[0].address); } else if (query.trim()) void analyze(query.trim()); }

  async function copyReport() {
    if (!report) return;
    const text = [
      `NaijaToken Research Assistant — ${report.pool.name || "Tracked Solana pool"}`,
      `Pool: ${report.pool.address}`,
      `Latest recorded observation: ${date(report.marketPicture.latestObservedAt)}`,
      `Risk: ${report.risk.category}${report.risk.score !== null ? ` (${report.risk.score}/100)` : ""}`,
      `Liquidity: ${usd(report.marketPicture.latestLiquidityUsd)}; 24h volume: ${usd(report.marketPicture.latestVolume24hUsd)}; price: ${usd(report.marketPicture.latestPriceUsd)}; transactions: ${report.marketPicture.latestTransactions24h ?? "Missing"}`,
      `Evidence: ${report.evidence.observationCount} successful observations; missing: ${report.evidence.missingFields.join(", ") || "none"}`,
      `Unresolved: ${report.unresolvedQuestions.join(" | ")}`,
    ].join("\n");
    await navigator.clipboard.writeText(text);
  }

  const navItems = workspaceDestinations.map((item) => ({ ...item, icon: navIcons[item.label] }));

  return (
    <main className="min-h-screen bg-[#090c12] text-slate-200">
      <div className="flex min-h-screen">
        {mobileMenu && <button aria-label="Close navigation" onClick={() => setMobileMenu(false)} className="fixed inset-0 z-40 bg-black/60 lg:hidden" />}
        <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-white/[0.07] bg-[#0d1119] p-5 transition-transform lg:static lg:translate-x-0 ${mobileMenu ? "translate-x-0" : "-translate-x-full"}`}>
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-emerald-400"><Zap size={22} /></div><div><h1 className="text-sm font-bold text-white">NAIJATOKEN</h1><p className="text-[10px] tracking-[0.25em] text-violet-400">INTELLIGENCE</p></div></Link>
            <button onClick={() => setMobileMenu(false)} className="text-slate-400 lg:hidden" aria-label="Close menu"><X size={20}/></button>
          </div>
          <nav className="mt-10 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.label === "Research Assistant";
              if (item.href) return <Link key={item.label} href={item.href} onClick={() => setMobileMenu(false)} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm ${active ? "bg-violet-500/15 text-violet-300" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`}><Icon size={18}/>{item.label}</Link>;
              return <button key={item.label} disabled title={`${item.label} is not available yet`} className="flex w-full cursor-not-allowed items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-600 opacity-45"><Icon size={18}/>{item.label}<span className="ml-auto text-[9px]">Unavailable</span></button>;
            })}
          </nav>
          <div className="mt-auto rounded-2xl border border-violet-400/15 bg-violet-500/5 p-4"><p className="text-xs font-semibold text-violet-300">Evidence-based analysis</p><p className="mt-2 text-xs leading-5 text-slate-400">Reports reuse the existing risk engine and recorded Supabase observations.</p></div>
        </aside>

        <section className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex min-h-[72px] items-center justify-between gap-3 border-b border-white/[0.07] bg-[#090c12]/90 px-5 py-3 backdrop-blur-xl md:px-8"><div className="flex items-center gap-3"><button onClick={() => setMobileMenu(true)} className="text-slate-300 lg:hidden" aria-label="Open menu"><Menu size={22}/></button><div><p className="text-xs text-slate-500">Workspace / Research Assistant</p><h2 className="text-sm font-semibold text-white md:text-base">Evidence-Based Research</h2></div></div><button disabled className="hidden cursor-not-allowed items-center gap-2 rounded-xl bg-violet-500/40 px-3 py-2 text-xs text-white/60 sm:flex"><Wallet size={15}/>Wallet unavailable</button></header>

          <div className="mx-auto max-w-[1500px] space-y-6 p-5 md:p-8">
            <div className="flex items-end justify-between gap-4"><div><div className="mb-2 flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-violet-400"/><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-300">Recorded market evidence</p></div><h2 className="text-2xl font-bold text-white md:text-3xl">Research Assistant</h2><p className="mt-2 max-w-2xl text-sm text-slate-400">Investigate a tracked Solana pool using timestamped observations and the existing explainable risk engine.</p></div></div>

            <div className="relative rounded-2xl border border-white/[0.07] bg-[#11151d] p-4 md:p-5">
              <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={17}/><input ref={inputRef} value={query} onChange={(event) => { setQuery(event.target.value); setSelected(null); setError(""); }} aria-label="Search pool name or address" placeholder="Search pool name or address" className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.03] pl-11 pr-4 text-sm text-white outline-none placeholder:text-slate-500 focus:border-violet-400/50"/></div><button type="submit" disabled={analyzing} className="h-12 rounded-xl bg-violet-500 px-5 text-sm font-semibold text-white disabled:opacity-60">{analyzing ? "Analyzing…" : selected ? "Analyze selected pool" : "Analyze pool"}</button></form>
              {shouldShowPoolSearch(query, Boolean(selected)) && <div className="absolute left-4 right-4 top-[74px] z-20 max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-[#171d29] shadow-xl sm:right-36 md:right-44">{searching ? <p className="p-4 text-xs text-slate-400">Searching tracked pools…</p> : results.length ? results.map((pool) => <button key={pool.address} type="button" onClick={() => { setSelected(pool); setQuery(pool.name || pool.address); setResults([]); }} className="block w-full border-b border-white/[0.05] px-4 py-3 text-left hover:bg-white/[0.05]"><span className="block text-xs font-semibold text-white">{pool.name || "Tracked Solana pool"}</span><span className="mt-1 block truncate text-[10px] text-slate-500">{pool.address}</span></button>) : <p className="p-4 text-xs text-slate-400">No tracked pool records match “{query.trim()}”.</p>}</div>}
            </div>

            {error && <div role="alert" className="rounded-2xl border border-red-400/20 bg-red-400/5 p-5 text-sm text-red-300">{error}</div>}

            {!report && !error && <div className="grid min-h-[280px] place-items-center rounded-2xl border border-dashed border-white/10 bg-[#11151d]/50 p-8 text-center"><div><Sparkles className="mx-auto text-violet-400"/><p className="mt-4 text-sm font-semibold text-white">Select a real tracked pool</p><p className="mt-2 max-w-md text-xs leading-5 text-slate-500">Search by tracked pair name or pool address. The report will clearly separate observations, calculations, and interpretations.</p></div></div>}

            {report && <ResearchReportView report={report} analyzing={analyzing} refresh={() => analyze(report.pool.address)} copyReport={copyReport}/>}
          </div>
        </section>
      </div>
    </main>
  );
}

function ResearchReportView({ report, analyzing, refresh, copyReport }: { report: ResearchReport; analyzing: boolean; refresh: () => void; copyReport: () => Promise<void> }) {
  const categoryStyle = report.risk.category === "high" ? "text-red-300 border-red-400/20 bg-red-400/5" : report.risk.category === "moderate" ? "text-amber-300 border-amber-400/20 bg-amber-400/5" : report.risk.category === "low" ? "text-emerald-300 border-emerald-400/20 bg-emerald-400/5" : "text-slate-300 border-white/10 bg-white/[0.03]";
  return <div className="space-y-5">
    <p className="text-[10px] leading-5 text-slate-500">Market observations: CoinGecko / GeckoTerminal. Risk and historical changes are calculated from stored Supabase snapshots.</p>
    <div className="flex flex-col justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#11151d] p-5 md:flex-row md:items-center"><div><p className="text-lg font-semibold text-white">{report.pool.name || "Tracked Solana pool"}</p><p className="mt-1 break-all text-[11px] text-slate-500">{report.pool.address}</p><p className="mt-2 text-[10px] text-slate-400">Evidence observed through {date(report.marketPicture.latestObservedAt)} · Report generated {date(report.generatedAt)}</p></div><div className="flex flex-wrap gap-2"><WatchlistButton address={report.pool.address} name={report.pool.name}/><button onClick={refresh} disabled={analyzing} className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs text-slate-300 hover:text-white"><RefreshCw size={14} className={analyzing ? "animate-spin" : ""}/>Refresh</button><button onClick={() => void copyReport()} className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs text-slate-300 hover:text-white"><Copy size={14}/>Copy</button><Link href={poolDetailHref(report.pool.address)} className="flex items-center gap-2 rounded-xl border border-violet-400/20 bg-violet-500/10 px-3 py-2 text-xs text-violet-300">Pool detail <ExternalLink size={14}/></Link></div></div>

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Liquidity" value={usd(report.marketPicture.latestLiquidityUsd)} note={report.marketPicture.latestObservedAt ? `Observed ${date(report.marketPicture.latestObservedAt)}` : "No valid observation"}/><Metric label="24h volume" value={usd(report.marketPicture.latestVolume24hUsd)} note={report.marketPicture.latestObservedAt ? `Observed ${date(report.marketPicture.latestObservedAt)}` : "No valid observation"}/><Metric label="Price" value={usd(report.marketPicture.latestPriceUsd)} note={report.marketPicture.latestObservedAt ? `Observed ${date(report.marketPicture.latestObservedAt)}` : "No valid observation"}/><Metric label="24h transactions" value={report.marketPicture.latestTransactions24h === null ? "Missing" : report.marketPicture.latestTransactions24h.toLocaleString()} note={report.marketPicture.latestTransactionBuys !== null ? `${report.marketPicture.latestTransactionBuys.toLocaleString()} buys · ${report.marketPicture.latestTransactionSells?.toLocaleString() ?? "?"} sells` : "No valid h24 buys/sells"}/></div>

    <div className="grid gap-5 xl:grid-cols-[1fr_1.25fr]"><section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5"><p className="text-sm font-semibold text-white">Risk assessment</p><div className={`mt-4 rounded-xl border p-4 ${categoryStyle}`}><p className="text-xs uppercase tracking-widest">{report.risk.category}</p><p className="mt-2 text-3xl font-bold">{report.risk.score === null ? "Insufficient evidence" : `${report.risk.score}/100`}</p></div><p className="mt-4 text-xs leading-5 text-slate-400">{report.risk.summary}</p><p className="mt-3 text-[10px] leading-5 text-amber-300">This is market/liquidity risk intelligence, not a smart-contract security audit or investment recommendation.</p></section><section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5"><p className="text-sm font-semibold text-white">Evidence breakdown</p><div className="mt-4 space-y-3">{report.risk.dimensions.map((dimension) => <div key={dimension.key} className="rounded-xl border border-white/[0.06] p-3"><div className="flex justify-between gap-3"><p className="text-xs font-semibold text-white">{dimension.label}</p><p className="text-[10px] text-slate-500">{dimension.status === "available" ? `${dimension.score}/100 · weight ${dimension.weight}%` : "Insufficient evidence"}</p></div>{dimension.reasons.map((reason) => <p key={reason} className="mt-2 text-[11px] leading-5 text-slate-400">• {reason}</p>)}</div>)}</div></section></div>

    <section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5"><p className="text-sm font-semibold text-white">Historical changes</p><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Liquidity change" value={change(report.historicalChanges.liquidityUsd)} note={report.historicalChanges.period ? `${date(report.historicalChanges.period.from)} → ${date(report.historicalChanges.period.to)}` : "No comparable observations"}/><Metric label="24h volume change" value={change(report.historicalChanges.volume24hUsd)} note={report.historicalChanges.period ? `${date(report.historicalChanges.period.from)} → ${date(report.historicalChanges.period.to)}` : "No comparable observations"}/><Metric label="Price change" value={change(report.historicalChanges.priceUsd)} note={report.historicalChanges.period ? `${date(report.historicalChanges.period.from)} → ${date(report.historicalChanges.period.to)}` : "No comparable observations"}/><Metric label="Transaction change" value={change(report.historicalChanges.transactionCount24h)} note={report.historicalChanges.period ? `${date(report.historicalChanges.period.from)} → ${date(report.historicalChanges.period.to)}` : "No comparable observations"}/></div></section>

    <div className="grid gap-5 xl:grid-cols-2"><section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5"><p className="text-sm font-semibold text-emerald-300">Positive signals</p><SignalList items={report.positiveSignals} empty="No positive signal is established by the available evidence."/></section><section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5"><p className="text-sm font-semibold text-amber-300">Warning signals</p><SignalList items={report.warningSignals} empty="No warning signal is established by the available evidence."/></section></div>

    <div className="grid gap-5 xl:grid-cols-2"><section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5"><p className="text-sm font-semibold text-white">Data confidence</p><dl className="mt-4 grid grid-cols-2 gap-3 text-xs"><div><dt className="text-slate-500">Observations</dt><dd className="mt-1 text-white">{report.evidence.observationCount}</dd></div><div><dt className="text-slate-500">Snapshots returned</dt><dd className="mt-1 text-white">{report.evidence.snapshotsReturned}</dd></div><div><dt className="text-slate-500">Oldest timestamp</dt><dd className="mt-1 text-white">{date(report.evidence.oldestObservationAt)}</dd></div><div><dt className="text-slate-500">Freshness</dt><dd className="mt-1 text-white">{report.evidence.stale ? `${report.evidence.ageDays?.toFixed(1)} days old · stale` : report.evidence.ageDays !== null ? `${report.evidence.ageDays.toFixed(1)} days old` : "Unknown"}</dd></div></dl><p className="mt-4 text-[11px] leading-5 text-slate-400">Missing fields: {report.evidence.missingFields.join(", ") || "none identified"}</p></section><section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5"><p className="text-sm font-semibold text-white">Survival cohort status</p><p className="mt-3 text-xs text-slate-400">Baseline: {date(report.survival.baselineAt)} · {report.survival.observationCount} successful audit observations</p><div className="mt-4 space-y-2">{report.survival.horizons.map((horizon) => <div key={horizon.days} className="flex justify-between rounded-lg border border-white/[0.06] px-3 py-2 text-xs"><span className="text-slate-400">{horizon.label}</span><span className={horizon.status === "confirmed" ? "text-emerald-300" : "text-amber-300"}>{horizon.status}</span></div>)}</div></section></div>

    <div className="grid gap-5 xl:grid-cols-2"><section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5"><p className="text-sm font-semibold text-white">Unresolved questions</p><SignalList items={report.unresolvedQuestions}/></section><section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5"><p className="text-sm font-semibold text-white">Suggested next investigations</p><SignalList items={report.suggestedInvestigations}/></section></div>

    {report.snapshots.length > 0 && <section className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#11151d]"><div className="border-b border-white/[0.07] p-5"><p className="text-sm font-semibold text-white">Recorded observations</p><p className="mt-1 text-[10px] text-slate-500">Chronological · up to {report.evidence.snapshotLimit} snapshots</p></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="border-b border-white/[0.07] text-slate-500"><tr><th className="p-3">Timestamp</th><th className="p-3">Liquidity</th><th className="p-3">24h volume</th><th className="p-3">Price</th><th className="p-3">Transactions</th></tr></thead><tbody>{[...report.snapshots].reverse().slice(0, 20).map((snapshot) => <tr key={snapshot.observedAt} className="border-b border-white/[0.05] text-slate-300"><td className="p-3 text-slate-500">{date(snapshot.observedAt)}</td><td className="p-3">{usd(snapshot.liquidityUsd)}</td><td className="p-3">{usd(snapshot.volume24hUsd)}</td><td className="p-3">{usd(snapshot.priceUsd)}</td><td className="p-3">{snapshot.transactionActivity?.total ?? "Missing"}</td></tr>)}</tbody></table></div></section>}
  </div>;
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) { return <div className="rounded-xl border border-white/[0.07] bg-[#11151d] p-4"><p className="text-[10px] uppercase tracking-widest text-slate-500">{label}</p><p className="mt-2 text-lg font-semibold text-white">{value}</p><p className="mt-2 text-[10px] leading-4 text-slate-500">{note}</p></div>; }
function SignalList({ items, empty }: { items: string[]; empty?: string }) { return items.length ? <ul className="mt-4 space-y-2">{items.map((item) => <li key={item} className="border-l-2 border-violet-400/40 pl-3 text-[11px] leading-5 text-slate-400">{item}</li>)}</ul> : <p className="mt-4 text-[11px] text-slate-500">{empty || "No unresolved items established."}</p>; }
