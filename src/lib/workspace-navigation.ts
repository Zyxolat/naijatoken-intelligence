export const workspaceDestinations = [
  { label: "Overview", href: "/#overview" },
  { label: "Discover Tokens", href: "/#discover" },
  { label: "Survival Intelligence", href: "/#survival" },
  { label: "Research Assistant", href: null },
  { label: "Watchlist", href: null },
  { label: "Intelligence Engine", href: null },
] as const;

export function activeWorkspaceLabel(pathname: string, hash: string): string {
  const destination = `${pathname}${hash}`;
  return workspaceDestinations.find((item) => item.href === destination)?.label ?? "Overview";
}

export function poolDetailHref(address: string): string {
  return `/pools/${encodeURIComponent(address)}`;
}