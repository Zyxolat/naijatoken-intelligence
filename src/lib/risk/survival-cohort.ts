export type SurvivalPoolHistory = {
  firstObservedAt: string;
  observations: string[];
};

export function calculateSurvivalCohort(
  historyByPool: Map<string, SurvivalPoolHistory>,
  days: number,
  now = new Date()
) {
  const horizonMs = days * 24 * 60 * 60 * 1000;
  const eligible: SurvivalPoolHistory[] = [];

  for (const pool of historyByPool.values()) {
    const baseline = new Date(pool.firstObservedAt).getTime();
    if (!Number.isFinite(baseline) || now.getTime() - baseline < horizonMs) continue;
    eligible.push(pool);
  }

  const reobserved = eligible.filter((pool) => {
    const baseline = new Date(pool.firstObservedAt).getTime();
    const threshold = baseline + horizonMs;
    return pool.observations.some((timestamp) => {
      const observed = new Date(timestamp).getTime();
      return Number.isFinite(observed) && observed >= threshold;
    });
  });

  const duplicate = eligible.length;
  const confirmed = reobserved.length;
  return {
    eligiblePools: duplicate,
    reobservedPools: confirmed,
    unresolvedPools: duplicate - confirmed,
    reobservationRate: duplicate === 0 ? null : Number(((confirmed / duplicate) * 100).toFixed(2)),
  };
}
