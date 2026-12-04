import { isValidSolanaPoolAddress } from "../pool-address";

const DEFAULT_RPC_URL = "https://api.mainnet-beta.solana.com";
const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 500;
const RATE_WINDOW_MS = 60_000;
const MAX_RPC_REQUESTS_PER_WINDOW = 30;

export type SolanaAccountVerification =
  | { status: "account_present"; ownerProgram: string; slot: number; checkedAt: string }
  | { status: "not_found"; slot: number; checkedAt: string }
  | { status: "invalid_address"; checkedAt: string }
  | { status: "temporarily_unavailable"; checkedAt: string; reason: "rpc_error" | "rate_limited"; retryAfterSeconds?: number };

type CachedVerification = {
  expiresAt: number;
  result: Exclude<SolanaAccountVerification, { status: "temporarily_unavailable" | "invalid_address" }>;
};

type RpcResponse = {
  error?: unknown;
  result?: {
    context?: { slot?: unknown };
    value?: { owner?: unknown } | null;
  };
};

const cache = new Map<string, CachedVerification>();
let rateWindowStartedAt = 0;
let requestsInWindow = 0;

export async function verifySolanaAccount(
  address: string,
  fetcher: typeof fetch = fetch
): Promise<SolanaAccountVerification> {
  const now = Date.now();
  if (!isValidSolanaPoolAddress(address)) {
    return { status: "invalid_address", checkedAt: new Date(now).toISOString() };
  }

  const cached = cache.get(address);
  if (cached && cached.expiresAt > now) return cached.result;
  if (cached) cache.delete(address);

  if (now < rateWindowStartedAt || now - rateWindowStartedAt >= RATE_WINDOW_MS) {
    rateWindowStartedAt = now;
    requestsInWindow = 0;
  }
  if (requestsInWindow >= MAX_RPC_REQUESTS_PER_WINDOW) {
    return {
      status: "temporarily_unavailable",
      checkedAt: new Date(now).toISOString(),
      reason: "rate_limited",
      retryAfterSeconds: Math.max(1, Math.ceil((rateWindowStartedAt + RATE_WINDOW_MS - now) / 1000)),
    };
  }
  requestsInWindow += 1;

  try {
    const rpcUrl = process.env.SOLANA_RPC_URL || DEFAULT_RPC_URL;
    if (new URL(rpcUrl).protocol !== "https:") throw new Error("RPC endpoint must use HTTPS.");

    const response = await fetcher(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [address, { encoding: "base64", commitment: "confirmed" }],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) throw new Error("Solana RPC request failed.");

    const payload = await response.json() as RpcResponse;
    const slot = payload.result?.context?.slot;
    if (payload.error || typeof slot !== "number" || !Number.isSafeInteger(slot)) {
      throw new Error("Solana RPC response was invalid.");
    }

    const checkedAt = new Date().toISOString();
    const value = payload.result?.value;
    const result: CachedVerification = value === null
      ? { expiresAt: Date.now() + CACHE_TTL_MS, result: { status: "not_found", slot, checkedAt } }
      : typeof value?.owner === "string" && isValidSolanaPoolAddress(value.owner)
        ? { expiresAt: Date.now() + CACHE_TTL_MS, result: { status: "account_present", ownerProgram: value.owner, slot, checkedAt } }
        : (() => { throw new Error("Solana RPC account data was invalid."); })();

    for (const [key, entry] of cache) {
      if (entry.expiresAt <= Date.now()) cache.delete(key);
    }
    if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
    cache.set(address, result);
    return result.result;
  } catch {
    return { status: "temporarily_unavailable", checkedAt: new Date().toISOString(), reason: "rpc_error" };
  }
}