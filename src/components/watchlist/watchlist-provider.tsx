"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { addWatchedPool, readWatchlist, removeWatchedPool, writeWatchlist, type WatchedPool } from "@/lib/watchlist/watchlist-storage";

export const WATCHLIST_CHANGED_EVENT = "naijatoken-watchlist-changed";

export type WatchlistContextValue = {
  pools: WatchedPool[];
  isSaved: (address: string) => boolean;
  add: (address: string, name: string | null) => boolean;
  remove: (address: string) => boolean;
};

const WatchlistContext = createContext<WatchlistContextValue | null>(null);

export function WatchlistProvider({ children }: { children: ReactNode }) {
  const [pools, setPools] = useState<WatchedPool[]>(() => {
    if (typeof window === "undefined") return [];
    return readWatchlist();
  });

  useEffect(() => {
    const sync = () => setPools(readWatchlist());
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function add(address: string, name: string | null) {
    const current = readWatchlist(window.localStorage);
    const next = addWatchedPool(current, { address, name });
    if (next.length === current.length && next.some((pool) => pool.address === address)) {
      setPools(current);
      return true;
    }
    const saved = writeWatchlist(window.localStorage, next);
    if (!saved) return false;
    setPools(next);
    window.dispatchEvent(new Event(WATCHLIST_CHANGED_EVENT));
    return true;
  }

  function remove(address: string) {
    const current = readWatchlist(window.localStorage);
    const next = removeWatchedPool(current, address);
    const saved = writeWatchlist(window.localStorage, next);
    if (!saved) return false;
    setPools(next);
    window.dispatchEvent(new Event(WATCHLIST_CHANGED_EVENT));
    return true;
  }

  return (
    <WatchlistContext.Provider value={{ pools, isSaved: (address) => pools.some((pool) => pool.address === address), add, remove }}>
      {children}
    </WatchlistContext.Provider>
  );
}

export function useWatchlist() {
  const context = useContext(WatchlistContext);
  if (!context) throw new Error("useWatchlist must be used within WatchlistProvider.");
  return context;
}
