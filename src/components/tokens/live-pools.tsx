"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Activity, ExternalLink, RefreshCw } from "lucide-react";

type Pool = {
  id: string;
  type: string;
  attributes: {
    name?: string;
    address?: string;
    base_token_price_usd?: string | null;
    price_change_percentage?: {
      h24?: string | null;
    };
    volume_usd?: {
      h24?: string | null;
    };
    reserve_in_usd?: string | null;
    pool_created_at?: string | null;
  };
};

type PoolResponse = {
  success: boolean;
  fetchedAt?: string;
  data?: Pool[];
  error?: string;
};

function formatUSD(value?: string | null) {
  if (!value || !Number.isFinite(Number(value))) return "—";

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: Number(value) < 1 ? 8 : 2,
  }).format(Number(value));
}

function formatDate(value?: string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString();
}

export default function LivePools() {
  const [pools, setPools] = useState<Pool[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadPools() {
    try {
      setLoading(true);
      setError("");

      const response = await fetch("/api/solana/new-pools", {
        cache: "no-store",
      });

      const result: PoolResponse = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || "Unable to load Solana pools.");
      }

      const uniquePools = new Map<string, Pool>();
      for (const pool of result.data ?? []) {
        const address = pool.attributes.address;
        if (address) uniquePools.set(address, pool);
      }
      setPools([...uniquePools.values()]);
      setFetchedAt(result.fetchedAt ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPools();
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <section className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#11151d]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] p-5 md:px-6">
        <div>
          <p className="text-sm font-semibold text-white">
            Newly Discovered Solana Pools
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Live discovery feed · CoinGecko / GeckoTerminal
          </p>
          <p className="mt-1 text-[10px] text-slate-500">
            Feed fetched: {fetchedAt ? new Date(fetchedAt).toLocaleString() : "not loaded"} · separate from historical snapshots
          </p>
        </div>

        <button
          onClick={loadPools}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5 disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {loading && (
        <div className="p-10 text-center text-sm text-slate-400">
          Loading live Solana pools...
        </div>
      )}

      {error && (
        <div className="p-6 text-sm text-red-400">
          {error}
          <button
            onClick={loadPools}
            className="ml-3 underline"
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !error && pools.length === 0 && (
        <div className="p-10 text-center text-sm text-slate-400">
          No pools were returned by CoinGecko.
        </div>
      )}

      {!loading && !error && pools.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left">
            <thead className="bg-white/[0.02] text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-4">Pool</th>
                <th className="px-5 py-4">Price</th>
                <th className="px-5 py-4">24h Change</th>
                <th className="px-5 py-4">24h Volume</th>
                <th className="px-5 py-4">Liquidity</th>
                <th className="px-5 py-4">Created</th>
                <th className="px-5 py-4">Explorer</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-white/[0.05]">
              {pools.map((pool) => {
                const attributes = pool.attributes;
                const change = Number(
                  attributes.price_change_percentage?.h24
                );

                return (
                  <tr key={attributes.address ?? ""} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-4">
                      <p className="text-xs font-semibold text-white">
                        {attributes.address ? (
                          <Link href={`/pools/${encodeURIComponent(attributes.address)}`} className="hover:text-violet-300">
                            {attributes.name || "Unknown pool"}
                          </Link>
                        ) : (attributes.name || "Unknown pool")}
                      </p>
                      <p className="mt-1 text-[10px] text-slate-500">
                        {attributes.address
                          ? `${attributes.address.slice(0, 6)}...${attributes.address.slice(-5)}`
                          : "Address unavailable"}
                      </p>
                    </td>

                    <td className="px-5 py-4 text-xs text-slate-300">
                      {formatUSD(attributes.base_token_price_usd)}
                    </td>

                    <td className={`px-5 py-4 text-xs ${
                      Number.isFinite(change) && change >= 0
                        ? "text-emerald-400"
                        : "text-red-400"
                    }`}>
                      {Number.isFinite(change)
                        ? `${change > 0 ? "+" : ""}${change.toFixed(2)}%`
                        : "—"}
                    </td>

                    <td className="px-5 py-4 text-xs text-slate-300">
                      {formatUSD(attributes.volume_usd?.h24)}
                    </td>

                    <td className="px-5 py-4 text-xs text-slate-300">
                      {formatUSD(attributes.reserve_in_usd)}
                    </td>

                    <td className="px-5 py-4 text-xs text-slate-400">
                      {formatDate(attributes.pool_created_at)}
                    </td>

                    <td className="px-5 py-4">
                      {attributes.address ? (
                        <a
                          href={`https://solscan.io/account/${encodeURIComponent(attributes.address)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="View pool on Solscan"
                          className="text-violet-400 hover:text-violet-300"
                        >
                          <ExternalLink size={15} />
                        </a>
                      ) : (
                        <Activity size={15} className="text-slate-600" />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="border-t border-white/[0.07] px-5 py-3">
        <p className="text-[10px] text-slate-500">
          Source: CoinGecko / GeckoTerminal. Pool data is not a token safety assessment.
        </p>
      </div>
    </section>
  );
}
