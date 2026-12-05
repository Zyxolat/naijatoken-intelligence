import { describe, expect, it } from "vitest";
import { addPoolSnapshot, type PoolSnapshotHistory, type PoolSnapshotRow } from "./pool-snapshots";

function snapshot(overrides: Partial<PoolSnapshotRow> = {}): PoolSnapshotRow {
  return {
    pool_id: "pool-1",
    observed_at: "2026-12-01T00:00:00.000Z",
    price_usd: "0.25",
    price_change_24h: "4.5",
    volume_24h_usd: "12000",
    liquidity_usd: "80000",
    transactions_24h: { h24: { buys: 4, sells: 3 } },
    ...overrides,
  };
}

describe("addPoolSnapshot", () => {
  it("retains every observation per pool and tracks the latest price change", () => {
    const histories = new Map<string, PoolSnapshotHistory>();
    addPoolSnapshot(histories, snapshot());
    addPoolSnapshot(histories, snapshot({
      observed_at: "2026-12-02T00:00:00.000Z",
      price_usd: "0.3",
      price_change_24h: "8",
    }));
    addPoolSnapshot(histories, snapshot({ pool_id: "pool-2", price_change_24h: null }));

    expect(histories.get("pool-1")).toEqual({
      observations: [
        {
          observedAt: "2026-12-01T00:00:00.000Z",
          priceUsd: "0.25",
          volume24hUsd: "12000",
          liquidityUsd: "80000",
          transactions24h: { h24: { buys: 4, sells: 3 } },
        },
        {
          observedAt: "2026-12-02T00:00:00.000Z",
          priceUsd: "0.3",
          volume24hUsd: "12000",
          liquidityUsd: "80000",
          transactions24h: { h24: { buys: 4, sells: 3 } },
        },
      ],
      latestPriceChange24h: 8,
    });
    expect(histories.get("pool-2")?.observations).toHaveLength(1);
    expect(histories.get("pool-2")?.latestPriceChange24h).toBeNull();
  });

  it("does not expose malformed price changes as market values", () => {
    const histories = new Map<string, PoolSnapshotHistory>();
    addPoolSnapshot(histories, snapshot({ price_change_24h: "unknown" }));

    expect(histories.get("pool-1")?.latestPriceChange24h).toBeNull();
  });
});