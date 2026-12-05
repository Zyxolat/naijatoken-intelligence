import { normalizeTransactionActivity, type PoolRiskAssessment } from "../risk/pool-risk";

export type WatchlistSnapshot = {
  observedAt: string;
  priceUsd: number | string | null;
  volume24hUsd: number | string | null;
  liquidityUsd: number | string | null;
  transactions24h: unknown;
};

export type ComparableChange = {
  status: "increased" | "decreased" | "unchanged" | "missing" | "baseline";
  previousValue: number | null;
  currentValue: number | null;
  previousAt: string | null;
  currentAt: string | null;
  absoluteDifference: number | null;
  percentageDifference: number | null;
  summary: string;
};

function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function positiveValue(value: unknown): number | null {
  const parsed = numberValue(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

function transactionValue(value: unknown): number | null {
  const activity = normalizeTransactionActivity(value);
  return activity?.total ?? null;
}

function deduplicateSnapshots(rows: WatchlistSnapshot[]): WatchlistSnapshot[] {
  const byTimestamp = new Map<number, WatchlistSnapshot>();
  for (const row of rows) {
    const timestamp = new Date(row.observedAt).getTime();
    if (Number.isFinite(timestamp)) byTimestamp.set(timestamp, row);
  }
  return [...byTimestamp.entries()].sort(([a], [b]) => a - b).map(([, row]) => row);
}

export function compareLatestValues(
  rows: WatchlistSnapshot[],
  field: "liquidity" | "volume" | "price" | "transactions",
  label: string
): ComparableChange {
  const snapshots = deduplicateSnapshots(rows);
  const readable = (row: WatchlistSnapshot): number | null => {
    if (field === "liquidity") return positiveValue(row.liquidityUsd);
    if (field === "volume") return numberValue(row.volume24hUsd);
    if (field === "price") return positiveValue(row.priceUsd);
    return transactionValue(row.transactions24h);
  };

  const comparable = snapshots
    .map((row) => ({ row, value: readable(row) }))
    .filter((item): item is { row: WatchlistSnapshot; value: number } => item.value !== null);

  if (comparable.length === 0) {
    return { status: "missing", previousValue: null, currentValue: null, previousAt: null, currentAt: null, absoluteDifference: null, percentageDifference: null, summary: `No comparable ${label.toLowerCase()} observations are available.` };
  }
  if (comparable.length === 1) {
    const current = comparable[0];
    return { status: "baseline", previousValue: null, currentValue: current.value, previousAt: null, currentAt: current.row.observedAt, absoluteDifference: null, percentageDifference: null, summary: "Only one comparable observation; a trend cannot be established." };
  }

  const previous = comparable[comparable.length - 2];
  const current = comparable[comparable.length - 1];
  const absoluteDifference = current.value - previous.value;
  const percentageDifference = previous.value === 0 ? null : ((current.value - previous.value) / previous.value) * 100;
  const status = absoluteDifference > 0 ? "increased" : absoluteDifference < 0 ? "decreased" : "unchanged";
  const summary = status === "unchanged"
    ? `${label} was unchanged between comparable observations.`
    : `${label} ${status === "increased" ? "increased" : "decreased"}${percentageDifference === null ? "" : ` by ${Math.abs(percentageDifference).toFixed(1)}%`} between the latest comparable observations.`;

  return {
    status,
    previousValue: previous.value,
    currentValue: current.value,
    previousAt: previous.row.observedAt,
    currentAt: current.row.observedAt,
    absoluteDifference,
    percentageDifference,
    summary,
  };
}

export function riskCategoryChanged(previous: PoolRiskAssessment | null, current: PoolRiskAssessment): boolean {
  return previous !== null && previous.category !== current.category;
}

export function isObservationFresh(timestamp: string | null, now = new Date(), staleDays = 7): boolean {
  if (!timestamp) return false;
  const observed = new Date(timestamp).getTime();
  if (!Number.isFinite(observed)) return false;
  const ageDays = Math.max(0, (now.getTime() - observed) / 86_400_000);
  return ageDays <= staleDays;
}
