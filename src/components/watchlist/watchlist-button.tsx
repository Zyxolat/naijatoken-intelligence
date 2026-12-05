"use client";

import { Check, Plus } from "lucide-react";
import { useWatchlist } from "./watchlist-provider";

export default function WatchlistButton({ address, name, className = "" }: { address: string; name: string | null; className?: string }) {
  const watchlist = useWatchlist();
  const saved = watchlist.isSaved(address);

  function toggle() {
    if (saved) {
      if (window.confirm("Remove this pool from your Watchlist?")) watchlist.remove(address);
    } else {
      watchlist.add(address, name);
    }
  }

  return (
    <button type="button" onClick={toggle} aria-pressed={saved} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${saved ? "border-emerald-400/20 bg-emerald-400/5 text-emerald-300" : "border-violet-400/20 bg-violet-500/10 text-violet-300"} ${className}`}>
      {saved ? <Check size={14} /> : <Plus size={14} />}
      {saved ? "Saved" : "Add to Watchlist"}
    </button>
  );
}
