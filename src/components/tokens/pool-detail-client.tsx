"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import GlobalPoolSearch from "@/components/tokens/global-pool-search";
import { ArrowLeft, Clipboard, ExternalLink, RefreshCw } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { PoolRiskAssessment } from "@/lib/risk/pool-risk";
import WatchlistButton from "@/components/watchlist/watchlist-button";
import { selectLiveMarketSource } from "@/lib/pool-market-source";

type Snapshot = {
  observed_at: string;
  price_usd: number | string | null;
  price_change_24h: number | string | null;
  volume_24h_usd: number | string | null;
  liquidity_usd: number | string | null;
  transactions_24h: unknown;
};

type DetailResponse = {
  success: boolean;
  pool: {
    id: string;
    network: string;
    pool_address: string;
    gecko_pool_id: string | null;
    pool_name: string | null;
    dex_id: string | null;
    pool_created_at: string | null;
  };
  observations: Snapshot[];
  risk: PoolRiskAssessment;
  live: {
    fetchedAt: string;
    name: string | null;
    priceUsd: number | null;
    priceChange24h: number | null;
    volume24hUsd: number | null;
    liquidityUsd: number | null;
    poolCreatedAt: string | null;
  } | null;
  liveError: string | null;
  source: string;
};

type RpcVerification = {
  status: "unverified" | "account_present" | "not_found" | "temporarily_unavailable";
  ownerProgram?: string;
  slot?: number;
  checkedAt?: string;
};

function numberValue(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function usd(value: number | string | null | undefined, compact = false) {
  const number = numberValue(value);
  if (number === null) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: compact ? "compact" : "standard",
    maximumFractionDigits: number < 1 ? 6 : 2,
  }).format(number);
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : date.toLocaleString();
}

function shorten(address: string) {
  return `${address.slice(0, 12)}…${address.slice(-10)}`;
}

function transactionCounts(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const h24 = (value as Record<string, unknown>).h24;
  if (!h24 || typeof h24 !== "object") return null;
  const record = h24 as Record<string, unknown>;
  const buys = Number(record.buys);
  const sells = Number(record.sells);
  return Number.isSafeInteger(buys) && buys >= 0 && Number.isSafeInteger(sells) && sells >= 0
    ? { buys, sells, total: buys + sells }
    : null;
}

function ageHours(timestamp: string | null) {
  if (!timestamp) return null;
  const age = (Date.now() - new Date(timestamp).getTime()) / 3_600_000;
  return Number.isFinite(age) ? Math.max(0, age) : null;
}

export default function PoolDetailClient({ params }: { params: Promise<{ poolAddress: string }> }) {
  const { poolAddress } = use(params);
  const [data, setData] = useState<DetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [verification, setVerification] = useState<RpcVerification>({ status: "unverified" });
  const [verificationLoading, setVerificationLoading] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/pools/${encodeURIComponent(poolAddress)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Unable to load pool intelligence.");
      setData(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load pool intelligence.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    async function fetchDetail() {
      try {
        const response = await fetch(`/api/pools/${encodeURIComponent(poolAddress)}`, { cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || "Unable to load pool intelligence.");
        setData(result);
        setError("");
      } catch (caught) {
        if (caught instanceof Error && caught.name === "AbortError") return;
        setError(caught instanceof Error ? caught.message : "Unable to load pool intelligence.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void fetchDetail();
    return () => controller.abort();
  }, [poolAddress]);

  async function copyAddress() {
    await navigator.clipboard.writeText(poolAddress);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  async function verifyOnChain() {
    setVerificationLoading(true);
    try {
      const response = await fetch(`/api/solana/verify/${encodeURIComponent(poolAddress)}`, { cache: "no-store" });
      const result = await response.json() as { verification?: RpcVerification };
      setVerification(result.verification ?? { status: "temporarily_unavailable" });
    } catch {
      setVerification({ status: "temporarily_unavailable" });
    } finally {
      setVerificationLoading(false);
    }
  }

  if (loading) return <main className="min-h-screen bg-[#090c12] p-6 text-slate-400"><div className="mx-auto max-w-6xl">Loading pool intelligence…</div></main>;
  if (error) return (
    <main className="min-h-screen bg-[#090c12] p-6 text-slate-100">
      <div className="mx-auto max-w-6xl rounded-2xl border border-red-400/20 bg-red-400/5 p-6">
        <p className="text-red-300">{error}</p>
        <div className="mt-4 flex flex-wrap gap-3"><button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-lg border border-red-300/20 px-3 py-2 text-xs text-red-200"><RefreshCw size={14} /> Retry pool data</button><Link href="/" className="inline-flex items-center gap-2 text-xs text-violet-300"><ArrowLeft size={14} /> Back to dashboard</Link></div>
      </div>
    </main>
  );
  if (!data) return null;

  const address = data.pool.pool_address;
  const latest = data.observations.at(-1);
  const latestAge = ageHours(latest?.observed_at ?? null);
  const chartData = data.observations.map((snapshot) => ({
    observedAt: snapshot.observed_at,
    label: new Date(snapshot.observed_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
    price: numberValue(snapshot.price_usd),
    liquidity: numberValue(snapshot.liquidity_usd),
    volume: numberValue(snapshot.volume_24h_usd),
    transactions: (() => {
      const counts = transactionCounts(snapshot.transactions_24h);
      return counts?.total ?? null;
    })(),
  })).filter((point) => Number.isFinite(new Date(point.observedAt).getTime()));

  const liveMarket = selectLiveMarketSource(data.live);
  const marketPrice = liveMarket.price;
  const marketLiquidity = liveMarket.liquidityUsd;
  const marketVolume = liveMarket.volume24hUsd;
  const providerChange = liveMarket.priceChange24h;

  function chart(key: "price" | "liquidity" | "volume" | "transactions", title: string, color: string) {
    const available = chartData.filter((point) => point[key] !== null).length;
    return (
      <section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5">
        <div className="flex items-center justify-between"><p className="text-sm font-semibold text-white">{title}</p><p className="text-[10px] text-slate-500">{available} observations</p></div>
        {available === 0 ? (
          <div className="mt-5 flex h-52 items-center justify-center rounded-xl border border-dashed border-white/[0.06] text-xs text-slate-500">Insufficient historical {title.toLowerCase()} data</div>
        ) : (
          <div className="mt-5 h-52">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <CartesianGrid stroke="#ffffff0c" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 10 }} minTickGap={28} />
                <YAxis axisLine={false} tickLine={false} width={70} tick={{ fill: "#64748b", fontSize: 10 }} tickFormatter={(value: number) => key === "transactions" ? String(value) : usd(value, true)} />
                <Tooltip labelFormatter={(_, payload) => payload?.[0]?.payload?.observedAt ? new Date(payload[0].payload.observedAt).toLocaleString() : ""} formatter={(value) => [key === "transactions" ? String(value) : usd(Number(value), true), title]} contentStyle={{ background: "#171d29", border: "1px solid #ffffff18", borderRadius: 12, color: "#fff" }} />
                <Area type="linear" dataKey={key} connectNulls={false} stroke={color} fill={color} fillOpacity={0.12} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    );
  }

  const warnings: string[] = [];
  if (latestAge !== null && latestAge > 168) warnings.push("The latest stored observation is stale (older than 7 days).");
  if (marketLiquidity !== null && marketLiquidity < 2500) warnings.push("The live provider reports liquidity below $2,500.");
  if (data.observations.length < 2) warnings.push("Very limited observation history: fewer than two stored observations.");
  if (data.risk.dimensions.some((dimension) => dimension.status === "insufficient")) warnings.push("One or more risk dimensions have missing evidence.");

  return (
    <main className="min-h-screen bg-[#090c12] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#090c12]/95 px-5 py-4 backdrop-blur-xl md:px-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 text-xs text-slate-400 hover:text-white"><ArrowLeft size={15} /> Dashboard</Link>
          <GlobalPoolSearch className="order-3 w-full md:order-none md:w-72" />
          <button onClick={load} disabled={loading} className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 p-5 md:p-8">
        <section className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5 md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-400">Solana pool intelligence</p>
              <h1 className="mt-2 text-2xl font-bold text-white md:text-3xl">{data.pool.pool_name || "Tracked pool"}</h1>
              <button onClick={copyAddress} title={address} className="mt-3 flex items-center gap-2 rounded-lg border border-white/[0.08] px-3 py-2 text-[11px] text-slate-300 hover:bg-white/[0.04]">
                <span className="hidden sm:inline">{address}</span><span className="sm:hidden">{shorten(address)}</span><Clipboard size={13} /><span className="text-emerald-300">{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <WatchlistButton address={address} name={data.pool.pool_name} />
              <a href={`https://solscan.io/account/${encodeURIComponent(address)}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg bg-violet-500 px-3 py-2 text-xs font-semibold text-white">Solscan <ExternalLink size={14} /></a>
            </div>
          </div>
          <div className="mt-5 grid gap-3 text-[11px] sm:grid-cols-2 lg:grid-cols-4">
            <div><p className="text-slate-500">Network</p><p className="mt-1 text-slate-200">Solana</p></div>
            <div><p className="text-slate-500">DEX / provider</p><p className="mt-1 truncate text-slate-200">{data.pool.dex_id || "CoinGecko / GeckoTerminal"}</p></div>
            <div><p className="text-slate-500">Pool created</p><p className="mt-1 text-slate-200">{formatDate(data.live?.poolCreatedAt || data.pool.pool_created_at)}</p></div>
            <div><p className="text-slate-500">Source market page</p><a href={`https://www.geckoterminal.com/solana/pools/${encodeURIComponent(address)}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-violet-300">GeckoTerminal <ExternalLink size={11} /></a></div>
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[[`Live price · provider`, marketPrice === null ? "Provider unavailable" : usd(marketPrice)], [`Live 24h change · provider`, providerChange === null ? "Provider unavailable" : `${providerChange > 0 ? "+" : ""}${providerChange.toFixed(2)}%`], [`Live 24h volume · provider`, marketVolume === null ? "Provider unavailable" : usd(marketVolume, true)], [`Live liquidity · provider`, marketLiquidity === null ? "Provider unavailable" : usd(marketLiquidity, true)], [`Latest stored observation`, latest ? formatDate(latest.observed_at) : "No snapshot"]].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-white/[0.07] bg-[#11151d] p-4"><p className="text-[10px] text-slate-500">{label}</p><p className="mt-2 text-sm font-semibold text-white">{value}</p></div>
          ))}
        </section>

        <section className="rounded-xl border border-emerald-400/15 bg-emerald-400/[0.04] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-white">Solana mainnet account check</p>
              <p className="mt-1 text-[11px] text-slate-400" aria-live="polite">
                {verification.status === "unverified" && "Unverified · no RPC request has been made."}
                {verification.status === "account_present" && "Account found on mainnet · pool and DEX remain unverified."}
                {verification.status === "not_found" && "Account not found on Solana mainnet."}
                {verification.status === "temporarily_unavailable" && "Temporarily unavailable · account status could not be checked."}
              </p>
            </div>
            <button type="button" onClick={verifyOnChain} disabled={verificationLoading} className="rounded-lg border border-emerald-300/20 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-300/10 disabled:opacity-50">
              {verificationLoading ? "Checking…" : "Check account"}
            </button>
          </div>
          {verification.status === "account_present" && (
            <div className="mt-3 space-y-1 text-[10px] text-slate-300">
              <p className="break-all font-mono">Owner program ID: {verification.ownerProgram}</p>
              <p>RPC context slot: {verification.slot} · Checked: {formatDate(verification.checkedAt)}</p>
            </div>
          )}
          {verification.status === "not_found" && verification.slot !== undefined && (
            <p className="mt-2 text-[10px] text-slate-400">RPC context slot: {verification.slot} · Checked: {formatDate(verification.checkedAt)}</p>
          )}
          <p className="mt-3 text-[10px] leading-5 text-slate-500">
            Read-only Solana RPC lookup, separate from CoinGecko / GeckoTerminal indexed market data. Account existence and owner do not establish that this is a liquidity pool or identify a DEX.
          </p>
        </section>

        <div className="rounded-xl border border-violet-400/15 bg-violet-400/5 px-4 py-3 text-[10px] leading-5 text-slate-400">
          {data.live ? "Provider-reported live fields are separate from the timestamped Supabase snapshots below." : "Live provider fields are unavailable; provider cards show unavailable, while timestamped stored observations remain separate."}
          {data.liveError ? ` Live error: ${data.liveError}` : ""} Data by CoinGecko / GeckoTerminal.
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          {chart("price", "Price history", "#34d399")}
          {chart("liquidity", "Liquidity history", "#a78bfa")}
          {chart("volume", "Volume history", "#38bdf8")}
          {chart("transactions", "Transaction activity", "#f59e0b")}
        </div>

        <section className="grid gap-5 lg:grid-cols-[1fr_1.5fr]">
          <div className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5">
            <p className="text-sm font-semibold text-white">Explainable risk intelligence</p>
            <div className="mt-5 flex items-end gap-3"><p className="text-4xl font-bold text-white">{data.risk.score ?? "—"}</p><p className="pb-1 text-xs text-slate-400">{data.risk.category === "insufficient" ? "Insufficient evidence" : `${data.risk.category} risk`}</p></div>
            <p className="mt-3 text-[11px] leading-5 text-slate-400">{data.risk.summary}</p>
            <div className="mt-5 space-y-3">
              {data.risk.dimensions.map((dimension) => (
                <details key={dimension.key} className="rounded-xl border border-white/[0.06] p-3"><summary className="cursor-pointer text-xs font-semibold text-slate-200">{dimension.label} · {dimension.status === "insufficient" ? "Insufficient" : `${dimension.score}/100`}</summary><p className="mt-3 text-[10px] leading-5 text-slate-400">Weight: {dimension.weight}%</p><p className="mt-2 text-[10px] leading-5 text-slate-500">{dimension.reasons.join(" ")}</p></details>
              ))}
            </div>
            <p className="mt-4 text-[10px] leading-5 text-amber-300">This is market and liquidity risk intelligence, not a smart-contract security audit, scam determination, or investment recommendation.</p>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5">
            <p className="text-sm font-semibold text-white">Evidence warnings</p>
            {warnings.length === 0 ? <p className="mt-5 text-xs text-slate-500">No configured warning is triggered by the available evidence.</p> : <div className="mt-5 space-y-2">{warnings.map((warning) => <p key={warning} className="rounded-xl border border-amber-400/15 bg-amber-400/5 px-3 py-3 text-[11px] leading-5 text-amber-200">{warning}</p>)}</div>}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#11151d]">
          <div className="border-b border-white/[0.07] p-5"><p className="text-sm font-semibold text-white">Observation history</p><p className="mt-1 text-xs text-slate-500">{data.observations.length} chronological stored observations</p></div>
          {data.observations.length === 0 ? <p className="p-8 text-center text-xs text-slate-500">No stored observations are available.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead className="text-[10px] uppercase text-slate-500"><tr><th className="px-5 py-3">Observed at</th><th className="px-5 py-3">Price</th><th className="px-5 py-3">Liquidity</th><th className="px-5 py-3">24h volume</th><th className="px-5 py-3">Buys / sells</th></tr></thead><tbody className="divide-y divide-white/[0.05]">{[...data.observations].reverse().map((snapshot) => { const counts = transactionCounts(snapshot.transactions_24h); return <tr key={snapshot.observed_at}><td className="px-5 py-3 text-[11px] text-slate-300">{formatDate(snapshot.observed_at)}</td><td className="px-5 py-3 text-[11px] text-slate-300">{usd(snapshot.price_usd)}</td><td className="px-5 py-3 text-[11px] text-slate-300">{usd(snapshot.liquidity_usd, true)}</td><td className="px-5 py-3 text-[11px] text-slate-300">{usd(snapshot.volume_24h_usd, true)}</td><td className="px-5 py-3 text-[11px] text-slate-300">{counts ? `${counts.buys.toLocaleString()} / ${counts.sells.toLocaleString()}` : "Unavailable"}</td></tr>; })}</tbody></table></div>}
        </section>

        <p className="text-[10px] leading-5 text-slate-500">Source: {data.source}. Historical chart gaps are preserved and no missing values are interpolated or invented. Observation count: {data.observations.length}.</p>
      </div>
    </main>
  );
}
