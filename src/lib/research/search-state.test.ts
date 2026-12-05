import { describe, expect, it } from "vitest";
import { shouldShowPoolSearch } from "./search-state";

describe("research pool search state", () => {
  it("shows matches only while entering an unselected query", () => {
    expect(shouldShowPoolSearch(" DKKB ", false)).toBe(true);
    expect(shouldShowPoolSearch("DKKB / USDT", true)).toBe(false);
    expect(shouldShowPoolSearch("   ", false)).toBe(false);
  });
});