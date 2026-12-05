import { isValidSolanaPoolAddress } from "../pool-address";

export const WATCHLIST_STORAGE_KEY = "naijatoken.watchlist.v1";

export type WatchedPool = {
  address: string;
  name: string | null;
  savedAt: string;
};

export function normalizeWatchlist(value: unknown): WatchedPool[] {
  if (!Array.isArray(value)) return [];
  const unique = new Map<string, WatchedPool>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const address = typeof record.address === "string" ? record.address.trim() : "";
    if (!isValidSolanaPoolAddress(address) || unique.has(address)) continue;
    unique.set(address, {
      address,
      name: typeof record.name === "string" && record.name.trim() ? record.name.trim() : null,
      savedAt: typeof record.savedAt === "string" && Number.isFinite(new Date(record.savedAt).getTime())
        ? record.savedAt
        : new Date(0).toISOString(),
    });
  }
  return [...unique.values()].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function readWatchlist(storage: Pick<Storage, "getItem"> = window.localStorage): WatchedPool[] {
  try {
    const raw = storage.getItem(WATCHLIST_STORAGE_KEY);
    return raw ? normalizeWatchlist(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function writeWatchlist(storage: Pick<Storage, "setItem">, pools: WatchedPool[]): boolean {
  try {
    storage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(normalizeWatchlist(pools)));
    return true;
  } catch {
    return false;
  }
}

export function addWatchedPool(pools: WatchedPool[], pool: { address: string; name: string | null }, now = new Date()): WatchedPool[] {
  if (!isValidSolanaPoolAddress(pool.address)) return normalizeWatchlist(pools);
  const existing = normalizeWatchlist(pools);
  if (existing.some((item) => item.address === pool.address)) return existing;
  return [{ address: pool.address, name: pool.name, savedAt: now.toISOString() }, ...existing];
}

export function removeWatchedPool(pools: WatchedPool[], address: string): WatchedPool[] {
  return normalizeWatchlist(pools).filter((item) => item.address !== address);
}
