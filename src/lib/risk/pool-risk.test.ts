import { describe, expect, it } from "vitest";
import {
  assessPoolRisk,
  normalizeTransactionActivity,
  riskCategoryForScore,
  type PoolObservation,
} from "./pool-risk";

const now = new Date("2026-12-03T12:00:00.000Z");
const transactions = (buys: number, sells: number) => ({
  m5: { buys: 0, sells: 0 },
  h1: { buys, sells },
  h24: { buys, sells, buyers: 7, sellers: 6, unique_traders: 8 },
});
const observation = (overrides: Partial<PoolObservation> = {}): PoolObservation => ({
  observedAt: "2026-12-03T10:00:00.000Z",
  priceUsd: "1",
  volume24hUsd: "100000",
  liquidityUsd: "50000",
  transactions24h: transactions(50, 50),
  ...overrides,
});
const assess = (observations: PoolObservation[], address = "pool-address", name: string | null = null) =>
  assessPoolRisk(address, name, observations, now);

describe("normalizeTransactionActivity", () => {
  it("reads actual GeckoTerminal windowed JSONB from h24 only", () => {
    expect(normalizeTransactionActivity({
      m5: { buys: 1, sells: 0 },
      h1: { buys: 10, sells: 3 },
      h24: { buys: 38, sells: 30, buyers: 7, sellers: 6, unique_traders: 8 },
    })).toEqual({ buys: 38, sells: 30, total: 68 });
  });

  it("accepts integer count strings and zero counts", () => {
    expect(normalizeTransactionActivity({ h24: { buys: "0", sells: "12" } }))
      .toEqual({ buys: 0, sells: 12, total: 12 });
  });

  it.each([
    null,
    undefined,
    [],
    "not-json",
    { h1: { buys: 3, sells: 2 } },
    { h24: null },
    { h24: { buys: 1 } },
    { h24: { buys: "", sells: 1 } },
    { h24: { buys: -1, sells: 1 } },
    { h24: { buys: 1.5, sells: 1 } },
    { h24: { buys: "bad", sells: 1 } },
  ])("rejects missing or malformed activity: %j", (value) => {
    expect(normalizeTransactionActivity(value)).toBeNull();
  });
});

describe("assessPoolRisk", () => {
  it("returns insufficient for no observations or only one observation", () => {
    expect(assess([], "empty").category).toBe("insufficient");
    expect(assess([observation()], "one").score).toBeNull();
  });

  it("does not infer liquidity or volume when either dimension is missing", () => {
    const noLiquidity = assess([
      observation({ liquidityUsd: null, observedAt: "2026-12-02T10:00:00Z" }),
      observation({ liquidityUsd: null, observedAt: "2026-12-03T10:00:00Z" }),
    ]);
    const noVolume = assess([
      observation({ volume24hUsd: null, observedAt: "2026-12-02T10:00:00Z" }),
      observation({ volume24hUsd: null, observedAt: "2026-12-03T10:00:00Z" }),
    ]);
    expect(noLiquidity.dimensions.find((item) => item.key === "liquidity")?.score).toBeNull();
    expect(noVolume.dimensions.find((item) => item.key === "volume")?.score).toBeNull();
  });

  it("does not score when both liquidity and volume history are missing", () => {
    const result = assess([
      observation({ liquidityUsd: null, volume24hUsd: null, observedAt: "2026-12-02T10:00:00Z" }),
      observation({ liquidityUsd: null, volume24hUsd: null, observedAt: "2026-12-03T10:00:00Z" }),
    ]);
    expect(result.category).toBe("insufficient");
    expect(result.missingEvidence.join(" ")).toContain("liquidity or 24-hour volume");
  });

  it("excludes invalid and zero prices from the minimum evidence", () => {
    const result = assess([
      observation({ priceUsd: "0", observedAt: "2026-12-02T10:00:00Z" }),
      observation({ priceUsd: "bad", observedAt: "2026-12-03T10:00:00Z" }),
    ]);
    expect(result.category).toBe("insufficient");
    expect(result.dimensions.find((item) => item.key === "volatility")?.status).toBe("insufficient");
  });

  it("detects a large liquidity decline and includes observed values", () => {
    const result = assess([
      observation({ liquidityUsd: "100000", observedAt: "2026-12-02T10:00:00Z" }),
      observation({ liquidityUsd: "20000", observedAt: "2026-12-03T10:00:00Z" }),
    ]);
    const dimension = result.dimensions.find((item) => item.key === "liquidity")!;
    expect(dimension.score).toBeGreaterThanOrEqual(45);
    expect(dimension.reasons.join(" ")).toContain("declined");
    expect(dimension.evidence.join(" ")).toContain("100,000");
  });

  it("detects declining volume", () => {
    const result = assess([
      observation({ volume24hUsd: "100000", observedAt: "2026-12-02T10:00:00Z" }),
      observation({ volume24hUsd: "25000", observedAt: "2026-12-03T10:00:00Z" }),
    ]);
    expect(result.dimensions.find((item) => item.key === "volume")?.score).toBeGreaterThanOrEqual(35);
  });

  it("detects high price volatility", () => {
    const result = assess([
      observation({ priceUsd: "1", observedAt: "2026-12-02T10:00:00Z" }),
      observation({ priceUsd: "1.5", observedAt: "2026-12-03T10:00:00Z" }),
    ]);
    expect(result.dimensions.find((item) => item.key === "volatility")?.score).toBe(100);
  });

  it("scores h24 buy/sell decline from two timestamped snapshots", () => {
    const result = assess([
      observation({ transactions24h: transactions(60, 40), observedAt: "2026-12-02T10:00:00Z" }),
      observation({ transactions24h: transactions(30, 20), observedAt: "2026-12-03T10:00:00Z" }),
    ]);
    const dimension = result.dimensions.find((item) => item.key === "transactions")!;
    expect(dimension.score).toBe(75);
    expect(dimension.evidence.join(" ")).toContain("60 buys + 40 sells = 100 trades");
    expect(dimension.reasons.join(" ")).toContain("declined 50.0%");
  });

  it("does not infer activity from malformed or missing JSONB", () => {
    const result = assess([
      observation({ transactions24h: null, observedAt: "2026-12-02T10:00:00Z" }),
      observation({ transactions24h: { h24: { buys: "bad", sells: 5 } }, observedAt: "2026-12-03T10:00:00Z" }),
    ]);
    const dimension = result.dimensions.find((item) => item.key === "transactions")!;
    expect(dimension.status).toBe("insufficient");
    expect(dimension.score).toBeNull();
    expect(dimension.reasons.join(" ")).toContain("cannot be assessed");
  });

  it("keeps zero-baseline activity assessable without inventing a decline", () => {
    const result = assess([
      observation({ transactions24h: transactions(0, 0), observedAt: "2026-12-02T10:00:00Z" }),
      observation({ transactions24h: transactions(2, 1), observedAt: "2026-12-03T10:00:00Z" }),
    ]);
    expect(result.dimensions.find((item) => item.key === "transactions")?.score).toBe(0);
    expect(result.dimensions.find((item) => item.key === "transactions")?.reasons.join(" ")).toContain("preceding h24 trade count was zero");
  });

  it("marks observations older than seven days stale and insufficient", () => {
    const result = assess([
      observation({ observedAt: "2026-11-01T10:00:00Z" }),
      observation({ observedAt: "2026-11-02T10:00:00Z" }),
    ]);
    expect(result.category).toBe("insufficient");
    expect(result.freshness).toBe("stale");
    expect(result.summary).toContain("older");
  });

  it("does not use missing data as a high-risk score and explains exclusions", () => {
    const result = assess([observation()]);
    expect(result.category).not.toBe("high");
    expect(result.score).toBeNull();
    expect(result.missingEvidence.length).toBeGreaterThan(0);
  });

  it("returns evidence and actual observation metadata for an assessed pool", () => {
    const result = assess([
      observation({ observedAt: "2026-12-02T10:00:00Z", liquidityUsd: "100000", volume24hUsd: "50000", priceUsd: "1" }),
      observation({ observedAt: "2026-12-03T10:00:00Z", liquidityUsd: "105000", volume24hUsd: "52000", priceUsd: "1.02" }),
    ]);
    expect(result.score).not.toBeNull();
    expect(result.observationCount).toBe(2);
    expect(result.latestObservationAt).toBe("2026-12-03T10:00:00.000Z");
    expect(result.dimensions.every((item) => item.evidence.length > 0 || item.status === "insufficient")).toBe(true);
  });

  it("renormalizes weights across available dimensions instead of scoring missing data", () => {
    const result = assess([
      observation({
        liquidityUsd: null,
        volume24hUsd: "100000",
        priceUsd: "1",
        observedAt: "2026-12-02T10:00:00Z",
      }),
      observation({
        liquidityUsd: null,
        volume24hUsd: "100000",
        priceUsd: "1.5",
        observedAt: "2026-12-03T10:00:00Z",
      }),
    ]);
    expect(result.dimensions.find((item) => item.key === "liquidity")?.score).toBeNull();
    expect(result.score).toBe(38);
  });

  it("uses address identity when display labels are duplicated", () => {
    const first = assess([observation()], "pool-address-one", "SAME / TOKEN");
    const second = assess([observation()], "pool-address-two", "SAME / TOKEN");
    const byAddress = new Map([first, second].map((pool) => [pool.poolAddress, pool]));
    expect(byAddress.size).toBe(2);
  });

  it.each([
    [34, "low"],
    [35, "moderate"],
    [64, "moderate"],
    [65, "high"],
  ] as const)("maps score %i to %s", (score, category) => {
    expect(riskCategoryForScore(score)).toBe(category);
  });
});
