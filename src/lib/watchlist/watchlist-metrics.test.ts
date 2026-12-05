import { describe, expect, it } from "vitest";
import { compareLatestValues, isObservationFresh, riskCategoryChanged } from "./watchlist-metrics";

const rows = (overrides: Partial<{ observedAt: string; priceUsd: number | null; volume24hUsd: number | null; liquidityUsd: number | null; transactions24h: unknown }>[] = []) => overrides.map((item, index) => ({
  observedAt: item.observedAt ?? `2026-12-0${index + 1}T12:00:00Z`,
  priceUsd: item.priceUsd ?? null,
  volume24hUsd: item.volume24hUsd ?? null,
  liquidityUsd: item.liquidityUsd ?? null,
  transactions24h: item.transactions24h ?? null,
}));

describe("watchlist metrics", () => {
  it("calculates liquidity change from two valid comparable observations", () => {
    const change = compareLatestValues(rows([
      { liquidityUsd: 100 },
      { liquidityUsd: 80 },
    ]), "liquidity", "Liquidity");
    expect(change.status).toBe("decreased");
    expect(change.absoluteDifference).toBe(-20);
    expect(change.percentageDifference).toBe(-20);
  });

  it("does not percentage-change a zero baseline", () => {
    const change = compareLatestValues(rows([
      { volume24hUsd: 0 },
      { volume24hUsd: 50 },
    ]), "volume", "24h volume");
    expect(change.absoluteDifference).toBe(50);
    expect(change.percentageDifference).toBeNull();
  });

  it("does not treat missing values as zero", () => {
    const change = compareLatestValues(rows([
      { priceUsd: null },
      { priceUsd: null },
    ]), "price", "Price");
    expect(change.status).toBe("missing");
  });

  it("does not create a trend from one observation", () => {
    const change = compareLatestValues(rows([{ liquidityUsd: 100 }]), "liquidity", "Liquidity");
    expect(change.status).toBe("baseline");
  });

  it("deduplicates duplicate timestamps", () => {
    const change = compareLatestValues([
      { observedAt: "2026-12-01T00:00:00Z", liquidityUsd: 100, volume24hUsd: null, priceUsd: null, transactions24h: null },
      { observedAt: "2026-12-01T00:00:00Z", liquidityUsd: 20, volume24hUsd: null, priceUsd: null, transactions24h: null },
      { observedAt: "2026-12-02T00:00:00Z", liquidityUsd: 50, volume24hUsd: null, priceUsd: null, transactions24h: null },
    ], "liquidity", "Liquidity");
    expect(change.previousValue).toBe(20);
    expect(change.currentValue).toBe(50);
  });

  it("detects risk category changes", () => {
    expect(riskCategoryChanged({ category: "low" } as never, { category: "high" } as never)).toBe(true);
  });

  it("marks observations stale after seven days", () => {
    expect(isObservationFresh("2026-12-01T00:00:00Z", new Date("2026-12-09T00:00:00Z"))).toBe(false);
  });

  it("calculates positive price changes and preserves timestamps", () => {
    const change = compareLatestValues([
      { observedAt: "2026-12-01T00:00:00Z", priceUsd: 2, volume24hUsd: null, liquidityUsd: null, transactions24h: null },
      { observedAt: "2026-12-02T00:00:00Z", priceUsd: 2.5, volume24hUsd: null, liquidityUsd: null, transactions24h: null },
    ], "price", "Price");
    expect(change.status).toBe("increased");
    expect(change.absoluteDifference).toBe(0.5);
    expect(change.percentageDifference).toBe(25);
    expect(change.previousAt).toBe("2026-12-01T00:00:00Z");
    expect(change.currentAt).toBe("2026-12-02T00:00:00Z");
  });

  it("calculates transaction activity from valid h24 JSON", () => {
    const change = compareLatestValues([
      { observedAt: "2026-12-01T00:00:00Z", liquidityUsd: null, volume24hUsd: null, priceUsd: null, transactions24h: { h24: { buys: 12, sells: 8 } } },
      { observedAt: "2026-12-02T00:00:00Z", liquidityUsd: null, volume24hUsd: null, priceUsd: null, transactions24h: { h24: { buys: 18, sells: 12 } } },
    ], "transactions", "Transaction activity");
    expect(change.status).toBe("increased");
    expect(change.absoluteDifference).toBe(10);
    expect(change.percentageDifference).toBe(50);
  });
});
