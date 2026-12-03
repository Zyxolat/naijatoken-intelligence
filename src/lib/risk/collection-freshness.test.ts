import { describe, expect, it } from "vitest";
import { buildCollectionFreshness, type CollectionRunSummary } from "./collection-freshness";

const now = new Date("2026-12-03T12:00:00.000Z");
const run = (overrides: Partial<CollectionRunSummary> = {}): CollectionRunSummary => ({
  startedAt: "2026-12-03T10:00:00.000Z",
  completedAt: "2026-12-03T10:02:00.000Z",
  status: "completed",
  observedCount: 40,
  notReturnedCount: 2,
  unknownCount: 0,
  errorMessage: null,
  ...overrides,
});

describe("buildCollectionFreshness", () => {
  it("reports failed latest runs separately from the last successful collection", () => {
    const result = buildCollectionFreshness({
      latestSnapshotAt: "2026-12-02T10:00:00.000Z",
      latestRun: run({ status: "failed", observedCount: 0, errorMessage: "provider timeout" }),
      latestSuccessfulRun: run({ startedAt: "2026-12-02T09:00:00.000Z", completedAt: "2026-12-02T09:02:00.000Z" }),
      stalePoolCount: 4,
      insufficientPoolCount: 8,
      now,
    });

    expect(result.latestRunStatus).toBe("failed");
    expect(result.latestRunHasError).toBe(true);
    expect(result.latestSuccessfulCollectionAt).toBe("2026-12-02T09:02:00.000Z");
    expect(result.latestSnapshotAgeHours).toBe(26);
    expect(result.stalePoolCount).toBe(4);
  });

  it("preserves partial-run observed, omitted, and unknown counts", () => {
    const result = buildCollectionFreshness({
      latestSnapshotAt: "2026-12-03T10:00:00.000Z",
      latestRun: run({ status: "partial", observedCount: 32, notReturnedCount: 5, unknownCount: 3 }),
      latestSuccessfulRun: run({ status: "partial", observedCount: 32, notReturnedCount: 5, unknownCount: 3 }),
      stalePoolCount: 1,
      insufficientPoolCount: 3,
      now,
    });

    expect(result.latestRunStatus).toBe("partial");
    expect(result.latestRunObservedCount).toBe(32);
    expect(result.latestRunNotReturnedCount).toBe(5);
    expect(result.latestRunUnknownCount).toBe(3);
    expect(result.latestRunHasError).toBe(true);
  });

  it("represents missing collection history without fabricating a timestamp", () => {
    const result = buildCollectionFreshness({
      latestSnapshotAt: null,
      latestRun: null,
      latestSuccessfulRun: null,
      stalePoolCount: 0,
      insufficientPoolCount: 12,
      now,
    });

    expect(result.latestRunStatus).toBe("never_run");
    expect(result.latestSuccessfulCollectionAt).toBeNull();
    expect(result.latestSnapshotAgeHours).toBeNull();
    expect(result.latestRunObservedCount).toBe(0);
  });
});