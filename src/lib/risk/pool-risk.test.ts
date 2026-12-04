import { describe, expect, it } from "vitest";
import { assessPoolRisk, type PoolObservation } from "./pool-risk";

const now = new Date("2026-12-02T12:00:00.000Z");
const observation = (overrides: Partial<PoolObservation> = {}): PoolObservation => ({
  observedAt: "2026-12-02T10:00:00.000Z",
  priceUsd: "1",
  volume24hUsd: "100000",
  liquidityUsd: "50000",
  transactions24h: "1000",
  ...overrides,
});

describe("assessPoolRisk", () => {
  it("returns insufficient for no observations", () => {
    const result = assessPoolRisk("1", "addr1", null, [], now);
    expect(result.category).toBe("insufficient");
    expect(result.score).toBeNull();
  });

  it("returns insufficient for one observation", () => {
    const result = assessPoolRisk("1", "addr1", null, [observation()], now);
    expect(result.category).toBe("insufficient");
    expect(result.score).toBeNull();
  });

  it("does not infer liquidity when missing", () => {
    const result = assessPoolRisk("1", "addr1", null, [
      observation({ liquidityUsd: null, observedAt: "2026-12-01T10:00:00Z" }),
      observation({ liquidityUsd: null, observedAt: "2026-12-02T10:00:00Z", volume24hUsd: "50000" }),
    ], now);
    expect(result.dimensions.find((item) => item.key === "liquidity")?.status).toBe("insufficient");
  });

  it("does not infer volume when missing", () => {
    const result = assessPoolRisk("1", "addr1", null, [
      observation({ volume24hUsd: null, observedAt: "2026-12-01T10:00:00Z" }),
      observation({ volume24hUsd: null, observedAt: "2026-12-02T10:00:00Z" }),
    ], now);
    expect(result.dimensions.find((item) => item.key === "volume")?.status).toBe("insufficient");
  });

  it("excludes invalid and zero prices", () => {
    const result = assessPoolRisk("1", "addr1", null, [
      observation({ priceUsd: "0", observedAt: "2026-12-01T10:00:00Z" }),
      observation({ priceUsd: "bad", observedAt: "2026-12-02T10:00:00Z" }),
    ], now);
    expect(result.category).not.toBe("high");
    expect(result.dimensions.find((item) => item.key === "volatility")?.status).toBe("insufficient");
  });

  it("detects a large liquidity decline", () => {
    const result = assessPoolRisk("1", "addr1", null, [
      observation({ liquidityUsd: "100000", observedAt: "2026-12-01T10:00:00Z" }),
      observation({ liquidityUsd: "20000", observedAt: "2026-12-02T10:00:00Z" }),
    ], now);
    const dimension = result.dimensions.find((item) => item.key === "liquidity")!;
    expect(dimension.score).toBeGreaterThanOrEqual(45);
    expect(dimension.reasons.join(" ")).toContain("declined");
  });

  it("detects declining volume", () => {
    const result = assessPoolRisk("1", "addr1", null, [
      observation({ volume24hUsd: "100000", observedAt: "2026-12-01T10:00:00Z" }),
      observation({ volume24hUsd: "25000", observedAt: "2026-12-02T10:00:00Z" }),
    ], now);
    const dimension = result.dimensions.find((item) => item.key === "volume")!;
    expect(dimension.score).toBeGreaterThanOrEqual(35);
  });

  it("detects high price volatility", () => {
    const result = assessPoolRisk("1", "addr1", null, [
      observation({ priceUsd: "1", observedAt: "2026-12-01T10:00:00Z" }),
      observation({ priceUsd: "1.5", observedAt: "2026-12-02T10:00:00Z" }),
    ], now);
    const dimension = result.dimensions.find((item) => item.key === "volatility")!;
    expect(dimension.score).toBe(100);
  });

  it("marks stale observations insufficient", () => {
    const result = assessPoolRisk("1", "addr1", null, [
      observation({ observedAt: "2026-11-01T10:00:00Z" }),
      observation({ observedAt: "2026-11-02T10:00:00Z" }),
    ], now);
    expect(result.category).toBe("insufficient");
    expect(result.summary).toContain("older");
  });

  it("does not classify incomplete evidence as high risk", () => {
    const result = assessPoolRisk("1", "addr1", null, [observation()], now);
    expect(result.category).not.toBe("high");
  });

  it("returns a low or moderate score for normal observations", () => {
    const result = assessPoolRisk("1", "addr1", null, [
      observation({ observedAt: "2026-12-01T10:00:00Z", liquidityUsd: "100000", volume24hUsd: "50000", priceUsd: "1" }),
      observation({ observedAt: "2026-12-02T10:00:00Z", liquidityUsd: "105000", volume24hUsd: "52000", priceUsd: "1.02" }),
    ], now);
    expect(result.category).not.toBe("high");
    expect(result.category).not.toBe("insufficient");
    expect(result.score).not.toBeNull();
  });

  it("deduplicates observations at the same timestamp", () => {
    const result = assessPoolRisk("1", "addr1", null, [
      observation({ observedAt: "2026-12-01T10:00:00Z", liquidityUsd: "100000", volume24hUsd: "100000", priceUsd: "1" }),
      observation({ observedAt: "2026-12-01T10:00:00Z", liquidityUsd: "1", volume24hUsd: "1", priceUsd: "1.1" }),
      observation({ observedAt: "2026-12-02T10:00:00Z", liquidityUsd: "105000", volume24hUsd: "105000", priceUsd: "1.02" }),
    ], now);
    expect(result.observationCount).toBe(2);
  });

  it("does not accept malformed transaction h24 counts", () => {
    const result = assessPoolRisk("1", "addr1", null, [
      observation({ observedAt: "2026-12-01T10:00:00Z", transactions24h: { h24: { buys: "bad", sells: 10 } } }),
      observation({ observedAt: "2026-12-02T10:00:00Z", transactions24h: { h24: { buys: 5, sells: -1 } } }),
    ], now);
    expect(result.dimensions.find((item) => item.key === "transactions")?.status).toBe("insufficient");
  });
});
