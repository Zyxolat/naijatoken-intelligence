export type RiskCategory = "low" | "moderate" | "high" | "insufficient";

export type PoolObservation = {
  observedAt: string;
  priceUsd: number | string | null;
  volume24hUsd: number | string | null;
  liquidityUsd: number | string | null;
  transactions24h: unknown;
};

export type TransactionActivity = {
  buys: number;
  sells: number;
  total: number;
};

export type RiskDimension = {
  key: "liquidity" | "volume" | "volatility" | "transactions";
  label: string;
  weight: number;
  status: "available" | "insufficient";
  score: number | null;
  evidence: string[];
  reasons: string[];
};

export type PoolRiskAssessment = {
  poolAddress: string;
  poolName: string | null;
  category: RiskCategory;
  score: number | null;
  observationCount: number;
  latestObservationAt: string | null;
  observationAgeHours: number | null;
  freshness: "fresh" | "stale" | "never_observed";
  dimensions: RiskDimension[];
  missingEvidence: string[];
  summary: string;
};

export const POOL_RISK_THRESHOLDS = {
  minimumObservations: 2,
  minimumDistinctObservationTimestamps: 2,
  staleObservationDays: 7,
  lowLiquidityUsd: 10_000,
  veryLowLiquidityUsd: 2_500,
  liquidityDeclinePercent: 35,
  severeLiquidityDeclinePercent: 60,
  volumeDeclinePercent: 40,
  severeVolumeDeclinePercent: 65,
  volumeToLiquidityLowRatio: 0.05,
  volatilityModeratePercent: 15,
  volatilityHighPercent: 35,
  transactionDeclinePercent: 40,
  lowCategoryMax: 34,
  moderateCategoryMax: 64,
} as const;

export const POOL_RISK_WEIGHTS = {
  liquidity: 35,
  volume: 30,
  volatility: 25,
  transactions: 10,
} as const;

export const POOL_RISK_METHODOLOGY = {
  scoreDirection: "Higher scores indicate higher market and liquidity risk.",
  weights: POOL_RISK_WEIGHTS,
  thresholds: POOL_RISK_THRESHOLDS,
  minimumEvidence:
    "At least 2 successful observations at distinct timestamps, at least 2 valid positive prices, at least 2 valid liquidity or volume values, and a latest observation no older than 7 days.",
  transactionInterpretation:
    "Transaction activity uses only h24.buys and h24.sells from the GeckoTerminal transactions object. Counts are summed as observed trades; trends compare the latest two valid h24 samples using each snapshot's observed_at timestamp. Buyer, seller, and unique-trader counts are not used in scoring.",
  aggregation:
    "Each available dimension is scored from 0 to 100. The overall score is the weighted mean of available dimensions, renormalized by their documented weights. Missing dimensions are excluded, never assigned a low-risk or high-risk score.",
  excludedFromScore:
    "Missing, invalid, zero, negative, and stale observations are excluded rather than treated as low or high risk.",
  limitations:
    "Thresholds are heuristic market-risk signals, not calibrated probabilities. This is not a smart-contract audit, scam determination, rug-pull prediction, or investment recommendation.",
} as const;

function normalizeNumber(value: number | string | null): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function validPositiveNumber(value: number | string | null): number | null {
  const normalized = normalizeNumber(value);
  return normalized !== null && normalized > 0 ? normalized : null;
}

function transactionCount(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function normalizeTransactionActivity(value: unknown): TransactionActivity | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const h24 = (value as Record<string, unknown>).h24;
  if (!h24 || typeof h24 !== "object" || Array.isArray(h24)) return null;

  const counts = h24 as Record<string, unknown>;
  const buys = transactionCount(counts.buys);
  const sells = transactionCount(counts.sells);
  if (buys === null || sells === null || !Number.isSafeInteger(buys + sells)) return null;

  return { buys, sells, total: buys + sells };
}

function sortedObservations(observations: PoolObservation[]): PoolObservation[] {
  const byTimestamp = new Map<number, PoolObservation>();
  for (const observation of observations) {
    const timestamp = new Date(observation.observedAt).getTime();
    if (Number.isFinite(timestamp)) byTimestamp.set(timestamp, observation);
  }
  return [...byTimestamp.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, observation]) => observation);
}

function percentChange(previous: number, current: number): number | null {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

function dimension(
  key: RiskDimension["key"],
  label: string,
  weight: number,
  status: "available" | "insufficient",
  score: number | null,
  reasons: string[],
  evidence: string[] = []
): RiskDimension {
  return { key, label, weight, status, score, evidence, reasons };
}

export function riskCategoryForScore(score: number): Exclude<RiskCategory, "insufficient"> {
  return score <= POOL_RISK_THRESHOLDS.lowCategoryMax
    ? "low"
    : score <= POOL_RISK_THRESHOLDS.moderateCategoryMax
      ? "moderate"
      : "high";
}

export function assessPoolRisk(
  poolAddress: string,
  poolName: string | null,
  observations: PoolObservation[],
  now = new Date()
): PoolRiskAssessment {
  const sorted = sortedObservations(observations);
  const validTimestamps = sorted.map((item) => new Date(item.observedAt).getTime());
  const latestTimestamp = validTimestamps.length ? validTimestamps[validTimestamps.length - 1] : null;
  const observationCount = validTimestamps.length;
  const latestObservationAt = latestTimestamp
    ? new Date(latestTimestamp).toISOString()
    : null;

  const observationAgeHours = latestTimestamp !== null
    ? Math.max(0, (now.getTime() - latestTimestamp) / 3_600_000)
    : null;
  const ageDays = observationAgeHours === null ? null : observationAgeHours / 24;
  const stale = ageDays !== null && ageDays > POOL_RISK_THRESHOLDS.staleObservationDays;

  const liquidityObservations = sorted.flatMap((item) => {
    const value = validPositiveNumber(item.liquidityUsd);
    return value === null ? [] : [{ value, observedAt: item.observedAt }];
  });
  const volumeObservations = sorted.flatMap((item) => {
    const value = normalizeNumber(item.volume24hUsd);
    return value === null ? [] : [{ value, observedAt: item.observedAt }];
  });
  const priceObservations = sorted.flatMap((item) => {
    const value = validPositiveNumber(item.priceUsd);
    return value === null ? [] : [{ value, observedAt: item.observedAt }];
  });
  const liqValues = liquidityObservations.map((item) => item.value);
  const volumeValues = volumeObservations.map((item) => item.value);
  const priceValues = priceObservations.map((item) => item.value);
  const transactionObservations = sorted.flatMap((item) => {
    const activity = normalizeTransactionActivity(item.transactions24h);
    return activity ? [{ activity, observedAt: item.observedAt }] : [];
  });

  const hasTwoCoreObservations = observationCount >= POOL_RISK_THRESHOLDS.minimumDistinctObservationTimestamps;
  const sufficientBase =
    observationCount >= POOL_RISK_THRESHOLDS.minimumObservations &&
    hasTwoCoreObservations &&
    !stale &&
    priceValues.length >= 2 &&
    (liqValues.length >= 2 || volumeValues.length >= 2);

  let liquidityDim: RiskDimension;
  if (liqValues.length < 2) {
    liquidityDim = dimension("liquidity", "Liquidity", POOL_RISK_WEIGHTS.liquidity, "insufficient", null,
      liqValues.length === 0 ? ["No valid positive liquidity observations were found."] : ["Only one valid liquidity observation was found; a decline cannot be established."]);
  } else {
    const current = liqValues[liqValues.length - 1];
    const previous = liqValues[liqValues.length - 2];
    const previousObservation = liquidityObservations[liquidityObservations.length - 2];
    const currentObservation = liquidityObservations[liquidityObservations.length - 1];
    const decline = percentChange(previous, current);
    let score = 0;
    const reasons: string[] = [];

    if (current < POOL_RISK_THRESHOLDS.veryLowLiquidityUsd) {
      score += 55;
      reasons.push(`Current liquidity is below $${POOL_RISK_THRESHOLDS.veryLowLiquidityUsd.toLocaleString()}, a very-low-liquidity level.`);
    } else if (current < POOL_RISK_THRESHOLDS.lowLiquidityUsd) {
      score += 30;
      reasons.push(`Current liquidity is below $${POOL_RISK_THRESHOLDS.lowLiquidityUsd.toLocaleString()}, a low-liquidity threshold.`);
    } else {
      reasons.push(`Current liquidity is $${current.toLocaleString()}.`);
    }

    if (decline !== null && decline <= -POOL_RISK_THRESHOLDS.severeLiquidityDeclinePercent) {
      score += 45;
      reasons.push(`Liquidity declined ${Math.abs(decline).toFixed(1)}% between recent observations.`);
    } else if (decline !== null && decline <= -POOL_RISK_THRESHOLDS.liquidityDeclinePercent) {
      score += 25;
      reasons.push(`Liquidity declined ${Math.abs(decline).toFixed(1)}% between recent observations.`);
    } else if (decline !== null) {
      reasons.push(`Liquidity changed ${decline >= 0 ? "+" : ""}${decline.toFixed(1)}% between recent observations.`);
    }

    liquidityDim = dimension("liquidity", "Liquidity", POOL_RISK_WEIGHTS.liquidity, "available", Math.min(100, score), reasons, [
      `${previousObservation.observedAt}: liquidity $${previous.toLocaleString()}.`,
      `${currentObservation.observedAt}: liquidity $${current.toLocaleString()}.`,
    ]);
  }

  let volumeDim: RiskDimension;
  if (volumeValues.length < 2) {
    volumeDim = dimension("volume", "24h Volume", POOL_RISK_WEIGHTS.volume, "insufficient", null,
      volumeValues.length === 0 ? ["No valid 24-hour volume observations were found."] : ["Only one valid 24-hour volume observation was found; deterioration cannot be established."]);
  } else {
    const current = volumeValues[volumeValues.length - 1];
    const previous = volumeValues[volumeValues.length - 2];
    const previousObservation = volumeObservations[volumeObservations.length - 2];
    const currentObservation = volumeObservations[volumeObservations.length - 1];
    const decline = percentChange(previous, current);
    let score = 0;
    const reasons: string[] = [`Current 24-hour volume is $${current.toLocaleString()}.`];
    const evidence = [
      `${previousObservation.observedAt}: 24-hour volume $${previous.toLocaleString()}.`,
      `${currentObservation.observedAt}: 24-hour volume $${current.toLocaleString()}.`,
    ];

    if (decline !== null && decline <= -POOL_RISK_THRESHOLDS.severeVolumeDeclinePercent) {
      score += 55;
      reasons.push(`Volume declined ${Math.abs(decline).toFixed(1)}% between recent observations.`);
    } else if (decline !== null && decline <= -POOL_RISK_THRESHOLDS.volumeDeclinePercent) {
      score += 35;
      reasons.push(`Volume declined ${Math.abs(decline).toFixed(1)}% between recent observations.`);
    } else if (decline !== null) {
      reasons.push(`Volume changed ${decline >= 0 ? "+" : ""}${decline.toFixed(1)}% between recent observations.`);
    }

    if (liquidityObservations.length >= 1) {
      const latestLiquidity = liquidityObservations[liquidityObservations.length - 1];
      const liquidity = latestLiquidity.value;
      if (liquidity > 0 && current / liquidity < POOL_RISK_THRESHOLDS.volumeToLiquidityLowRatio) {
        score += 25;
        reasons.push(`Volume/liquidity is below ${(POOL_RISK_THRESHOLDS.volumeToLiquidityLowRatio * 100).toFixed(1)}%, indicating limited trading relative to liquidity.`);
        evidence.push(`${latestLiquidity.observedAt}: liquidity $${liquidity.toLocaleString()} used for the volume/liquidity ratio.`);
      }
    }

    volumeDim = dimension("volume", "24h Volume", POOL_RISK_WEIGHTS.volume, "available", Math.min(100, score), reasons, evidence);
  }

  let volatilityDim: RiskDimension;
  if (priceValues.length < 2) {
    volatilityDim = dimension("volatility", "Price Volatility", POOL_RISK_WEIGHTS.volatility, "insufficient", null,
      priceValues.length === 0 ? ["No valid positive prices were found."] : ["Only one valid positive price was found; movement cannot be established."]);
  } else {
    const changes = priceObservations.slice(1).map((current, index) => {
      const previous = priceObservations[index];
      return {
        previous,
        current,
        percent: previous.value > 0
          ? Math.abs((current.value - previous.value) / previous.value * 100)
          : 0,
      };
    }).filter((change) => Number.isFinite(change.percent));
    const largestChange = changes.reduce((largest, change) => change.percent > largest.percent ? change : largest, {
      previous: priceObservations[0],
      current: priceObservations[1],
      percent: 0,
    });
    const largest = largestChange.percent;
    let score = 0;
    const reasons: string[] = [];

    if (largest >= POOL_RISK_THRESHOLDS.volatilityHighPercent) {
      score = 100;
      reasons.push(`Largest observed price movement was ${largest.toFixed(1)}%, exceeding the ${POOL_RISK_THRESHOLDS.volatilityHighPercent}% high-volatility threshold.`);
    } else if (largest >= POOL_RISK_THRESHOLDS.volatilityModeratePercent) {
      score = 60;
      reasons.push(`Largest observed price movement was ${largest.toFixed(1)}%, exceeding the ${POOL_RISK_THRESHOLDS.volatilityModeratePercent}% moderate-volatility threshold.`);
    } else {
      reasons.push(`Largest observed price movement was ${largest.toFixed(1)}%, within documented thresholds.`);
    }

    volatilityDim = dimension("volatility", "Price Volatility", POOL_RISK_WEIGHTS.volatility, "available", score, reasons, [
      `${largestChange.previous.observedAt}: price $${largestChange.previous.value.toLocaleString()}.`,
      `${largestChange.current.observedAt}: price $${largestChange.current.value.toLocaleString()} (${largest.toFixed(1)}% absolute change).`,
    ]);
  }

  let transactionDim: RiskDimension;
  if (transactionObservations.length < 2) {
    transactionDim = dimension("transactions", "Transaction Activity", POOL_RISK_WEIGHTS.transactions, "insufficient", null,
      transactionObservations.length === 0
        ? ["Valid h24.buys and h24.sells counts were not available; transaction activity cannot be assessed."]
        : ["Only one valid h24 transaction observation was found; activity trend cannot be established."],
      transactionObservations.map(({ activity, observedAt }) => `${observedAt}: ${activity.buys} buys + ${activity.sells} sells = ${activity.total} trades.`));
  } else {
    const currentObservation = transactionObservations[transactionObservations.length - 1];
    const previousObservation = transactionObservations[transactionObservations.length - 2];
    const current = currentObservation.activity.total;
    const previous = previousObservation.activity.total;
    const decline = percentChange(previous, current);
    let score = 0;
    const reasons: string[] = [];

    if (decline !== null && decline <= -POOL_RISK_THRESHOLDS.transactionDeclinePercent) {
      score = 75;
      reasons.push(`h24 trade count declined ${Math.abs(decline).toFixed(1)}% between the latest two observations.`);
    } else if (decline !== null) {
      reasons.push(`h24 trade count changed ${decline >= 0 ? "+" : ""}${decline.toFixed(1)}% between the latest two observations.`);
    } else {
      reasons.push("The preceding h24 trade count was zero, so a percentage decline cannot be calculated.");
    }

    transactionDim = dimension("transactions", "Transaction Activity", POOL_RISK_WEIGHTS.transactions, "available", score, reasons, [
      `${previousObservation.observedAt}: ${previousObservation.activity.buys} buys + ${previousObservation.activity.sells} sells = ${previous} trades.`,
      `${currentObservation.observedAt}: ${currentObservation.activity.buys} buys + ${currentObservation.activity.sells} sells = ${current} trades.`,
    ]);
  }

  const dimensions = [liquidityDim, volumeDim, volatilityDim, transactionDim];
  const missingEvidence = dimensions
    .filter((item) => item.status === "insufficient")
    .flatMap((item) => item.reasons.map((reason) => `${item.label}: ${reason}`));

  if (!sufficientBase) {
    const reason = observationCount === 0
      ? "No successful observations are available."
      : stale
        ? `The latest observation is older than ${POOL_RISK_THRESHOLDS.staleObservationDays} days.`
        : !hasTwoCoreObservations
          ? "At least two distinct successful observation timestamps are required."
        : priceValues.length < 2
          ? "At least two valid positive price observations are required for an assessment."
          : "At least two valid liquidity or 24-hour volume observations are required for an assessment.";

    return {
      poolAddress,
      poolName,
      category: "insufficient",
      score: null,
      observationCount,
      latestObservationAt,
      observationAgeHours,
      freshness: latestTimestamp === null ? "never_observed" : stale ? "stale" : "fresh",
      dimensions,
      missingEvidence: [...new Set([reason, ...missingEvidence])],
      summary: `${reason} Missing or incomplete evidence is not interpreted as high risk.`,
    };
  }

  const availableDimensions = dimensions
    .filter((item) => item.status === "available" && item.score !== null);
  const totalWeight = availableDimensions.reduce((sum, item) => sum + item.weight, 0);
  const weightedScore = totalWeight > 0
    ? availableDimensions.reduce((sum, item) => sum + item.score! * item.weight, 0) / totalWeight
    : null;

  const score = weightedScore === null ? null : Math.round(Math.min(100, Math.max(0, weightedScore)));
  const category: RiskCategory = score === null ? "insufficient" : riskCategoryForScore(score);

  return {
    poolAddress,
    poolName,
    category,
    score,
    observationCount,
    latestObservationAt,
    observationAgeHours,
    freshness: "fresh",
    dimensions,
    missingEvidence,
    summary: `${category[0].toUpperCase()}${category.slice(1)} market-risk assessment based on ${observationCount} successful observations.`,
  };
}
