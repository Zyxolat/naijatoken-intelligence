import { compareSignalSeverity, type DataConfidence, type MarketSignal, type SignalSeverity, type SignalType } from "./market-signals";
import type { RiskCategory } from "../risk/pool-risk";

export const SIGNAL_TYPES: SignalType[] = [
  "liquidity_increase", "liquidity_decrease", "volume_increase", "volume_decrease", "price_movement",
  "transactions_increase", "transactions_decrease", "risk_category_change", "newly_tracked_pool",
  "stale_data", "insufficient_evidence", "liquidity_volume_divergence",
];
export const SIGNAL_SEVERITIES: SignalSeverity[] = ["informational", "low", "moderate", "high"];
export const RISK_CATEGORIES: RiskCategory[] = ["low", "moderate", "high", "insufficient"];
export type SignalSort = "recent" | "severity" | "change";
export type SignalFreshness = "all" | "fresh" | "stale" | "insufficient";

export type SignalQuery = {
  q: string;
  category: SignalType | "all";
  severity: SignalSeverity | "all";
  risk: RiskCategory | "all";
  dex: string;
  freshness: SignalFreshness;
  sort: SignalSort;
  page: number;
  pageSize: number;
};

export function parseSignalQuery(params: URLSearchParams): SignalQuery | string {
  const category = params.get("category") ?? "all";
  const severity = params.get("severity") ?? "all";
  const risk = params.get("risk") ?? "all";
  const freshness = params.get("freshness") ?? "all";
  const sort = params.get("sort") ?? "recent";
  const page = params.get("page") ?? "1";
  const pageSize = params.get("pageSize") ?? "20";

  if (category !== "all" && !SIGNAL_TYPES.includes(category as SignalType)) return "Invalid signal category.";
  if (severity !== "all" && !SIGNAL_SEVERITIES.includes(severity as SignalSeverity)) return "Invalid signal severity.";
  if (risk !== "all" && !RISK_CATEGORIES.includes(risk as RiskCategory)) return "Invalid risk category.";
  if (!(["all", "fresh", "stale", "insufficient"] as string[]).includes(freshness)) return "Invalid freshness filter.";
  if (!(["recent", "severity", "change"] as string[]).includes(sort)) return "Invalid signal sort.";
  if (!/^\d+$/.test(page) || Number(page) < 1) return "Page must be a positive integer.";
  if (!/^\d+$/.test(pageSize) || Number(pageSize) < 1 || Number(pageSize) > 50) return "Page size must be between 1 and 50.";

  return {
    q: (params.get("q") ?? "").trim().toLocaleLowerCase("en-US").slice(0, 120),
    category: category as SignalQuery["category"],
    severity: severity as SignalQuery["severity"],
    risk: risk as SignalQuery["risk"],
    dex: (params.get("dex") ?? "").trim().toLocaleLowerCase("en-US").slice(0, 80),
    freshness: freshness as SignalFreshness,
    sort: sort as SignalSort,
    page: Math.min(Number(page), 100_000),
    pageSize: Number(pageSize),
  };
}

export function querySignals(signals: MarketSignal[], query: SignalQuery) {
  const filtered = signals.filter((signal) => {
    const searchable = `${signal.pool.name ?? ""} ${signal.pool.address} ${signal.pool.dexId ?? ""}`.toLocaleLowerCase("en-US");
    const matchesText = !query.q || searchable.includes(query.q);
    const matchesDex = !query.dex || (signal.pool.dexId ?? "").toLocaleLowerCase("en-US") === query.dex;
    const matchesFreshness = query.freshness === "all"
      || (query.freshness === "stale" && signal.confidence === "stale")
      || (query.freshness === "insufficient" && signal.confidence === "insufficient")
      || (query.freshness === "fresh" && signal.confidence !== "stale" && signal.confidence !== "insufficient");
    return matchesText
      && matchesDex
      && matchesFreshness
      && (query.category === "all" || signal.type === query.category)
      && (query.severity === "all" || signal.severity === query.severity)
      && (query.risk === "all" || signal.riskCategory === query.risk);
  });

  if (query.sort === "severity") {
    filtered.sort((left, right) => compareSignalSeverity(left.severity, right.severity) || (right.currentAt ?? "").localeCompare(left.currentAt ?? ""));
  } else if (query.sort === "change") {
    filtered.sort((left, right) => Math.abs(right.percentageChange ?? -1) - Math.abs(left.percentageChange ?? -1));
  } else {
    filtered.sort((left, right) => (right.currentAt ?? "").localeCompare(left.currentAt ?? ""));
  }

  const total = filtered.length;
  const start = (query.page - 1) * query.pageSize;
  return {
    signals: filtered.slice(start, start + query.pageSize),
    pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.ceil(total / query.pageSize) },
  };
}

export function confidenceLabel(confidence: DataConfidence): string {
  const labels: Record<DataConfidence, string> = {
    strong: "Strong evidence",
    moderate: "Moderate evidence",
    limited: "Limited evidence",
    insufficient: "Insufficient evidence",
    stale: "Stale evidence",
  };
  return labels[confidence];
}
