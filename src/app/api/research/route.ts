import { NextResponse } from "next/server";
import { buildResearchReport, ResearchError } from "@/lib/research/research-report";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const address = (url.searchParams.get("address") ?? "").trim();
  const rawLimit = Number(url.searchParams.get("limit") ?? 365);
  const limit = Number.isFinite(rawLimit) ? Math.min(1000, Math.max(1, Math.floor(rawLimit))) : 365;

  if (address.length > 44) {
    return NextResponse.json(
      { success: false, error: "Pool address is too long." },
      { status: 400 }
    );
  }

  try {
    const report = await buildResearchReport(address, new Date(), limit);
    return NextResponse.json(report, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof ResearchError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status }
      );
    }

    console.error("Research report failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { success: false, error: "Unable to generate the research report." },
      { status: 502 }
    );
  }
}
