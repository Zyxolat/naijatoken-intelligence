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
  key: "liquidity" | "volume" | "volatility" | "transactions" | "confidence";
  label: string;
  weight: number;
  status: "available" | "insufficient";
  score: number | null;
  reasons: string[];
};

export type PoolRiskAssessment = {
  poolId: string;
  poolAddress: string;
  poolName: string | null;
  category: RiskCategory;
  score: number | null;
  observationCount: number;
  latestObservationAt: string | null;
  dimensions: RiskDimension[];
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
  liquidity: 30,
  volume: 25,
  volatility: 25,
  transactions: 10,
  confidence: 10,
} as const;

export const POOL_RISK_METHODOLOGY = {
  scoreDirection: "Higher scores indicate higher market and liquidity risk.",
  weights: POOL_RISK_WEIGHTS,
  thresholds: POOL_RISK_THRESHOLDS,
  minimumEvidence:
    "At least 2 successful observations at distinct valid timestamps, at least 2 valid core values across liquidity, 24-hour volume, or positive price, and a latest observation no older than 7 days.",
  excludedFromScore:
    "Missing, invalid, zero, negative, and stale observations are excluded rather than treated as low or high risk.",
  limitations:
    "This is market and liquidity risk intelligence, not a smart-contract audit, scam determination, rug-pull prediction, or investment recommendation.",
} as const;

function normalizeNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function normalizeTransactionActivity(value: unknown): TransactionActivity | null {
  if (!value || typeof value !== "object") return null;
  const root = value as Record<string, unknown>;
  const h24 = root.h24;
  if (!h24 || typeof h24 !== "object") return null;
  const window = h24 as Record<string, unknown>;

  const normalizeCount = (count: unknown): number | null => {
    if (typeof count === "number") {
      return Number.isSafeInteger(count) && count >= 0 ? count : null;
    }
    if (typeof count === "string" && count.trim() !== "") {
      const parsed = Number(count);
      return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
    }
    return null;
  };

  const buys = normalizeCount(window.buys);
  const sells = normalizeCount(window.sells);
  if (buys === null || sells === null || !Number.isSafeInteger(buys + sells)) return null;
  return { buys, sells, total: buys + sells };
}

function normalizeTransactions(value: unknown): number | null {
  const activity = normalizeTransactionActivity(value);
  return activity?.total ?? null;
}

function validPositiveNumber(value: unknown): number | null {
  const normalized = normalizeNumber(value);
  return normalized !== null && normalized > 0 ? normalized : null;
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
  reasons: string[]
): RiskDimension {
  return { key, label, weight, status, score, reasons };
}

export function assessPoolRisk(
  poolId: string,
  poolAddress: string,
  poolName: string | null,
  observations: PoolObservation[],
  now = new Date()
): PoolRiskAssessment {
  const sorted = sortedObservations(observations);
  const validTimestamps = sorted
    .map((item) => new Date(item.observedAt).getTime())
    .filter((timestamp) => Number.isFinite(timestamp));
  const distinctTimestamps = new Set(validTimestamps);
  const latestTimestamp = validTimestamps.length
    ? Math.max(...validTimestamps)
    : null;
  const observationCount = validTimestamps.length;
  const latestObservationAt = latestTimestamp
    ? new Date(latestTimestamp).toISOString()
    : null;

  const ageDays = latestTimestamp
    ? Math.max(0, (now.getTime() - latestTimestamp) / 86_400_000)
    : null;
  const stale = ageDays !== null && ageDays > POOL_RISK_THRESHOLDS.staleObservationDays;

  const liqValues = sorted
    .map((item) => validPositiveNumber(item.liquidityUsd))
    .filter((value): value is number => value !== null);
  const volumeValues = sorted
    .map((item) => normalizeNumber(item.volume24hUsd))
    .filter((value): value is number => value !== null && value >= 0);
  const priceValues = sorted
    .map((item) => validPositiveNumber(item.priceUsd))
    .filter((value): value is number => value !== null);
  const transactionValues = sorted
    .map((item) => normalizeTransactions(item.transactions24h))
    .filter((value): value is number => value !== null && value >= 0);

  const hasTwoCoreObservations = distinctTimestamps.size >= POOL_RISK_THRESHOLDS.minimumDistinctObservationTimestamps;
  const sufficientBase =
    observationCount >= POOL_RISK_THRESHOLDS.minimumObservations &&
    hasTwoCoreObservations &&
    !stale &&
    (liqValues.length >= 2 || volumeValues.length >= 2 || priceValues.length >= 2);

  let liquidityDim: RiskDimension;
  if (liqValues.length < 2) {
    liquidityDim = dimension("liquidity", "Liquidity", POOL_RISK_WEIGHTS.liquidity, "insufficient", null,
      liqValues.length === 0 ? ["No valid positive liquidity observations were found."] : ["Only one valid liquidity observation was found; a decline cannot be established."]);
  } else {
    const current = liqValues[liqValues.length - 1];
    const previous = liqValues[liqValues.length - 2];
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

    liquidityDim = dimension("liquidity", "Liquidity", POOL_RISK_WEIGHTS.liquidity, "available", Math.min(100, score), reasons);
  }

  let volumeDim: RiskDimension;
  if (volumeValues.length < 2) {
    volumeDim = dimension("volume", "24h Volume", POOL_RISK_WEIGHTS.volume, "insufficient", null,
      volumeValues.length === 0 ? ["No valid 24-hour volume observations were found."] : ["Only one valid 24-hour volume observation was found; deterioration cannot be established."]);
  } else {
    const current = volumeValues[volumeValues.length - 1];
    const previous = volumeValues[volumeValues.length - 2];
    const decline = percentChange(previous, current);
    let score = 0;
    const reasons: string[] = [`Current 24-hour volume is $${current.toLocaleString()}.`];

    if (decline !== null && decline <= -POOL_RISK_THRESHOLDS.severeVolumeDeclinePercent) {
      score += 55;
      reasons.push(`Volume declined ${Math.abs(decline).toFixed(1)}% between recent observations.`);
    } else if (decline !== null && decline <= -POOL_RISK_THRESHOLDS.volumeDeclinePercent) {
      score += 35;
      reasons.push(`Volume declined ${Math.abs(decline).toFixed(1)}% between recent observations.`);
    } else if (decline !== null) {
      reasons.push(`Volume changed ${decline >= 0 ? "+" : ""}${decline.toFixed(1)}% between recent observations.`);
    }

    if (liqValues.length >= 1) {
      const liquidity = liqValues[liqValues.length - 1];
      if (liquidity > 0 && current / liquidity < POOL_RISK_THRESHOLDS.volumeToLiquidityLowRatio) {
        score += 25;
        reasons.push(`Volume/liquidity is below ${(POOL_RISK_THRESHOLDS.volumeToLiquidityLowRatio * 100).toFixed(1)}%, indicating limited trading relative to liquidity.`);
      }
    }

    volumeDim = dimension("volume", "24h Volume", POOL_RISK_WEIGHTS.volume, "available", Math.min(100, score), reasons);
  }

  let volatilityDim: RiskDimension;
  if (priceValues.length < 2) {
    volatilityDim = dimension("volatility", "Price Volatility", POOL_RISK_WEIGHTS.volatility, "insufficient", null,
      priceValues.length === 0 ? ["No valid positive prices were found."] : ["Only one valid positive price was found; movement cannot be established."]);
  } else {
    const changes = priceValues.slice(1).map((current, index) => {
      const previous = priceValues[index];
      return previous > 0 ? Math.abs((current - previous) / previous * 100) : 0;
    }).filter(Number.isFinite);
    const largest = changes.length ? Math.max(...changes) : 0;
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

    volatilityDim = dimension("volatility", "Price Volatility", POOL_RISK_WEIGHTS.volatility, "available", score, reasons);
  }

  let transactionDim: RiskDimension;
  if (transactionValues.length < 2) {
    transactionDim = dimension("transactions", "Transaction Activity", POOL_RISK_WEIGHTS.transactions, "insufficient", null,
      transactionValues.length === 0 ? ["Transaction counts were not available in the snapshots."] : ["Only one transaction count was available; declining activity cannot be established."]);
  } else {
    const current = transactionValues[transactionValues.length - 1];
    const previous = transactionValues[transactionValues.length - 2];
    const decline = percentChange(previous, current);
    let score = 0;
    const reasons: string[] = [`Latest transaction activity is ${current.toLocaleString()}.`];

    if (decline !== null && decline <= -POOL_RISK_THRESHOLDS.transactionDeclinePercent) {
      score = 75;
      reasons.push(`Transaction activity declined ${Math.abs(decline).toFixed(1)}% between recent observations.`);
    } else if (decline !== null) {
      reasons.push(`Transaction activity changed ${decline >= 0 ? "+" : ""}${decline.toFixed(1)}% between recent observations.`);
    }

    transactionDim = dimension("transactions", "Transaction Activity", POOL_RISK_WEIGHTS.transactions, "available", score, reasons);
  }

  const confidenceScore = !sufficientBase
    ? 0
    : observationCount >= 5
      ? 100
      : observationCount >= 3
        ? 75
        : 45;
  const confidenceReasons: string[] = [`${observationCount} successful observation${observationCount === 1 ? "" : "s"} with valid timestamps.`];
  if (latestObservationAt) confidenceReasons.push(`Latest successful observation is ${ageDays?.toFixed(1) ?? "unknown"} days old.`);
  if (!sufficientBase) confidenceReasons.push("Evidence is insufficient for an overall market-risk score.");
  const confidenceDim = dimension("confidence", "Observation Confidence", POOL_RISK_WEIGHTS.confidence, sufficientBase ? "available" : "insufficient", confidenceScore, confidenceReasons);

  if (!sufficientBase) {
    const reason = observationCount === 0
      ? "No successful observations are available."
      : stale
        ? `The latest observation is older than ${POOL_RISK_THRESHOLDS.staleObservationDays} days.`
        : !hasTwoCoreObservations
          ? "At least two distinct successful observation timestamps are required."
          : "At least two valid recent core observations are required for an assessment.";

    return {
      poolId,
      poolAddress,
      poolName,
      category: "insufficient",
      score: null,
      observationCount,
      latestObservationAt,
      dimensions: [liquidityDim, volumeDim, volatilityDim, transactionDim, confidenceDim],
      summary: `${reason} Missing or incomplete evidence is not interpreted as high risk.`,
    };
  }

  const availableDimensions = [liquidityDim, volumeDim, volatilityDim, transactionDim, confidenceDim]
    .filter((item) => item.status === "available" && item.score !== null);
  const totalWeight = availableDimensions.reduce((sum, item) => sum + item.weight, 0);
  const weightedScore = totalWeight > 0
    ? availableDimensions.reduce((sum, item) => sum + item.score! * item.weight, 0) / totalWeight
    : null;

  const score = weightedScore === null ? null : Math.round(Math.min(100, Math.max(0, weightedScore)));
  const category: RiskCategory = score === null
    ? "insufficient"
    : score <= POOL_RISK_THRESHOLDS.lowCategoryMax
      ? "low"
      : score <= POOL_RISK_THRESHOLDS.moderateCategoryMax
        ? "moderate"
        : "high";

  return {
    poolId,
    poolAddress,
    poolName,
    category,
    score,
    observationCount,
    latestObservationAt,
    dimensions: [liquidityDim, volumeDim, volatilityDim, transactionDim, confidenceDim],
    summary: `${category[0].toUpperCase()}${category.slice(1)} market-risk assessment based on ${observationCount} successful observations.`,
  };
}

export function riskCategoryForScore(score: number): Exclude<RiskCategory, "insufficient"> {
  return score <= POOL_RISK_THRESHOLDS.lowCategoryMax
    ? "low"
    : score <= POOL_RISK_THRESHOLDS.moderateCategoryMax
      ? "moderate"
      : "high";
}
