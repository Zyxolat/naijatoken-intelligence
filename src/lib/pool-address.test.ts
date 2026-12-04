import { describe, expect, it } from "vitest";
import { isValidSolanaPoolAddress } from "./pool-address";

describe("isValidSolanaPoolAddress", () => {
  it("accepts valid 32-byte Base58 public keys", () => {
    expect(isValidSolanaPoolAddress("So11111111111111111111111111111111111111112")).toBe(true);
    expect(isValidSolanaPoolAddress("11111111111111111111111111111111")).toBe(true);
  });

  it("rejects malformed or out-of-range Base58 addresses", () => {
    expect(isValidSolanaPoolAddress("")).toBe(false);
    expect(isValidSolanaPoolAddress("0OIl-short")).toBe(false);
    expect(isValidSolanaPoolAddress("1".repeat(31))).toBe(false);
    expect(isValidSolanaPoolAddress("z".repeat(44))).toBe(false);
  });
});
