export type LiveMarketSource = {
  priceUsd: number | null;
  priceChange24h: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
} | null;

export function selectLiveMarketSource(live: LiveMarketSource) {
  return {
    price: live?.priceUsd ?? null,
    priceChange24h: live?.priceChange24h ?? null,
    volume24hUsd: live?.volume24hUsd ?? null,
    liquidityUsd: live?.liquidityUsd ?? null,
  };
}
