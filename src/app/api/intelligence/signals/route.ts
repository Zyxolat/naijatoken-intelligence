import { connection, NextResponse } from "next/server";
import { buildIntelligenceOverview, loadIntelligenceDataset } from "@/lib/intelligence/data";
import { parseSignalQuery, querySignals } from "@/lib/intelligence/signal-query";

export async function GET(request: Request) {
  await connection();
  const query = parseSignalQuery(new URL(request.url).searchParams);
  if (typeof query === "string") {
    return NextResponse.json({ success: false, error: query }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const dataset = await loadIntelligenceDataset();
    const result = querySignals(dataset.signals, query);
    return NextResponse.json({
      success: true,
      source: "Stored Supabase pool snapshots and existing risk assessments",
      generatedAt: dataset.generatedAt,
      overview: buildIntelligenceOverview(dataset),
      facets: {
        dexes: [...new Set(dataset.pools.map((pool) => pool.dexId?.trim()).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b)),
      },
      ...result,
      coverage: dataset.coverage,
      searchFields: ["pool name (including provider pair labels when present)", "pool address", "DEX"],
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Intelligence signals failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ success: false, error: "Unable to retrieve intelligence signals." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
