export function shouldShowPoolSearch(query: string, hasSelectedPool: boolean): boolean {
  return query.trim().length > 0 && !hasSelectedPool;
}