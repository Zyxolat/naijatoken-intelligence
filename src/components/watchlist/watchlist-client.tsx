"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Activity, Eye, LayoutDashboard, Menu, RefreshCw, Search, Sparkles, X, Compass, Cpu, Wallet, Zap } from "lucide-react";
import { useWatchlist } from "./watchlist-provider";
import { poolDetailHref, workspaceDestinations } from "@/lib/workspace-navigation";
import { isValidSolanaPoolAddress } from "@/lib/pool-address";

type Change = { status: "increased" | "decreased" | "unchanged" | "missing" | "baseline"; previousValue: number | null; currentValue: number | null; previousAt: string | null; currentAt: string | null; absoluteDifference: number | null; percentageDifference: number | null; summary: string };
type Entry = { address: string; name: string | null; dexId: string | null; latestLiquidityUsd: number | null; latestVolume24hUsd: number | null; latestPriceUsd: number | null; latestObservedAt: string | null; observationCount: number; riskCategory: "low" | "moderate" | "high" | "insufficient"; riskScore: number | null; previousRiskCategory: "low" | "moderate" | "high" | "insufficient" | null; riskCategoryChanged: boolean; fresh: boolean; stale: boolean; liquidityChange: Change; volumeChange: Change; priceChange: Change; transactionChange: Change };

const navIcons = { Overview: LayoutDashboard, "Discover Tokens": Compass, "Survival Intelligence": Activity, "Research Assistant": Sparkles, Watchlist: Eye, "Intelligence Engine": Cpu };

function usd(value: number | null) { return value === null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: value >= 10000 ? "compact" : "standard", maximumFractionDigits: value < 1 ? 8 : 2 }).format(value); }
function date(value: string | null) { return value ? new Date(value).toLocaleString() : "No observation"; }

export default function WatchlistClient() {
  const { pools, isSaved, add, remove } = useWatchlist();
  const [mobileMenu, setMobileMenu] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [settledRequestKey, setSettledRequestKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [risk, setRisk] = useState("all");
  const [sort, setSort] = useState("freshness");
  const [addAddress, setAddAddress] = useState("");
  const [addError, setAddError] = useState("");
  const addresses = pools.map((pool) => pool.address).join(",");
  const requestKey = `${refreshKey}:${addresses}`;
  const loading = Boolean(addresses) && settledRequestKey !== requestKey;
  const currentEntries = useMemo(() => settledRequestKey === requestKey ? entries : [], [entries, requestKey, settledRequestKey]);

  function load() {
    setRefreshKey((current) => current + 1);
  }

  useEffect(() => {
    if (!addresses) return;

    const controller = new AbortController();
    async function fetchEntries() {
      try {
        const response = await fetch(`/api/watchlist?addresses=${encodeURIComponent(addresses)}`, { cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || "Unable to load Watchlist observations.");
        setEntries(result.entries ?? []);
        setGeneratedAt(result.generatedAt ?? null);
        setError("");
      } catch (caught) {
        if (caught instanceof Error && caught.name === "AbortError") return;
        setError(caught instanceof Error ? caught.message : "Unable to load Watchlist observations.");
      } finally {
        if (!controller.signal.aborted) setSettledRequestKey(`${refreshKey}:${addresses}`);
      }
    }
    void fetchEntries();
    return () => controller.abort();
  }, [addresses, refreshKey]);

  function submitAddress(event: FormEvent) {
    event.preventDefault();
    const address = addAddress.trim();
    if (!isValidSolanaPoolAddress(address)) { setAddError("Enter a valid 32-byte Solana pool address."); return; }
    if (isSaved(address)) { setAddError("This pool is already in your Watchlist."); return; }
    if (!add(address, null)) { setAddError("Browser storage is unavailable. Watchlist entries could not be saved."); return; }
    setAddAddress(""); setAddError("");
  }

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const result = currentEntries.filter((entry) => {
      const matchesQuery = !normalized || (entry.name ?? "").toLowerCase().includes(normalized) || entry.address.toLowerCase().includes(normalized) || (entry.dexId ?? "").toLowerCase().includes(normalized);
      return matchesQuery && (risk === "all" || entry.riskCategory === risk);
    });
    return [...result].sort((a, b) => {
      if (sort === "name") return (a.name ?? a.address).localeCompare(b.name ?? b.address);
      if (sort === "liquidity") return (b.latestLiquidityUsd ?? -1) - (a.latestLiquidityUsd ?? -1);
      if (sort === "volume") return (b.latestVolume24hUsd ?? -1) - (a.latestVolume24hUsd ?? -1);
      if (sort === "risk") { const rank = { low: 1, moderate: 2, high: 3, insufficient: 0 }; return rank[b.riskCategory] - rank[a.riskCategory]; }
      return (b.latestObservedAt ?? "").localeCompare(a.latestObservedAt ?? "");
    });
  }, [currentEntries, query, risk, sort]);

  const freshCount = currentEntries.filter((entry) => entry.fresh).length;
  const staleCount = currentEntries.filter((entry) => entry.stale).length;
  const insufficientCount = currentEntries.filter((entry) => entry.riskCategory === "insufficient").length;
  const riskChangedCount = currentEntries.filter((entry) => entry.riskCategoryChanged).length;
  const navItems = workspaceDestinations.map((item) => ({ ...item, icon: navIcons[item.label] }));

  return <main className="min-h-screen bg-[#090c12] text-slate-200"><div className="flex min-h-screen">{mobileMenu && <button aria-label="Close navigation" onClick={() => setMobileMenu(false)} className="fixed inset-0 z-40 bg-black/60 lg:hidden" />}<aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-white/[0.07] bg-[#0d1119] p-5 transition-transform lg:static lg:translate-x-0 ${mobileMenu ? "translate-x-0" : "-translate-x-full"}`}><div className="flex items-center justify-between"><Link href="/" className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-emerald-400"><Zap size={22}/></div><div><h1 className="text-sm font-bold text-white">NAIJATOKEN</h1><p className="text-[10px] tracking-[0.25em] text-violet-400">INTELLIGENCE</p></div></Link><button onClick={() => setMobileMenu(false)} className="text-slate-400 lg:hidden" aria-label="Close menu"><X size={20}/></button></div><nav className="mt-10 space-y-1">{navItems.map((item) => { const Icon = item.icon; const active = item.label === "Watchlist"; if (item.href) return <Link key={item.label} href={item.href} onClick={() => setMobileMenu(false)} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm ${active ? "bg-violet-500/15 text-violet-300" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`}><Icon size={18}/>{item.label}</Link>; return <button key={item.label} disabled className="flex w-full cursor-not-allowed items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-600 opacity-45"><Icon size={18}/>{item.label}<span className="ml-auto text-[9px]">Unavailable</span></button>; })}</nav><div className="mt-auto rounded-2xl border border-violet-400/15 bg-violet-500/5 p-4"><p className="text-xs font-semibold text-violet-300">Browser-local Watchlist</p><p className="mt-2 text-xs leading-5 text-slate-400">Saved on this browser; no account or wallet is required.</p></div></aside>

<section className="min-w-0 flex-1"><header className="sticky top-0 z-30 flex min-h-[72px] items-center justify-between gap-3 border-b border-white/[0.07] bg-[#090c12]/90 px-5 py-3 backdrop-blur-xl md:px-8"><div className="flex items-center gap-3"><button onClick={() => setMobileMenu(true)} className="text-slate-300 lg:hidden" aria-label="Open menu"><Menu size={22}/></button><div><p className="text-xs text-slate-500">Workspace / Watchlist</p><h2 className="text-sm font-semibold text-white md:text-base">Pool Monitoring</h2></div></div><button disabled className="hidden cursor-not-allowed items-center gap-2 rounded-xl bg-violet-500/40 px-3 py-2 text-xs text-white/60 sm:flex"><Wallet size={15}/>Wallet unavailable</button></header>
<div className="mx-auto max-w-[1500px] space-y-6 p-5 md:p-8"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-300">Saved pool monitoring</p><h1 className="text-2xl font-bold text-white md:text-3xl">Watchlist</h1><p className="mt-2 text-sm text-slate-400">{pools.length} saved pool{pools.length === 1 ? "" : "s"} · Stored in this browser</p></div><button onClick={load} disabled={loading} className="flex items-center justify-center gap-2 self-start rounded-xl border border-white/10 px-4 py-3 text-xs text-slate-300"><RefreshCw size={14} className={loading ? "animate-spin" : ""}/>Refresh</button></div>

<form onSubmit={submitAddress} className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-4"><div className="flex flex-col gap-3 sm:flex-row"><label className="flex-1"><span className="sr-only">Solana pool address</span><input value={addAddress} onChange={(event) => { setAddAddress(event.target.value); setAddError(""); }} placeholder="Add a valid Solana pool address" className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 text-xs text-white outline-none placeholder:text-slate-500 focus:border-violet-400/50"/></label><button type="submit" className="h-11 rounded-xl bg-violet-500 px-5 text-xs font-semibold text-white">Add pool</button></div>{addError && <p role="alert" className="mt-3 text-xs text-red-300">{addError}</p>}</form>

<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><Metric label="Total saved" value={String(pools.length)} note="Browser-local entries"/><Metric label="Fresh observations" value={String(freshCount)} note="Observed within 7 days"/><Metric label="Stale observations" value={String(staleCount)} note="Older than 7 days"/><Metric label="Insufficient risk" value={String(insufficientCount)} note="Existing risk evidence is incomplete"/><Metric label="Risk category changed" value={String(riskChangedCount)} note="Compared between assessments"/></div>

<div className="flex flex-wrap gap-2 rounded-2xl border border-white/[0.07] bg-[#11151d] p-4"><label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-white/10 px-3"><Search size={14} className="text-slate-500"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, DEX, or address" className="h-10 w-full bg-transparent text-xs text-white outline-none placeholder:text-slate-500"/></label><select value={risk} onChange={(event) => setRisk(event.target.value)} className="rounded-lg border border-white/10 bg-[#11151d] px-3 text-xs text-slate-300"><option value="all">All risk</option><option value="low">Low</option><option value="moderate">Moderate</option><option value="high">High</option><option value="insufficient">Insufficient</option></select><select value={sort} onChange={(event) => setSort(event.target.value)} className="rounded-lg border border-white/10 bg-[#11151d] px-3 text-xs text-slate-300"><option value="freshness">Most recently observed</option><option value="name">Name</option><option value="liquidity">Liquidity</option><option value="volume">24h volume</option><option value="risk">Risk category</option></select></div>

{pools.length === 0 ? <EmptyState/> : loading ? <div className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-10 text-center text-xs text-slate-500">Loading Watchlist observations…</div> : error ? <div role="alert" className="rounded-2xl border border-red-400/20 bg-red-400/5 p-6 text-sm text-red-300"><p>{error}</p><button type="button" onClick={load} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-red-300/20 px-3 py-2 text-xs text-red-200"><RefreshCw size={14}/>Retry observations</button></div> : filtered.length === 0 ? <div className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-10 text-center text-xs text-slate-500">No saved pools match these filters.</div> : <div className="grid gap-4 xl:grid-cols-2">{filtered.map((entry) => <EntryCard key={entry.address} entry={entry} remove={remove}/>)}</div>}
<p className="text-[10px] text-slate-500">Last refreshed: {date(generatedAt)} · Data is sourced from Supabase stored observations and is not continuous real-time monitoring.</p><p className="text-[10px] leading-5 text-slate-500">Market observations from CoinGecko / GeckoTerminal are stored in Supabase; changes and risk are calculated by this app.</p></div></section></div></main>;
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) { return <div className="rounded-xl border border-white/[0.07] bg-[#11151d] p-4"><p className="text-[10px] uppercase tracking-widest text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-white">{value}</p><p className="mt-2 text-[10px] text-slate-500">{note}</p></div>; }
function EmptyState() { return <div className="grid min-h-[300px] place-items-center rounded-2xl border border-dashed border-white/10 bg-[#11151d]/50 p-8 text-center"><div><Eye className="mx-auto text-violet-400"/><p className="mt-4 text-sm font-semibold text-white">Your Watchlist is empty</p><p className="mt-2 max-w-md text-xs leading-5 text-slate-500">Add a pool from Discovery, Pool Detail, or Research Assistant, or enter a valid Solana pool address above.</p></div></div>; }

function EntryCard({ entry, remove }: { entry: Entry; remove: (address: string) => boolean }) { return <article className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-white">{entry.name || "Tracked Solana pool"}</p><p className="mt-1 break-all text-[10px] text-slate-500">{entry.address}</p><p className="mt-2 text-[10px] text-slate-400">DEX: {entry.dexId || "Not identified"}</p></div><span className={`shrink-0 rounded-lg border px-2 py-1 text-[10px] capitalize ${entry.riskCategory === "high" ? "border-red-400/20 text-red-300" : entry.riskCategory === "moderate" ? "border-amber-400/20 text-amber-300" : entry.riskCategory === "low" ? "border-emerald-400/20 text-emerald-300" : "border-white/10 text-slate-400"}`}>{entry.riskCategory === "insufficient" ? "Insufficient" : entry.riskCategory}</span></div><div className="mt-4 grid grid-cols-2 gap-3"><Metric label="Liquidity" value={usd(entry.latestLiquidityUsd)} note="Latest valid value"/><Metric label="24h volume" value={usd(entry.latestVolume24hUsd)} note="Latest value"/><Metric label="Price" value={usd(entry.latestPriceUsd)} note="Latest positive value"/><Metric label="Observations" value={String(entry.observationCount)} note={date(entry.latestObservedAt)} /></div><div className="mt-4 space-y-2">{[entry.liquidityChange, entry.volumeChange, entry.priceChange, entry.transactionChange].map((change) => <p key={change.summary} className="rounded-lg border border-white/[0.05] px-3 py-2 text-[10px] leading-4 text-slate-400">{change.summary}</p>)}</div>{entry.stale && <p className="mt-3 text-[10px] text-amber-300">Latest observation is stale; recorded evidence may no longer be current.</p>}<div className="mt-5 flex flex-wrap gap-2"><Link href={poolDetailHref(entry.address)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300">Pool detail</Link><Link href="/research" className="rounded-lg border border-violet-400/20 bg-violet-500/10 px-3 py-2 text-xs text-violet-300">Open Research</Link><button onClick={() => { if (window.confirm("Remove this pool from your Watchlist?")) remove(entry.address); }} className="ml-auto rounded-lg border border-red-400/20 px-3 py-2 text-xs text-red-300">Remove</button></div></article>; }
