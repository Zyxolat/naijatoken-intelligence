import type { Metadata } from "next";
import WatchlistClient from "@/components/watchlist/watchlist-client";

export const metadata: Metadata = {
  title: "Watchlist | NaijaToken Intelligence",
  description: "Persistent browser-local watchlist of tracked Solana pools.",
};

export default function WatchlistPage() {
  return <WatchlistClient />;
}
