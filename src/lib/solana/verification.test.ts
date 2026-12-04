import { beforeEach, describe, expect, it, vi } from "vitest";

const ownerProgram = "11111111111111111111111111111111";
const accountAddress = "So11111111111111111111111111111111111111112";

beforeEach(() => {
  vi.resetModules();
});

describe("verifySolanaAccount", () => {
  it("returns account presence, owner program, slot, and check time", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      void init;
      return new Response(JSON.stringify({
        result: { context: { slot: 477232665 }, value: { owner: ownerProgram } },
      }), { status: 200 });
    });
    const { verifySolanaAccount } = await import("./verification");

    const result = await verifySolanaAccount(accountAddress, fetcher as typeof fetch);

    expect(result).toMatchObject({ status: "account_present", ownerProgram, slot: 477232665 });
    expect(result.checkedAt).toEqual(expect.any(String));
    expect(JSON.parse(fetcher.mock.calls[0][1]?.body as string)).toMatchObject({
      method: "getAccountInfo",
      params: [accountAddress, { commitment: "confirmed", encoding: "base64" }],
    });
  });

  it("reports an account missing from the RPC response", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      result: { context: { slot: 100 }, value: null },
    }), { status: 200 }));
    const { verifySolanaAccount } = await import("./verification");

    await expect(verifySolanaAccount("11111111111111111111111111111111", fetcher as typeof fetch))
      .resolves.toMatchObject({ status: "not_found", slot: 100 });
  });

  it("caches successful checks for one minute", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      result: { context: { slot: 100 }, value: { owner: ownerProgram } },
    }), { status: 200 }));
    const { verifySolanaAccount } = await import("./verification");

    await verifySolanaAccount(accountAddress, fetcher as typeof fetch);
    await verifySolanaAccount(accountAddress, fetcher as typeof fetch);

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("reports RPC failures as temporarily unavailable", async () => {
    const fetcher = vi.fn(async () => { throw new Error("offline"); });
    const { verifySolanaAccount } = await import("./verification");

    await expect(verifySolanaAccount(accountAddress, fetcher as typeof fetch))
      .resolves.toMatchObject({ status: "temporarily_unavailable", reason: "rpc_error" });
  });

  it("rejects malformed addresses without making an RPC request", async () => {
    const fetcher = vi.fn();
    const { verifySolanaAccount } = await import("./verification");

    await expect(verifySolanaAccount("not-a-key", fetcher as typeof fetch))
      .resolves.toMatchObject({ status: "invalid_address" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("limits uncached RPC checks to 30 per minute", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      result: { context: { slot: 100 }, value: { owner: ownerProgram } },
    }), { status: 200 }));
    const { verifySolanaAccount } = await import("./verification");
    const addresses = Array.from({ length: 31 }, (_, index) => `${"1".repeat(31)}${"23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"[index]}`);

    const results = await Promise.all(addresses.map((address) => verifySolanaAccount(address, fetcher as typeof fetch)));

    expect(fetcher).toHaveBeenCalledTimes(30);
    expect(results.at(-1)).toMatchObject({ status: "temporarily_unavailable", reason: "rate_limited" });
  });
});