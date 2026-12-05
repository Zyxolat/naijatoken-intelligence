import { connection, NextResponse } from "next/server";
import { buildIntelligenceOverview, loadIntelligenceDataset } from "@/lib/intelligence/data";

export async function GET() {
  await connection();
  try {
    const dataset = await loadIntelligenceDataset();
    return NextResponse.json(buildIntelligenceOverview(dataset), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Intelligence overview failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ success: false, error: "Unable to calculate intelligence overview." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
