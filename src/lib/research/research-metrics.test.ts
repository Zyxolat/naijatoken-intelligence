import { describe, expect, it } from "vitest";
import { firstValidValue, latestValidValue, percentChange } from "./research-metrics";

const snapshots = [
  { observedAt: "2026-12-01T00:00:00Z", liquidityUsd: null, volume24hUsd: 100, priceUsd: 1, transactionCount24h: 10 },
  { observedAt: "2026-12-02T00:00:00Z", liquidityUsd: 50, volume24hUsd: null, priceUsd: 1.5, transactionCount24h: 0 },
  { observedAt: "2026-12-03T00:00:00Z", liquidityUsd: 75, volume24hUsd: 150, priceUsd: null, transactionCount24h: 20 },
];

describe("research metrics", () => {
  it("calculates a traceable percentage change", () => {
    expect(percentChange(50, 75)).toBe(50);
  });

  it("does not calculate from a zero or missing baseline", () => {
    expect(percentChange(0, 75)).toBeNull();
    expect(percentChange(null, 75)).toBeNull();
  });

  it("finds latest and first positive comparable values", () => {
    expect(firstValidValue(snapshots, "liquidityUsd")).toBe(50);
    expect(latestValidValue(snapshots, "liquidityUsd")).toBe(75);
  });

  it("does not substitute missing values", () => {
    expect(firstValidValue(snapshots, "liquidityUsd")).not.toBe(0);
    expect(latestValidValue([{ observedAt: "2026-12-01T00:00:00Z", liquidityUsd: null, volume24hUsd: null, priceUsd: null, transactionCount24h: null }], "volume24hUsd")).toBeNull();
  });
});
