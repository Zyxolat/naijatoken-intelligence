import { describe, expect, it } from "vitest";
import { readResearchAddress, shouldShowPoolSearch } from "./search-state";

describe("research pool search state", () => {
  it("shows matches only while entering an unselected query", () => {
    expect(shouldShowPoolSearch(" DKKB ", false)).toBe(true);
    expect(shouldShowPoolSearch("DKKB / USDT", true)).toBe(false);
    expect(shouldShowPoolSearch("   ", false)).toBe(false);
  });

  it("reads and trims an address deep link", () => {
    expect(readResearchAddress("?address=%20pool-address%20")).toBe("pool-address");
    expect(readResearchAddress("")).toBe("");
  });
});