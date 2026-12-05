import { describe, expect, it } from "vitest";
import { selectLiveMarketSource } from "./pool-market-source";

describe("selectLiveMarketSource", () => {
  it("returns provider live values without falling back to stored snapshots", () => {
    expect(selectLiveMarketSource({
      priceUsd: 0.998,
      priceChange24h: 1.25,
      volume24hUsd: 1000,
      liquidityUsd: 50000,
    })).toEqual({ price: 0.998, priceChange24h: 1.25, volume24hUsd: 1000, liquidityUsd: 50000 });
  });

  it("returns null unavailable fields when provider data is missing", () => {
    expect(selectLiveMarketSource(null)).toEqual({
      price: null,
      priceChange24h: null,
      volume24hUsd: null,
      liquidityUsd: null,
    });
  });

  it("does not invent provider values from a partial live object", () => {
    expect(selectLiveMarketSource({
      priceUsd: null,
      priceChange24h: null,
      volume24hUsd: 20,
      liquidityUsd: null,
    })).toEqual({
      price: null,
      priceChange24h: null,
      volume24hUsd: 20,
      liquidityUsd: null,
    });
  });
});
