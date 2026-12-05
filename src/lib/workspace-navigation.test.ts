import { describe, expect, it } from "vitest";
import { activeWorkspaceLabel, poolDetailHref, workspaceDestinations } from "./workspace-navigation";

describe("workspace navigation", () => {
  it("routes available sidebar items to implemented sections", () => {
    expect(workspaceDestinations.filter((item) => item.href).map(({ label, href }) => [label, href])).toEqual([
      ["Overview", "/#overview"],
      ["Discover Tokens", "/#discover"],
      ["Survival Intelligence", "/#survival"],
      ["Research Assistant", "/research"],
      ["Watchlist", "/watchlist"],
      ["Intelligence Engine", "/intelligence"],
    ]);
  });

  it("keeps only unimplemented destinations unavailable", () => {
    expect(workspaceDestinations.filter((item) => item.href === null).map((item) => item.label)).toEqual([
    ]);
  });

  it("derives active section from direct and hash navigation", () => {
    expect(activeWorkspaceLabel("/", "#discover")).toBe("Discover Tokens");
    expect(activeWorkspaceLabel("/", "#survival")).toBe("Survival Intelligence");
    expect(activeWorkspaceLabel("/", "")).toBe("Overview");
    expect(activeWorkspaceLabel("/research", "")).toBe("Research Assistant");
    expect(activeWorkspaceLabel("/watchlist", "")).toBe("Watchlist");
    expect(activeWorkspaceLabel("/intelligence", "")).toBe("Intelligence Engine");
  });

  it("builds an encoded pool detail route for search results", () => {
    expect(poolDetailHref("A B/1")).toBe("/pools/A%20B%2F1");
  });
});