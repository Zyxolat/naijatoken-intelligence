"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { poolDetailHref } from "@/lib/workspace-navigation";

type SearchResult = {
  address: string;
  name: string | null;
};

export default function GlobalPoolSearch({ className = "" }: { className?: string }) {
  const router = useRouter();
  const resultsId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ q: normalizedQuery, pageSize: "8", lookup: "1" });
        const response = await fetch(`/api/pools?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok || !result.success || !Array.isArray(result.pools)) {
          throw new Error("Search is temporarily unavailable.");
        }
        setResults(result.pools.map((pool: SearchResult) => ({
          address: pool.address,
          name: pool.name,
        })));
        setSubmitted(true);
      } catch (caught) {
        if (caught instanceof Error && caught.name === "AbortError") return;
        setError(caught instanceof Error ? caught.message : "Search is temporarily unavailable.");
        setResults([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.trim()) {
      inputRef.current?.focus();
      return;
    }
    setSubmitted(true);
    if (results[0]) router.push(poolDetailHref(results[0].address));
  }

  return (
    <div className={`relative ${className}`}>
      <form onSubmit={submitSearch} role="search">
        <label className="flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 focus-within:border-violet-400/50">
          <button type="submit" aria-label="Search pools" className="shrink-0 text-slate-500 hover:text-violet-300">
            <Search size={15} />
          </button>
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setResults([]);
              setError("");
              setSubmitted(false);
              setLoading(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setQuery("");
                setResults([]);
                setError("");
                setSubmitted(false);
                inputRef.current?.blur();
              }
            }}
            aria-label="Search tracked pools by pair name or address"
            aria-controls={resultsId}
            autoComplete="off"
            placeholder="Search pair name or address"
            className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-slate-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => { setQuery(""); setResults([]); setError(""); setSubmitted(false); inputRef.current?.focus(); }}
              aria-label="Clear search"
              className="text-[10px] text-slate-500 hover:text-white"
            >
              Clear
            </button>
          )}
        </label>
      </form>
      {query.trim() && (
        <div id={resultsId} className="absolute left-0 right-0 top-full z-[60] mt-2 max-h-80 overflow-y-auto rounded-xl border border-white/10 bg-[#11151d] shadow-xl">
          {loading ? (
            <p role="status" className="p-4 text-xs text-slate-400">Searching tracked pools…</p>
          ) : error ? (
            <p role="alert" className="p-4 text-xs text-red-300">{error}</p>
          ) : results.length > 0 ? (
            <ul>
              {results.map((pool) => (
                <li key={pool.address}>
                  <Link
                    href={poolDetailHref(pool.address)}
                    onClick={() => setQuery("")}
                    className="block border-b border-white/[0.05] px-4 py-3 last:border-0 hover:bg-white/[0.05] focus:bg-white/[0.05] focus:outline-none"
                  >
                    <span className="block truncate text-xs font-semibold text-white">{pool.name || "Tracked Solana pool"}</span>
                    <span className="mt-1 block truncate text-[10px] text-slate-500">{pool.address}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : submitted ? (
            <p className="p-4 text-xs text-slate-400">No tracked pools match “{query.trim()}”.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}