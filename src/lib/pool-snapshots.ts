import type { PoolObservation } from "@/lib/risk/pool-risk";

export type PoolSnapshotRow = {
  pool_id: string;
  observed_at: string;
  price_usd: number | string | null;
  price_change_24h: number | string | null;
  volume_24h_usd: number | string | null;
  liquidity_usd: number | string | null;
  transactions_24h: unknown;
};

export type PoolSnapshotHistory = {
  observations: PoolObservation[];
  latestPriceChange24h: number | null;
};

export function addPoolSnapshot(
  histories: Map<string, PoolSnapshotHistory>,
  row: PoolSnapshotRow
): void {
  const history = histories.get(row.pool_id) ?? {
    observations: [],
    latestPriceChange24h: null,
  };
  const priceChange = row.price_change_24h === null ? null : Number(row.price_change_24h);

  history.observations.push({
    observedAt: row.observed_at,
    priceUsd: row.price_usd,
    volume24hUsd: row.volume_24h_usd,
    liquidityUsd: row.liquidity_usd,
    transactions24h: row.transactions_24h,
  });
  history.latestPriceChange24h = priceChange !== null && Number.isFinite(priceChange)
    ? priceChange
    : null;
  histories.set(row.pool_id, history);
}