export type HistoricalValueSnapshot = {
  observedAt: string;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  priceUsd: number | null;
  transactionCount24h: number | null;
};

export function percentChange(previous: number | null, current: number | null): number | null {
  if (previous === null || current === null || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

export function latestValidValue(snapshots: HistoricalValueSnapshot[], field: "liquidityUsd" | "volume24hUsd" | "priceUsd" | "transactionCount24h"): number | null {
  for (let index = snapshots.length - 1; index >= 0; index -= 1) {
    const value = snapshots[index][field];
    if (value !== null && value > 0) return value;
  }
  return null;
}

export function firstValidValue(snapshots: HistoricalValueSnapshot[], field: "liquidityUsd" | "volume24hUsd" | "priceUsd" | "transactionCount24h"): number | null {
  for (const snapshot of snapshots) {
    const value = snapshot[field];
    if (value !== null && value > 0) return value;
  }
  return null;
}
