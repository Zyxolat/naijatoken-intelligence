import { describe, expect, it } from "vitest";
import { calculateSurvivalCohort } from "./survival-cohort";

const now = new Date("2026-12-03T12:00:00Z");

describe("calculateSurvivalCohort", () => {
  it("does not make a pool eligible before its timestamp boundary", () => {
    const result = calculateSurvivalCohort(new Map([["a", {
      firstObservedAt: "2026-11-26T12:00:00Z",
      observations: ["2026-11-26T12:00:00Z", "2026-12-03T12:00:00Z"],
    }]]), 7, now);
    expect(result).toEqual({ eligiblePools: 1, reobservedPools: 1, unresolvedPools: 0, reobservationRate: 100 });
  });

  it("treats duplicates as one pool and missing observations as unresolved", () => {
    const result = calculateSurvivalCohort(new Map([
      ["a", { firstObservedAt: "2026-10-01T00:00:00Z", observations: ["2026-10-01T00:00:00Z", "2026-10-01T00:00:00Z", "2026-10-31T00:00:00Z"] }],
      ["b", { firstObservedAt: "2026-10-01T00:00:00Z", observations: ["2026-10-01T00:00:00Z"] }],
    ]), 30, now);
    expect(result.eligiblePools).toBe(2);
    expect(result.reobservedPools).toBe(1);
    expect(result.unresolvedPools).toBe(1);
  });

  it("returns pending values when no cohort is eligible", () => {
    const result = calculateSurvivalCohort(new Map([["a", {
      firstObservedAt: "2026-12-01T00:00:00Z",
      observations: ["2026-12-01T00:00:00Z"],
    }]]), 90, now);
    expect(result.reobservationRate).toBeNull();
  });

  it("only confirms observations at or after the exact horizon", () => {
    const result = calculateSurvivalCohort(new Map([["a", {
      firstObservedAt: "2026-10-01T00:00:00Z",
      observations: ["2026-10-30T23:59:59Z", "2026-10-31T00:00:00Z"],
    }]]), 30, now);
    expect(result.reobservedPools).toBe(1);
  });
});
