export type CollectionRunStatus = "running" | "completed" | "partial" | "failed";

export type CollectionRunSummary = {
  startedAt: string;
  completedAt: string | null;
  status: CollectionRunStatus;
  observedCount: number;
  notReturnedCount: number;
  unknownCount: number;
  errorMessage: string | null;
};

export type CollectionFreshness = {
  latestSnapshotAt: string | null;
  latestSnapshotAgeHours: number | null;
  latestRunStatus: CollectionRunStatus | "never_run";
  latestRunStartedAt: string | null;
  latestRunCompletedAt: string | null;
  latestRunObservedCount: number;
  latestRunNotReturnedCount: number;
  latestRunUnknownCount: number;
  latestRunHasError: boolean;
  latestSuccessfulCollectionAt: string | null;
  stalePoolCount: number;
  insufficientPoolCount: number;
};

function ageHours(timestamp: string | null, now: Date): number | null {
  if (!timestamp) return null;
  const parsed = new Date(timestamp).getTime();
  return Number.isFinite(parsed)
    ? Math.max(0, (now.getTime() - parsed) / 3_600_000)
    : null;
}

export function buildCollectionFreshness(input: {
  latestSnapshotAt: string | null;
  latestRun: CollectionRunSummary | null;
  latestSuccessfulRun: CollectionRunSummary | null;
  stalePoolCount: number;
  insufficientPoolCount: number;
  now?: Date;
}): CollectionFreshness {
  const latestRun = input.latestRun;
  const successfulRun = input.latestSuccessfulRun;

  return {
    latestSnapshotAt: input.latestSnapshotAt,
    latestSnapshotAgeHours: ageHours(input.latestSnapshotAt, input.now ?? new Date()),
    latestRunStatus: latestRun?.status ?? "never_run",
    latestRunStartedAt: latestRun?.startedAt ?? null,
    latestRunCompletedAt: latestRun?.completedAt ?? null,
    latestRunObservedCount: latestRun?.observedCount ?? 0,
    latestRunNotReturnedCount: latestRun?.notReturnedCount ?? 0,
    latestRunUnknownCount: latestRun?.unknownCount ?? 0,
    latestRunHasError: Boolean(latestRun?.errorMessage) || (latestRun?.unknownCount ?? 0) > 0,
    latestSuccessfulCollectionAt: successfulRun?.completedAt ?? successfulRun?.startedAt ?? null,
    stalePoolCount: input.stalePoolCount,
    insufficientPoolCount: input.insufficientPoolCount,
  };
}