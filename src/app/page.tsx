"use client";

import LivePools from "@/components/tokens/live-pools";
import PoolRiskIntelligence from "@/components/tokens/pool-risk-intelligence";
import TrackedPoolDiscovery from "@/components/tokens/tracked-pool-discovery";
import GlobalPoolSearch from "@/components/tokens/global-pool-search";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { activeWorkspaceLabel, workspaceDestinations } from "@/lib/workspace-navigation";

import {
  Activity,
  BarChart3,
  Bell,
  Compass,
  Cpu,
  Sparkles,
  Eye,
  LayoutDashboard,
  Menu,
  ShieldAlert,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useEffect, useState } from "react";

type AnalyticsOverview = {
  success: boolean;
  metrics: {
    totalTrackedPools: number;
    totalSnapshots: number;
    poolsWithObservations: number;
    totalLiquidityUsd: number;
    totalVolume24hUsd: number;
    latestObservationAt: string | null;
  };
};

type LiquidityHistoryResponse = {
  success: boolean;
  history: {
    observedAt: string;
    totalLiquidityUsd: number;
    poolsObserved: number;
  }[];
};

type SurvivalResponse = {
  success: boolean;
  summary: {
    collectionRuns: number;
    baselinePools: number;
    latestCollection: {
      started_at: string;
      status: string;
      requested_count: number;
      observed_count: number;
    } | null;
  };
  cohorts: {
    label: string;
    days: number;
    status: "pending" | "evaluating";
    eligiblePools: number;
    reobservedPools: number;
    unresolvedPools: number;
    reobservationRate: number | null;
  }[];
};

function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
}



const navIcons = {
  Overview: LayoutDashboard,
  "Discover Tokens": Compass,
  "Survival Intelligence": Activity,
  "Research Assistant": Sparkles,
  Watchlist: Eye,
  "Intelligence Engine": Cpu,
};

const navItems = workspaceDestinations.map((destination) => ({
  ...destination,
  icon: navIcons[destination.label],
}));

function MetricCard({
  label,
  value,
  change,
  icon: Icon,
}: {
  label: string;
  value: string;
  change: string;
  icon: typeof Activity;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-400">{label}</p>
        <div className="rounded-xl bg-violet-500/10 p-2 text-violet-400">
          <Icon size={18} />
        </div>
      </div>
      <p className="mt-4 text-2xl font-semibold tracking-tight text-white">{value}</p>
      <p className="mt-2 text-xs text-emerald-400">{change}</p>
    </div>
  );
}

export default function Home() {
  const pathname = usePathname();
  const [activeNav, setActiveNav] = useState("Overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [analyticsError, setAnalyticsError] = useState(false);
  const [liquidityHistory, setLiquidityHistory] = useState<LiquidityHistoryResponse["history"]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [survival, setSurvival] = useState<SurvivalResponse | null>(null);
  const [survivalError, setSurvivalError] = useState(false);

  useEffect(() => {
    function updateActiveNav() {
      setActiveNav(activeWorkspaceLabel(window.location.pathname, window.location.hash));
    }
    updateActiveNav();
    window.addEventListener("hashchange", updateActiveNav);
    window.addEventListener("popstate", updateActiveNav);
    return () => {
      window.removeEventListener("hashchange", updateActiveNav);
      window.removeEventListener("popstate", updateActiveNav);
    };
  }, [pathname]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadAnalytics() {
      try {
        const response = await fetch("/api/analytics/overview", {
          signal: controller.signal,
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Analytics request failed");
        }

        const result: AnalyticsOverview = await response.json();

        if (!result.success) {
          throw new Error("Analytics response was unsuccessful");
        }

        setAnalytics(result);
        setAnalyticsError(false);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }

        console.error("Dashboard analytics error:", error);
        setAnalyticsError(true);
      }
    }

    async function loadLiquidityHistory() {
      try {
        const response = await fetch("/api/analytics/liquidity-history", {
          signal: controller.signal,
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Liquidity history request failed");
        }

        const result: LiquidityHistoryResponse = await response.json();

        if (!result.success || !Array.isArray(result.history)) {
          throw new Error("Liquidity history response was unsuccessful");
        }

        setLiquidityHistory(result.history);
        setHistoryError(false);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }

        console.error("Liquidity history error:", error);
        setHistoryError(true);
      }
    }

    async function loadSurvival() {
      try {
        const response = await fetch("/api/analytics/survival", {
          signal: controller.signal,
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Survival analytics request failed");
        }

        const result: SurvivalResponse = await response.json();

        if (!result.success || !Array.isArray(result.cohorts)) {
          throw new Error("Survival analytics response was unsuccessful");
        }

        setSurvival(result);
        setSurvivalError(false);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }

        console.error("Survival analytics error:", error);
        setSurvivalError(true);
      }
    }

    loadAnalytics();
    loadLiquidityHistory();
    loadSurvival();

    return () => controller.abort();
  }, []);

  const metrics = analytics?.metrics;

  const liquidityChartData = liquidityHistory.map((point) => ({
    time: new Date(point.observedAt).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    observedAt: new Date(point.observedAt).toLocaleString(),
    liquidity: point.totalLiquidityUsd,
    poolsObserved: point.poolsObserved,
  }));

  const survivalCohorts = survival?.cohorts ?? [
    { label: "7-day", days: 7, status: "pending" as const, eligiblePools: 0, reobservedPools: 0, unresolvedPools: 0, reobservationRate: null },
    { label: "30-day", days: 30, status: "pending" as const, eligiblePools: 0, reobservedPools: 0, unresolvedPools: 0, reobservationRate: null },
    { label: "90-day", days: 90, status: "pending" as const, eligiblePools: 0, reobservedPools: 0, unresolvedPools: 0, reobservationRate: null },
  ];

  const thirtyDayCohort = survivalCohorts.find((cohort) => cohort.days === 30);

  const metricStatus = analytics
    ? `Stored observations · latest snapshot ${metrics?.latestObservationAt ? new Date(metrics.latestObservationAt).toLocaleString() : "unavailable"}`
    : analyticsError
      ? "Analytics temporarily unavailable"
      : "Loading historical analytics...";

  return (
    <main className="min-h-screen bg-[#090c12] text-slate-100">
      <div className="flex min-h-screen">
        {mobileMenu && (
          <button
            aria-label="Close navigation"
            onClick={() => setMobileMenu(false)}
            className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          />
        )}

        <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-white/[0.07] bg-[#0d1119] p-5 transition-transform lg:static lg:translate-x-0 ${mobileMenu ? "translate-x-0" : "-translate-x-full"}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-emerald-400">
                <Zap size={22} className="text-white" />
              </div>
              <div>
                <h1 className="text-sm font-bold tracking-wide text-white">NAIJATOKEN</h1>
                <p className="text-[10px] tracking-[0.25em] text-violet-400">INTELLIGENCE</p>
              </div>
            </div>
            <button onClick={() => setMobileMenu(false)} className="text-slate-400 lg:hidden" aria-label="Close menu">
              <X size={20} />
            </button>
          </div>

          <div className="mt-10">
            <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Workspace</p>
            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.label;
                const itemClass = `flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition ${active ? "bg-violet-500/15 text-violet-300" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`;
                if (item.href) {
                  return (
                    <Link key={item.label} href={item.href} onClick={() => { setActiveNav(item.label); setMobileMenu(false); }} aria-current={active ? "page" : undefined} className={itemClass}>
                      <Icon size={18} />
                      {item.label}
                      {item.label === "Survival Intelligence" && <span className="ml-auto rounded-md bg-emerald-400/10 px-2 py-1 text-[9px] text-emerald-400">NEW</span>}
                    </Link>
                  );
                }
                return (
                  <button key={item.label} type="button" disabled title={`${item.label} is not available yet`} aria-label={`${item.label}, unavailable`} className={`${itemClass} cursor-not-allowed opacity-45`}>
                    <Icon size={18} />
                    {item.label}
                    <span className="ml-auto text-[9px]">Unavailable</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mt-auto rounded-2xl border border-violet-400/15 bg-gradient-to-br from-violet-500/10 to-emerald-400/5 p-4">
            <div className="mb-3 flex items-center gap-2 text-violet-300">
              <Cpu size={17} />
              <span className="text-xs font-semibold">Intelligence Engine</span>
            </div>
            <p className="text-xs leading-5 text-slate-400">Explore sampled market changes with supporting stored-observation evidence.</p>
            <Link href="/intelligence" className="mt-4 inline-flex items-center gap-2 text-[10px] text-emerald-400 hover:text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Open Intelligence Engine
            </Link>
          </div>

          <div className="mt-5 flex items-center gap-3 border-t border-white/[0.07] pt-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-500/20 text-sm font-bold text-violet-300">N</div>
            <div>
              <p className="text-xs font-semibold text-white">Guest Analyst</p>
              <p className="text-[10px] text-slate-500">Free workspace</p>
            </div>
          </div>
        </aside>

        <section className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex min-h-[72px] flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-[#090c12]/90 px-5 py-3 backdrop-blur-xl md:flex-nowrap md:px-8">
            <div className="flex items-center gap-3">
              <button onClick={() => setMobileMenu(true)} className="text-slate-300 lg:hidden" aria-label="Open menu">
                <Menu size={22} />
              </button>
              <div>
                <p className="text-xs text-slate-500">Workspace / {activeNav}</p>
                <h2 className="text-sm font-semibold text-white md:text-base">{activeNav}</h2>
              </div>
            </div>
            <div className="order-3 flex w-full items-center gap-2 md:order-none md:w-auto md:gap-4">
              <GlobalPoolSearch className="w-full md:w-72" />
              <button disabled title="Notifications are not available yet" aria-label="Notifications unavailable" className="hidden rounded-xl border border-white/10 p-2 text-slate-500 md:block disabled:cursor-not-allowed">
                <Bell size={17} />
              </button>
              <button disabled title="Wallet connection is not available yet" className="hidden cursor-not-allowed items-center gap-2 rounded-xl bg-violet-500/40 px-3 py-2 text-xs font-semibold text-white/60 sm:flex">
                <Wallet size={15} />
                <span>Wallet unavailable</span>
              </button>
            </div>
          </header>

          <div id="overview" className="mx-auto max-w-[1500px] space-y-7 p-5 md:p-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <div className="mb-2 flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-400">Solana ecosystem intelligence</p>
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-white md:text-3xl">Discover the signal. Understand the market. Stay ahead.</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Explore emerging Solana pools, compare evidence-backed market-risk assessments, and investigate survival cohorts without confusing missing observations with failure.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="#discover" className="rounded-xl bg-violet-500 px-4 py-3 text-xs font-semibold text-white hover:bg-violet-400">Discover pools</Link>
                  <Link href="/intelligence" className="rounded-xl border border-violet-400/20 bg-violet-500/10 px-4 py-3 text-xs font-semibold text-violet-200">Open Intelligence Engine</Link>
                  <Link href="/research" className="rounded-xl border border-white/10 px-4 py-3 text-xs font-semibold text-slate-300">Research a pool</Link>
                </div>
              </div>
              <div className="flex items-center gap-2 self-start rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[10px] text-amber-300 sm:self-auto">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                LIVE FEEDS · RECORDED ANALYTICS
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Tracked Solana Pools"
                value={metrics ? metrics.totalTrackedPools.toLocaleString() : analyticsError ? "Unavailable" : "Loading..."}
                change={metricStatus}
                icon={Compass}
              />
              <MetricCard
                label="Tracked Pool 24h Volume"
                value={metrics ? formatUsd(metrics.totalVolume24hUsd) : analyticsError ? "Unavailable" : "Loading..."}
                change="Latest valid 24h volume per pool"
                icon={BarChart3}
              />
              <MetricCard
                label="Pools with Observations"
                value={metrics ? metrics.poolsWithObservations.toLocaleString() : analyticsError ? "Unavailable" : "Loading..."}
                change="Pools with recorded market data"
                icon={Activity}
              />
              <MetricCard
                label="Historical Snapshots"
                value={metrics ? metrics.totalSnapshots.toLocaleString() : analyticsError ? "Unavailable" : "Loading..."}
                change="Stored market observations"
                icon={ShieldAlert}
              />
            </div>

            <p className="text-[10px] leading-5 text-slate-500">
              Market observations are provided by CoinGecko / GeckoTerminal and stored in Supabase; survival cohorts use collection audit records.
            </p>

            <div className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
              <div className="rounded-2xl border border-white/[0.07] bg-[#11151d] p-5 md:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">Tracked Pool Liquidity</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Aggregate liquidity recorded at each collection run
                    </p>
                  </div>
                  <span className="rounded-lg border border-emerald-400/15 bg-emerald-400/5 px-3 py-2 text-[10px] text-emerald-300">
                    SUPABASE OBSERVATIONS
                  </span>
                </div>

                {liquidityChartData.length > 0 ? (
                  <>
                    <div className="mt-5">
                      <p className="text-3xl font-bold text-white">
                        {formatUsd(liquidityChartData[liquidityChartData.length - 1].liquidity)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Latest observed total · {liquidityChartData[liquidityChartData.length - 1].poolsObserved} pools
                      </p>
                    </div>
                    <div className="mt-5 h-[240px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={liquidityChartData}>
                          <defs>
                            <linearGradient id="liquidityGradient" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.35} />
                              <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid stroke="#ffffff0c" vertical={false} />
                          <XAxis
                            dataKey="time"
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#64748b", fontSize: 11 }}
                          />
                          <YAxis
                            tickFormatter={(value: number) => formatUsd(value)}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#64748b", fontSize: 10 }}
                            width={75}
                          />
                          <Tooltip
                            labelFormatter={(_, payload) =>
                              payload?.[0]?.payload?.observedAt ?? ""
                            }
                            formatter={(value, _name, item) => [
                              formatUsd(Number(value)),
                              `Liquidity · ${item.payload.poolsObserved} pools`,
                            ]}
                            contentStyle={{
                              background: "#171d29",
                              border: "1px solid #ffffff18",
                              borderRadius: 12,
                              color: "#fff",
                            }}
                          />
                          <Area
                            type="linear"
                            dataKey="liquidity"
                            stroke="#a78bfa"
                            strokeWidth={2.5}
                            fill="url(#liquidityGradient)"
                            dot={{ r: 4, fill: "#a78bfa" }}
                            activeDot={{ r: 6 }}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                    <p className="mt-3 text-[10px] leading-5 text-amber-300">
                      Overview liquidity sums the latest valid observation for each pool.
                      This history groups observations by collection timestamp, so populations and totals can differ.
                      Missing liquidity is excluded; it is not treated as zero liquidity.
                    </p>
                  </>
                ) : (
                  <div className="mt-8 flex h-[240px] items-center justify-center text-sm text-slate-500">
                    {historyError ? "Liquidity history unavailable" : "Waiting for collection observations..."}
                  </div>
                )}
              </div>

              <div id="survival" className="scroll-mt-24 rounded-2xl border border-white/[0.07] bg-[#11151d] p-5 md:p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-white">Survival Intelligence</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Confirmed pool re-observation · Supabase audit data
                    </p>
                  </div>
                  <Activity size={18} className="text-emerald-400" />
                </div>

                <div className="mt-6 rounded-xl border border-amber-400/15 bg-amber-400/5 p-4">
                  <p className="text-xs text-slate-400">30-day confirmed re-observation rate</p>
                  <p className="mt-2 text-2xl font-bold text-white">
                    {survivalError
                      ? "Unavailable"
                      : thirtyDayCohort?.reobservationRate != null
                        ? `${thirtyDayCohort.reobservationRate}%`
                        : "Insufficient data"}
                  </p>
                  <p className="mt-2 text-[10px] text-amber-300">
                    {survivalError
                      ? "Unable to retrieve collection history"
                      : `${survival?.summary.baselinePools ?? 0} baseline pools · ${survival?.summary.collectionRuns ?? 0} collection runs`}
                  </p>
                </div>

                <div className="mt-5 space-y-5">
                  {survivalCohorts.map((cohort) => (
                    <div key={cohort.days}>
                      <div className="mb-2 flex justify-between text-xs">
                        <span className="text-slate-400">{cohort.label} cohort</span>
                        <span className={`font-semibold ${cohort.status === "pending" ? "text-amber-300" : "text-emerald-300"}`}>
                          {survivalError ? "Unavailable" : !survival ? "Loading" : cohort.status === "pending" ? "Pending" : "Evaluating"}
                        </span>
                      </div>
                      <p className="mb-2 text-[10px] text-slate-500">
                        {cohort.eligiblePools} eligible · {cohort.reobservedPools} re-observed · {cohort.unresolvedPools} unresolved
                      </p>
                      <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full bg-emerald-400"
                          style={{
                            width: `${cohort.reobservationRate ?? 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <p className="mt-6 text-[10px] leading-5 text-slate-500">
                  Re-observation requires a successful observation at or after each cohort horizon.
                  Missing observations are unresolved, not proof of pool death.
                </p>
              </div>
            </div>

            <div id="discover" className="scroll-mt-24 space-y-5">
              <TrackedPoolDiscovery />
              <LivePools />
            </div>
            <PoolRiskIntelligence />

            {metrics?.latestObservationAt && (
              <p className="text-[11px] text-slate-500">
                Latest pool observation: {new Date(metrics.latestObservationAt).toLocaleString()}
                {" · "}Tracked liquidity: {formatUsd(metrics.totalLiquidityUsd)}
              </p>
            )}

            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-violet-400/15 bg-gradient-to-r from-violet-500/10 via-[#11151d] to-emerald-400/5 p-5 md:flex-row md:items-center md:p-6">
              <div className="flex items-start gap-3">
                <div className="rounded-xl bg-violet-500/15 p-3 text-violet-300"><Sparkles size={20} /></div>
                <div>
                  <p className="text-sm font-semibold text-white">Your next market insight starts here</p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">Explore token activity, liquidity changes and emerging market patterns.</p>
                </div>
              </div>
              <Link href="/research" className="flex items-center justify-center gap-2 rounded-xl bg-violet-500 px-4 py-3 text-xs font-semibold text-white hover:bg-violet-400">
                Explore Research <Sparkles size={14} />
              </Link>
            </div>

            <footer className="flex flex-col justify-between gap-2 border-t border-white/[0.07] pt-5 text-[10px] text-slate-600 sm:flex-row">
              <p>© 2026 NaijaToken Intelligence. Built for the Solana ecosystem.</p>
              <p>Tracked pool analytics · Survival metrics pending sufficient history</p>
            </footer>
          </div>
        </section>
      </div>
    </main>
  );
}

