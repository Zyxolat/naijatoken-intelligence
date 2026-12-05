import {
  assessPoolRisk,
  normalizeTransactionActivity,
  POOL_RISK_THRESHOLDS,
  type PoolObservation,
  type RiskCategory,
} from "../risk/pool-risk";

export type MarketSnapshot = PoolObservation & { priceChange24h?: number | string | null };

export type IntelligencePool = {
  id: string;
  address: string;
  name: string | null;
  dexId: string | null;
  firstSeenAt: string;
};

export type SignalType =
  | "liquidity_increase"
  | "liquidity_decrease"
  | "volume_increase"
  | "volume_decrease"
  | "price_movement"
  | "transactions_increase"
  | "transactions_decrease"
  | "risk_category_change"
  | "newly_tracked_pool"
  | "stale_data"
  | "insufficient_evidence"
  | "liquidity_volume_divergence";

export type SignalSeverity = "informational" | "low" | "moderate" | "high";
export type DataConfidence = "strong" | "moderate" | "limited" | "insufficient" | "stale";
export type LatestCollectionEvidence = { outcome: "observed" | "not_returned" | "unknown"; createdAt: string };

export type MarketSignal = {
  id: string;
  type: SignalType;
  severity: SignalSeverity;
  title: string;
  explanation: string;
  pool: IntelligencePool;
  riskCategory: RiskCategory;
  riskScore: number | null;
  confidence: DataConfidence;
  confidenceReason: string;
  previousValue: number | null;
  currentValue: number | null;
  absoluteChange: number | null;
  percentageChange: number | null;
  previousAt: string | null;
  currentAt: string | null;
  evidenceCount: number;
  observationCount: number;
  freshnessAgeDays: number | null;
  riskDimensions: ReturnType<typeof assessPoolRisk>["dimensions"];
};

export const INTELLIGENCE_THRESHOLDS = {
  freshnessDays: POOL_RISK_THRESHOLDS.staleObservationDays,
  liquidityModerateChangePercent: POOL_RISK_THRESHOLDS.liquidityDeclinePercent,
  liquidityHighChangePercent: POOL_RISK_THRESHOLDS.severeLiquidityDeclinePercent,
  liquidityLowChangePercent: 20,
  volumeModerateChangePercent: POOL_RISK_THRESHOLDS.volumeDeclinePercent,
  volumeHighChangePercent: POOL_RISK_THRESHOLDS.severeVolumeDeclinePercent,
  volumeLowChangePercent: 20,
  priceModerateMovementPercent: POOL_RISK_THRESHOLDS.volatilityModeratePercent,
  priceHighMovementPercent: POOL_RISK_THRESHOLDS.volatilityHighPercent,
  priceLowMovementPercent: 8,
  transactionModerateChangePercent: POOL_RISK_THRESHOLDS.transactionDeclinePercent,
  transactionHighChangePercent: 80,
  transactionLowChangePercent: 20,
  newlyTrackedDays: 7,
} as const;

type Comparable = {
  previous: number;
  current: number;
  previousAt: string;
  currentAt: string;
  absoluteChange: number;
  percentageChange: number | null;
};

function finiteNonNegative(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function orderedUniqueSnapshots(snapshots: MarketSnapshot[]): MarketSnapshot[] {
  const byTime = new Map<number, MarketSnapshot>();
  for (const snapshot of snapshots) {
    const time = new Date(snapshot.observedAt).getTime();
    if (Number.isFinite(time)) byTime.set(time, snapshot);
  }
  return [...byTime.entries()].sort(([left], [right]) => left - right).map(([, row]) => row);
}

function comparison(snapshots: MarketSnapshot[], getValue: (snapshot: MarketSnapshot) => number | null): Comparable | null {
  const valid = snapshots.flatMap((snapshot) => {
    const value = getValue(snapshot);
    return value === null ? [] : [{ value, at: snapshot.observedAt }];
  });
  if (valid.length < 2) return null;
  const previous = valid[valid.length - 2];
  const current = valid[valid.length - 1];
  return {
    previous: previous.value,
    current: current.value,
    previousAt: previous.at,
    currentAt: current.at,
    absoluteChange: current.value - previous.value,
    percentageChange: previous.value > 0 ? ((current.value - previous.value) / previous.value) * 100 : null,
  };
}

function classifyConfidence(snapshots: MarketSnapshot[], now: Date, collectionEvidence?: LatestCollectionEvidence) {
  const latest = snapshots.at(-1);
  if (!latest) return { confidence: "insufficient" as const, reason: "No timestamped stored observations are available.", ageDays: null };
  const ageDays = Math.max(0, (now.getTime() - new Date(latest.observedAt).getTime()) / 86_400_000);
  if (ageDays > INTELLIGENCE_THRESHOLDS.freshnessDays) {
    return { confidence: "stale" as const, reason: `The latest stored observation is ${ageDays.toFixed(1)} days old, beyond the ${INTELLIGENCE_THRESHOLDS.freshnessDays}-day freshness window.`, ageDays };
  }
  const auditIsNewer = collectionEvidence
    && collectionEvidence.outcome !== "observed"
    && new Date(collectionEvidence.createdAt).getTime() > new Date(latest.observedAt).getTime();
  const auditReason = auditIsNewer
    ? ` The latest collection attempt was ${collectionEvidence.outcome}; this outcome lowers evidence confidence but does not establish pool inactivity.`
    : "";

  const fields = [
    (row: MarketSnapshot) => finiteNonNegative(row.liquidityUsd),
    (row: MarketSnapshot) => finiteNonNegative(row.volume24hUsd),
    (row: MarketSnapshot) => finiteNonNegative(row.priceUsd),
    (row: MarketSnapshot) => normalizeTransactionActivity(row.transactions24h)?.total ?? null,
  ];
  const comparableFields = fields.filter((getValue) => snapshots.filter((row) => getValue(row) !== null).length >= 2).length;
  if (snapshots.length >= 5 && comparableFields >= 3) {
    return auditIsNewer
      ? { confidence: "limited" as const, reason: `${snapshots.length} observations are fresh, but a later collection attempt was unresolved.${auditReason}`, ageDays }
      : { confidence: "strong" as const, reason: `${snapshots.length} distinct observations are fresh, with at least two valid values for ${comparableFields} market fields.`, ageDays };
  }
  if (snapshots.length >= 3 && comparableFields >= 2) {
    return auditIsNewer
      ? { confidence: "limited" as const, reason: `${snapshots.length} observations are fresh, but a later collection attempt was unresolved.${auditReason}`, ageDays }
      : { confidence: "moderate" as const, reason: `${snapshots.length} distinct observations are fresh, with comparable values for ${comparableFields} market fields.`, ageDays };
  }
  if (snapshots.length >= 2) {
    return { confidence: "limited" as const, reason: `${snapshots.length} distinct observations are available, but fewer than two market fields have comparable values or the stronger sample thresholds are not met.${auditReason}`, ageDays };
  }
  return { confidence: "insufficient" as const, reason: `At least two distinct timestamped observations are required to compare market values.${auditReason}`, ageDays };
}

function makeSignal(
  pool: IntelligencePool,
  riskCategory: RiskCategory,
  riskScore: number | null,
  riskDimensions: MarketSignal["riskDimensions"],
  confidence: ReturnType<typeof classifyConfidence>,
  observationCount: number,
  type: SignalType,
  severity: SignalSeverity,
  title: string,
  explanation: string,
  change: Comparable | null,
  evidenceCount: number,
  currentAt: string | null
): MarketSignal {
  const timestamp = change?.currentAt ?? currentAt ?? pool.firstSeenAt;
  return {
    id: `${pool.address}:${type}:${timestamp}`,
    type,
    severity,
    title,
    explanation,
    pool,
    riskCategory,
    riskScore,
    confidence: confidence.confidence,
    confidenceReason: confidence.reason,
    previousValue: change?.previous ?? null,
    currentValue: change?.current ?? null,
    absoluteChange: change?.absoluteChange ?? null,
    percentageChange: change?.percentageChange ?? null,
    previousAt: change?.previousAt ?? null,
    currentAt: change?.currentAt ?? currentAt,
    evidenceCount,
    observationCount,
    freshnessAgeDays: confidence.ageDays,
    riskDimensions,
  };
}

function changeSeverity(percent: number | null, low: number, moderate: number, high: number): SignalSeverity | null {
  if (percent === null) return null;
  const magnitude = Math.abs(percent);
  if (magnitude >= high) return "high";
  if (magnitude >= moderate) return "moderate";
  if (magnitude >= low) return "low";
  return null;
}

export function buildMarketSignals(
  pool: IntelligencePool,
  rawSnapshots: MarketSnapshot[],
  now = new Date(),
  collectionEvidence?: LatestCollectionEvidence
): MarketSignal[] {
  const snapshots = orderedUniqueSnapshots(rawSnapshots);
  const observations: PoolObservation[] = snapshots.map(({ observedAt, priceUsd, volume24hUsd, liquidityUsd, transactions24h }) => ({ observedAt, priceUsd, volume24hUsd, liquidityUsd, transactions24h }));
  const risk = assessPoolRisk(pool.id, pool.address, pool.name, observations, now);
  const confidence = classifyConfidence(snapshots, now, collectionEvidence);
  const latestAt = snapshots.at(-1)?.observedAt ?? null;
  const signals: MarketSignal[] = [];

  const metrics = [
    { field: "liquidity" as const, value: (row: MarketSnapshot) => finiteNonNegative(row.liquidityUsd), low: INTELLIGENCE_THRESHOLDS.liquidityLowChangePercent, moderate: INTELLIGENCE_THRESHOLDS.liquidityModerateChangePercent, high: INTELLIGENCE_THRESHOLDS.liquidityHighChangePercent },
    { field: "volume" as const, value: (row: MarketSnapshot) => finiteNonNegative(row.volume24hUsd), low: INTELLIGENCE_THRESHOLDS.volumeLowChangePercent, moderate: INTELLIGENCE_THRESHOLDS.volumeModerateChangePercent, high: INTELLIGENCE_THRESHOLDS.volumeHighChangePercent },
    { field: "price" as const, value: (row: MarketSnapshot) => { const price = finiteNonNegative(row.priceUsd); return price !== null && price > 0 ? price : null; }, low: INTELLIGENCE_THRESHOLDS.priceLowMovementPercent, moderate: INTELLIGENCE_THRESHOLDS.priceModerateMovementPercent, high: INTELLIGENCE_THRESHOLDS.priceHighMovementPercent },
    { field: "transactions" as const, value: (row: MarketSnapshot) => normalizeTransactionActivity(row.transactions24h)?.total ?? null, low: INTELLIGENCE_THRESHOLDS.transactionLowChangePercent, moderate: INTELLIGENCE_THRESHOLDS.transactionModerateChangePercent, high: INTELLIGENCE_THRESHOLDS.transactionHighChangePercent },
  ];
  const comparisons = new Map<string, Comparable>();

  for (const metric of metrics) {
    const change = comparison(snapshots, metric.value);
    if (!change) continue;
    comparisons.set(metric.field, change);
    const severity = changeSeverity(change.percentageChange, metric.low, metric.moderate, metric.high);
    if (!severity) continue;
    const direction = change.absoluteChange >= 0 ? "increase" : "decrease";
    if (metric.field === "price") {
      signals.push(makeSignal(pool, risk.category, risk.score, risk.dimensions, confidence, risk.observationCount, "price_movement", severity,
        "Significant sampled price movement", `Price ${direction}d ${Math.abs(change.percentageChange ?? 0).toFixed(1)}% between the latest two comparable stored observations. This measures a sampled change, not continuous volatility.`, change, 2, latestAt));
    } else {
      const type = `${metric.field}_${direction}` as SignalType;
      const label = metric.field === "liquidity" ? "Liquidity" : metric.field === "volume" ? "24h volume" : "24h transaction activity";
      signals.push(makeSignal(pool, risk.category, risk.score, risk.dimensions, confidence, risk.observationCount, type, severity,
        `Significant ${label.toLowerCase()} ${direction}`, `${label} ${direction}d ${Math.abs(change.percentageChange ?? 0).toFixed(1)}% between the latest two comparable stored observations.`, change, 2, latestAt));
    }
  }

  const liquidityChange = comparisons.get("liquidity");
  const volumeChange = comparisons.get("volume");
  if (liquidityChange?.percentageChange !== null && liquidityChange?.percentageChange !== undefined && volumeChange?.percentageChange !== null && volumeChange?.percentageChange !== undefined) {
    const oppositeDirections = Math.sign(liquidityChange.percentageChange) !== Math.sign(volumeChange.percentageChange);
    if (oppositeDirections && Math.abs(liquidityChange.percentageChange) >= INTELLIGENCE_THRESHOLDS.liquidityModerateChangePercent && Math.abs(volumeChange.percentageChange) >= INTELLIGENCE_THRESHOLDS.volumeModerateChangePercent) {
      signals.push(makeSignal(pool, risk.category, risk.score, risk.dimensions, confidence, risk.observationCount, "liquidity_volume_divergence", "moderate",
        "Liquidity and volume moved in opposite directions", `Liquidity changed ${liquidityChange.percentageChange.toFixed(1)}% while 24h volume changed ${volumeChange.percentageChange.toFixed(1)}% across their latest comparable samples. This divergence is descriptive and does not establish a cause.`, volumeChange, 4, latestAt));
    }
  }

  if (risk.category !== "insufficient" && snapshots.length >= 3) {
    const priorRisk = assessPoolRisk(pool.id, pool.address, pool.name, observations.slice(0, -1), now);
    if (priorRisk.category !== "insufficient" && priorRisk.category !== risk.category) {
      signals.push(makeSignal(pool, risk.category, risk.score, risk.dimensions, confidence, risk.observationCount, "risk_category_change", "moderate",
        "Existing market-risk category changed", `Reapplying the existing risk engine to the latest observation prefix changes its category from ${priorRisk.category} to ${risk.category}. No separate risk score is introduced.`, null, risk.observationCount, latestAt));
    }
  }

  if (confidence.confidence === "stale") {
    signals.push(makeSignal(pool, risk.category, risk.score, risk.dimensions, confidence, risk.observationCount, "stale_data", "informational",
      "Stored market data is stale", confidence.reason, null, risk.observationCount, latestAt));
  } else if (risk.category === "insufficient") {
    signals.push(makeSignal(pool, risk.category, null, risk.dimensions, confidence, risk.observationCount, "insufficient_evidence", "informational",
      "Insufficient evidence for an overall risk assessment", risk.summary, null, risk.observationCount, latestAt));
  }

  const firstSeen = new Date(pool.firstSeenAt).getTime();
  if (Number.isFinite(firstSeen) && now.getTime() - firstSeen <= INTELLIGENCE_THRESHOLDS.newlyTrackedDays * 86_400_000) {
    signals.push(makeSignal(pool, risk.category, risk.score, risk.dimensions, confidence, risk.observationCount, "newly_tracked_pool", "informational",
      "Pool recently entered tracked data", `This pool identity was first recorded by the collector on ${new Date(firstSeen).toISOString()}. This is not a claim about when the pool was created on-chain.`, null, 0, pool.firstSeenAt));
  }

  return signals;
}

export function compareSignalSeverity(left: SignalSeverity, right: SignalSeverity): number {
  const rank: Record<SignalSeverity, number> = { informational: 0, low: 1, moderate: 2, high: 3 };
  return rank[right] - rank[left];
}