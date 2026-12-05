import { describe, expect, it } from "vitest";
import { buildMarketSignals, INTELLIGENCE_THRESHOLDS, type IntelligencePool, type MarketSnapshot } from "./market-signals";

const pool: IntelligencePool = {
  id: "pool-1",
  address: "pool-address",
  name: "TOKEN / USDT",
  dexId: "raydium",
  firstSeenAt: "2026-10-01T00:00:00.000Z",
};
const now = new Date("2026-12-05T00:00:00.000Z");

function snapshot(overrides: Partial<MarketSnapshot> = {}): MarketSnapshot {
  return {
    observedAt: "2026-12-04T00:00:00.000Z",
    priceUsd: 1,
    volume24hUsd: 100,
    liquidityUsd: 100_000,
    transactions24h: { h24: { buys: 50, sells: 50 } },
    ...overrides,
  };
}

function signalTypes(snapshots: MarketSnapshot[]) {
  return buildMarketSignals(pool, snapshots, now).map((signal) => signal.type);
}

describe("buildMarketSignals", () => {
  it("creates evidence-backed increase and decrease signals at existing methodology thresholds", () => {
    const signals = buildMarketSignals(pool, [
      snapshot(),
      snapshot({ observedAt: "2026-12-05T00:00:00.000Z", liquidityUsd: 35_000, volume24hUsd: 180, priceUsd: 1.2, transactions24h: { h24: { buys: 20, sells: 20 } } }),
    ], now);

    expect(signals.map((signal) => signal.type)).toEqual(expect.arrayContaining([
      "liquidity_decrease",
      "volume_increase",
      "price_movement",
      "transactions_decrease",
    ]));
    const liquidity = signals.find((signal) => signal.type === "liquidity_decrease");
    expect(liquidity).toMatchObject({ previousValue: 100_000, currentValue: 35_000, absoluteChange: -65_000, percentageChange: -65, evidenceCount: 2, observationCount: 2, confidence: "limited" });
    expect(liquidity?.riskCategory).toBe("moderate");
    expect(liquidity?.riskScore).not.toBeNull();
  });

  it("does not calculate percentage change from a zero baseline", () => {
    const signals = buildMarketSignals(pool, [
      snapshot({ volume24hUsd: 0 }),
      snapshot({ observedAt: "2026-12-05T00:00:00.000Z", volume24hUsd: 1000 }),
    ], now);
    expect(signals.some((signal) => signal.type === "volume_increase")).toBe(false);
  });

  it("deduplicates duplicate timestamps before comparing observations", () => {
    const signals = buildMarketSignals(pool, [
      snapshot({ liquidityUsd: 200_000 }),
      snapshot({ liquidityUsd: 100_000 }),
      snapshot({ observedAt: "2026-12-05T00:00:00.000Z", liquidityUsd: 1_000 }),
    ], now);
    const liquidity = signals.find((signal) => signal.type === "liquidity_decrease");
    expect(liquidity?.observationCount).toBe(2);
    expect(liquidity?.previousValue).toBe(100_000);
  });

  it("does not infer changes from missing metric values or insufficient history", () => {
    expect(signalTypes([snapshot({ liquidityUsd: null, volume24hUsd: null, priceUsd: null, transactions24h: null })]))
      .toContain("insufficient_evidence");
    expect(signalTypes([
      snapshot({ liquidityUsd: null, volume24hUsd: null, priceUsd: null, transactions24h: null }),
      snapshot({ observedAt: "2026-12-05T00:00:00.000Z", liquidityUsd: null, volume24hUsd: null, priceUsd: null, transactions24h: null }),
    ])).not.toContain("liquidity_decrease");
  });

  it("marks observations older than the documented freshness window as stale", () => {
    const signals = buildMarketSignals(pool, [snapshot({ observedAt: "2026-11-20T00:00:00.000Z" })], now);
    expect(signals.find((signal) => signal.type === "stale_data")?.confidence).toBe("stale");
  });

  it("downgrades confidence when a newer collection attempt is unresolved", () => {
    const history = Array.from({ length: 5 }, (_, index) => snapshot({
      observedAt: `2026-12-0${index + 1}T00:00:00.000Z`,
      liquidityUsd: 100_000 + index,
      volume24hUsd: 1_000 + index,
      priceUsd: 1 + index / 1_000,
      transactions24h: { h24: { buys: 50 + index, sells: 50 + index } },
    }));
    const trackedPool = { ...pool, firstSeenAt: "2026-12-03T00:00:00.000Z" };
    const checkedAt = new Date("2026-12-05T02:00:00.000Z");
    const strong = buildMarketSignals(trackedPool, history, checkedAt).find((signal) => signal.type === "newly_tracked_pool");
    const limited = buildMarketSignals(trackedPool, history, checkedAt, { outcome: "unknown", createdAt: "2026-12-05T01:00:00.000Z" })
      .find((signal) => signal.type === "newly_tracked_pool");
    expect(strong?.confidence).toBe("strong");
    expect(limited?.confidence).toBe("limited");
    expect(limited?.confidenceReason).toContain("does not establish pool inactivity");
  });

  it("labels recently tracked identities informationally without claiming on-chain creation", () => {
    const recentPool = { ...pool, firstSeenAt: "2026-12-03T00:00:00.000Z" };
    const signal = buildMarketSignals(recentPool, [], now).find((item) => item.type === "newly_tracked_pool");
    expect(signal?.severity).toBe("informational");
    expect(signal?.explanation).toContain("not a claim about when the pool was created on-chain");
  });

  it("uses documented thresholds without changing the existing risk method", () => {
    expect(INTELLIGENCE_THRESHOLDS.freshnessDays).toBe(7);
    expect(INTELLIGENCE_THRESHOLDS.liquidityModerateChangePercent).toBe(35);
    expect(INTELLIGENCE_THRESHOLDS.priceHighMovementPercent).toBe(35);
  });
});
