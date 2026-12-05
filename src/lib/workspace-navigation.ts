type WorkspaceDestination = {
  label: "Overview" | "Discover Tokens" | "Survival Intelligence" | "Research Assistant" | "Watchlist" | "Intelligence Engine";
  href: string | null;
};

export const workspaceDestinations: readonly WorkspaceDestination[] = [
  { label: "Overview", href: "/#overview" },
  { label: "Discover Tokens", href: "/#discover" },
  { label: "Survival Intelligence", href: "/#survival" },
  { label: "Research Assistant", href: "/research" },
  { label: "Watchlist", href: "/watchlist" },
  { label: "Intelligence Engine", href: "/intelligence" },
] as const;

export function activeWorkspaceLabel(pathname: string, hash: string): string {
  if (pathname === "/research") return "Research Assistant";
  if (pathname === "/watchlist") return "Watchlist";
  if (pathname === "/intelligence") return "Intelligence Engine";
  const destination = `${pathname}${hash}`;
  return workspaceDestinations.find((item) => item.href === destination)?.label ?? "Overview";
}

export function poolDetailHref(address: string): string {
  return `/pools/${encodeURIComponent(address)}`;
}