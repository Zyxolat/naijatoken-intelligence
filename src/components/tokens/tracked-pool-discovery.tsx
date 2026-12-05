"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import WatchlistButton from "@/components/watchlist/watchlist-button";

type PoolRow = { address: string; name: string | null; priceUsd: number | null; volume24hUsd: number | null; liquidityUsd: number | null; latestObservationAt: string | null; observationCount: number; riskCategory: string; riskScore: number | null };

function usd(value: number | null, compact = true) {
  return value === null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: compact ? "compact" : "standard", maximumFractionDigits: value < 1 ? 6 : 2 }).format(value);
}

export default function TrackedPoolDiscovery() {
  const [q, setQ] = useState("");
  const [risk, setRisk] = useState("all");
  const [sort, setSort] = useState("liquidity");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PoolRow[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      async function fetchPools() {
        try {
          const params = new URLSearchParams({ q, risk, sort, page: String(page), pageSize: "12" });
          const response = await fetch(`/api/pools?${params}`, { cache: "no-store", signal: controller.signal });
          const result = await response.json();
          if (!response.ok || !result.success) throw new Error(result.error || "Unable to load tracked pools.");
          setRows(result.pools); setTotal(result.total); setHasMore(result.hasMore); setError("");
        } catch (caught) {
          if (caught instanceof Error && caught.name === "AbortError") return;
          setError(caught instanceof Error ? caught.message : "Unable to load tracked pools.");
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      }
      void fetchPools();
    }, q ? 300 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [q, risk, sort, page]);

  return <section className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#11151d]">
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/[0.07] p-5">
      <div><p className="text-sm font-semibold text-white">Tracked Pool Discovery</p><p className="mt-1 text-xs text-slate-500">Search stored pair names and pool addresses · {total} matches</p></div>
      <div className="flex flex-wrap gap-2">
        <label className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2"><Search size={14} className="text-slate-500" /><input value={q} onChange={(event) => { setQ(event.target.value); setPage(1); setLoading(true); }} aria-label="Search tracked pair names or addresses" placeholder="Pair name or address" className="w-48 bg-transparent text-xs text-white outline-none placeholder:text-slate-600" /></label>
        <select value={risk} onChange={(event) => { setRisk(event.target.value); setPage(1); setLoading(true); }} className="rounded-lg border border-white/10 bg-[#11151d] px-3 py-2 text-xs text-slate-300"><option value="all">All risk</option><option value="low">Low</option><option value="moderate">Moderate</option><option value="high">High</option><option value="insufficient">Insufficient</option></select>
        <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); setLoading(true); }} className="rounded-lg border border-white/10 bg-[#11151d] px-3 py-2 text-xs text-slate-300"><option value="liquidity">Liquidity</option><option value="volume">Volume</option><option value="risk">Risk score</option><option value="freshness">Freshness</option><option value="price-change">Stored price change</option></select>
      </div>
    </div>
    {loading ? <div className="p-10 text-center text-xs text-slate-500">Loading tracked pools…</div> : error ? <div className="p-6 text-sm text-red-400">{error}</div> : rows.length === 0 ? <div className="p-10 text-center text-xs text-slate-500">No tracked pools match this search. <button onClick={() => { setQ(""); setRisk("all"); setSort("liquidity"); setPage(1); setLoading(true); }} className="ml-1 text-violet-300 underline">Reset filters</button></div> : <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left"><thead className="bg-white/[0.02] text-[10px] uppercase text-slate-500"><tr><th className="px-5 py-3">Pool</th><th className="px-5 py-3">Latest price</th><th className="px-5 py-3">24h volume</th><th className="px-5 py-3">Liquidity</th><th className="px-5 py-3">Risk</th><th className="px-5 py-3">Observations</th><th className="px-5 py-3">Watchlist</th></tr></thead><tbody className="divide-y divide-white/[0.05]">{rows.map((row) => <tr key={row.address} className="hover:bg-white/[0.02]"><td className="px-5 py-4"><Link href={`/pools/${encodeURIComponent(row.address)}`} className="text-xs font-semibold text-violet-300 hover:text-violet-200">{row.name || `${row.address.slice(0, 8)}…${row.address.slice(-6)}`}</Link><p className="mt-1 text-[10px] text-slate-500">{row.address.slice(0, 12)}…{row.address.slice(-8)}</p></td><td className="px-5 py-4 text-xs text-slate-300">{usd(row.priceUsd, false)}</td><td className="px-5 py-4 text-xs text-slate-300">{usd(row.volume24hUsd)}</td><td className="px-5 py-4 text-xs text-slate-300">{usd(row.liquidityUsd)}</td><td className="px-5 py-4 text-xs capitalize text-slate-300">{row.riskCategory === "insufficient" ? "Insufficient" : `${row.riskCategory}${row.riskScore === null ? "" : ` · ${row.riskScore}`}`}</td><td className="px-5 py-4 text-xs text-slate-400">{row.observationCount}</td><td className="px-5 py-4"><WatchlistButton address={row.address} name={row.name}/></td></tr>)}</tbody></table></div>}
    <div className="flex items-center justify-between border-t border-white/[0.07] px-5 py-3"><p className="text-[10px] text-slate-500">Results use latest stored snapshots, not live discovery values.</p><div className="flex gap-2"><button disabled={page === 1 || loading} onClick={() => { setPage((value) => Math.max(1, value - 1)); setLoading(true); }} className="rounded border border-white/10 px-3 py-1.5 text-xs text-slate-300 disabled:opacity-40">Previous</button><button disabled={!hasMore || loading} onClick={() => { setPage((value) => value + 1); setLoading(true); }} className="rounded border border-white/10 px-3 py-1.5 text-xs text-slate-300 disabled:opacity-40">Next</button></div></div>
  </section>;
}
