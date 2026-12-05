import { describe, expect, it } from "vitest";
import { filterPoolsByQuery, type SearchablePool } from "./pool-search";

const pools: SearchablePool[] = [
  { name: "Pois / USDT", address: "12ZcA8a4VEVCah3hVrAxLu6wauyBAyiqFirX7F9M2wEz" },
  { name: "XMAS / SOL", address: "13EWJ3bXspCnP9DAFPwEKhh4Cnn6KaqBdQu7LvxuQSWi" },
];

describe("filterPoolsByQuery", () => {
  it("matches pool names and symbols contained in pair names", () => {
    expect(filterPoolsByQuery(pools, "pois")).toEqual([pools[0]]);
    expect(filterPoolsByQuery(pools, "usdt")).toEqual([pools[0]]);
  });

  it("matches pool addresses without case sensitivity", () => {
    expect(filterPoolsByQuery(pools, "12ZCA8A4")).toEqual([pools[0]]);
  });

  it("trims whitespace and returns all pools for empty input", () => {
    expect(filterPoolsByQuery(pools, "  XMAS  ")).toEqual([pools[1]]);
    expect(filterPoolsByQuery(pools, "   ")).toEqual(pools);
  });

  it("returns no matches for an unknown or malformed query", () => {
    expect(filterPoolsByQuery(pools, "not-a-real-pool")).toEqual([]);
    expect(filterPoolsByQuery(pools, "%%%???")).toEqual([]);
  });
});