import { describe, expect, it } from "vitest";
import { isValidSolanaPoolAddress } from "./pool-address";

describe("isValidSolanaPoolAddress", () => {
  it("accepts a Base58 Solana-style address", () => {
    expect(isValidSolanaPoolAddress("So11111111111111111111111111111111111111112")).toBe(true);
  });
  it("rejects empty, Base58-invalid, and malformed addresses", () => {
    expect(isValidSolanaPoolAddress("")).toBe(false);
    expect(isValidSolanaPoolAddress("0OIl-short")).toBe(false);
  });
});
