export type SearchablePool = {
  name: string | null;
  address: string;
};

export function filterPoolsByQuery<T extends SearchablePool>(
  pools: T[],
  rawQuery: string
): T[] {
  const query = rawQuery.trim().toLocaleLowerCase();
  if (!query) return pools;

  return pools.filter((pool) =>
    pool.address.toLocaleLowerCase().includes(query) ||
    (pool.name ?? "").toLocaleLowerCase().includes(query)
  );
}