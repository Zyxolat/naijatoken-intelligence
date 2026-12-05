import { describe, expect, it } from "vitest";
import { buildMarketSignals, type IntelligencePool, type MarketSnapshot } from "./market-signals";
import { parseSignalQuery, querySignals } from "./signal-query";

const now = new Date("2026-12-05T00:00:00.000Z");
const pool: IntelligencePool = { id: "one", address: "PoolOne111", name: "ABC / USDT", dexId: "Raydium", firstSeenAt: "2026-10-01T00:00:00.000Z" };
const snapshots: MarketSnapshot[] = [
  { observedAt: "2026-12-04T00:00:00.000Z", liquidityUsd: 100_000, volume24hUsd: 100, priceUsd: 1, transactions24h: { h24: { buys: 100, sells: 100 } } },
  { observedAt: "2026-12-05T00:00:00.000Z", liquidityUsd: 50_000, volume24hUsd: 150, priceUsd: 1.1, transactions24h: { h24: { buys: 130, sells: 130 } } },
];

function params(value = "") { return new URLSearchParams(value); }

describe("intelligence signal query", () => {
  it("trims and normalizes search text and validates bounded pagination", () => {
    const parsed = parseSignalQuery(params("q=%20abc%20&page=2&pageSize=10"));
    expect(parsed).toMatchObject({ q: "abc", page: 2, pageSize: 10 });
    expect(parseSignalQuery(params("pageSize=51"))).toBe("Page size must be between 1 and 50.");
    expect(parseSignalQuery(params("page=0"))).toBe("Page must be a positive integer.");
  });

  it("rejects unknown categories, severity, risk, freshness, and sort values", () => {
    expect(parseSignalQuery(params("category=made_up"))).toBe("Invalid signal category.");
    expect(parseSignalQuery(params("severity=critical"))).toBe("Invalid signal severity.");
    expect(parseSignalQuery(params("risk=unknown"))).toBe("Invalid risk category.");
    expect(parseSignalQuery(params("freshness=old"))).toBe("Invalid freshness filter.");
    expect(parseSignalQuery(params("sort=random"))).toBe("Invalid signal sort.");
  });

  it("searches pool names, addresses, and DEX case-insensitively and paginates results", () => {
    const signals = buildMarketSignals(pool, snapshots, now);
    const query = parseSignalQuery(params("q=%20abc%20&sort=severity&page=1&pageSize=1"));
    if (typeof query === "string") throw new Error(query);
    const result = querySignals(signals, query);
    expect(result.pagination.total).toBeGreaterThan(1);
    expect(result.signals).toHaveLength(1);
    expect(result.signals[0].pool.address).toBe(pool.address);

    const dexQuery = parseSignalQuery(params("dex=%20RAYDIUM%20"));
    if (typeof dexQuery === "string") throw new Error(dexQuery);
    expect(querySignals(signals, dexQuery).pagination.total).toBe(signals.length);
  });

  it("sorts largest percentage changes first when requested", () => {
    const signals = buildMarketSignals(pool, snapshots, now);
    const query = parseSignalQuery(params("sort=change"));
    if (typeof query === "string") throw new Error(query);
    const sorted = querySignals(signals, query).signals;
    expect(Math.abs(sorted[0].percentageChange ?? -1)).toBeGreaterThanOrEqual(Math.abs(sorted.at(-1)?.percentageChange ?? -1));
  });
});
