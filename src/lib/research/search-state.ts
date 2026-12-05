export function shouldShowPoolSearch(query: string, hasSelectedPool: boolean): boolean {
  return query.trim().length > 0 && !hasSelectedPool;
}

export function readResearchAddress(search: string): string {
  return new URLSearchParams(search).get("address")?.trim() ?? "";
}