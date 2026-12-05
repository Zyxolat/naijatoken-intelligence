import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("submission-readiness documentation", () => {
  it("includes a short 3-minute demo guide", () => {
    const demo = resolve(process.cwd(), "DEMO.md");
    expect(existsSync(demo)).toBe(true);
    const text = readFileSync(demo, "utf8");
    expect(text).toContain("0:00–0:30");
    expect(text).toContain("2:45–3:00");
  });

  it("documents implemented status and honest limitation boundaries", () => {
    const readme = readFileSync(resolve(process.cwd(), "README.md"), "utf8");
    expect(readme).toContain("Implemented product status");
    expect(readme).toContain("Not implemented:");
    expect(readme).toContain("DEMO.md");
  });
});
