import { describe, expect, it } from "vitest";
import { addWatchedPool, normalizeWatchlist, removeWatchedPool } from "./watchlist-storage";

const valid = "12ZcA8a4VEVCah3hVrAxLu6wauyBAyiqFirX7F9M2wEz";

describe("watchlist storage helpers", () => {
  it("adds a valid pool", () => {
    const pools = addWatchedPool([], { address: valid, name: "Pois / USDT" }, new Date("2026-12-05T00:00:00Z"));
    expect(pools).toHaveLength(1);
    expect(pools[0].address).toBe(valid);
  });

  it("prevents duplicate additions", () => {
    const pools = addWatchedPool([{ address: valid, name: "Pois", savedAt: "2026-12-01T00:00:00Z" }], { address: valid, name: "Pois" });
    expect(pools).toHaveLength(1);
  });

  it("removes a saved pool", () => {
    expect(removeWatchedPool([{ address: valid, name: "Pois", savedAt: "2026-12-01T00:00:00Z" }], valid)).toEqual([]);
  });

  it("rejects invalid addresses and duplicate entries", () => {
    expect(normalizeWatchlist([
      { address: "invalid", name: "Bad", savedAt: "2026-12-01T00:00:00Z" },
      { address: valid, name: "Pois", savedAt: "2026-12-01T00:00:00Z" },
      { address: valid, name: "Duplicate", savedAt: "2026-12-02T00:00:00Z" },
    ])).toHaveLength(1);
  });

  it("preserves valid entries in normalized storage shape", () => {
    const pools = normalizeWatchlist([{ address: valid, name: null, savedAt: "2026-12-01T00:00:00Z" }]);
    expect(pools[0]).toEqual({ address: valid, name: null, savedAt: "2026-12-01T00:00:00Z" });
  });
});
