import { connection, NextResponse } from "next/server";
import { loadIntelligenceDataset } from "@/lib/intelligence/data";

export async function GET(_request: Request, { params }: { params: Promise<{ signalId: string }> }) {
  await connection();
  const { signalId } = await params;
  if (!signalId || signalId.length > 512) {
    return NextResponse.json({ success: false, error: "Invalid signal identifier." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const dataset = await loadIntelligenceDataset();
    const signal = dataset.signals.find((item) => item.id === signalId);
    if (!signal) {
      return NextResponse.json({ success: false, error: "Signal not found in the current stored evidence." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({
      success: true,
      generatedAt: dataset.generatedAt,
      signal,
      evidence: {
        methodology: "The signal is deterministically recalculated from unique timestamped Supabase snapshots for this pool. It is not a forecast or causal explanation.",
        confidenceLimitation: signal.confidenceReason,
        observationCount: signal.observationCount,
        evidenceCount: signal.evidenceCount,
        nextInvestigation: "Open the pool detail and Research Assistant to compare the stored samples and existing risk dimensions. Confirm subsequent collection observations before drawing conclusions.",
        links: {
          pool: `/pools/${encodeURIComponent(signal.pool.address)}`,
          research: `/research?address=${encodeURIComponent(signal.pool.address)}`,
        },
      },
      coverage: dataset.coverage,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Intelligence signal detail failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ success: false, error: "Unable to retrieve signal evidence." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
