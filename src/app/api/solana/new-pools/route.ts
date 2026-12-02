
import { connection, NextResponse } from "next/server";
import { getCoinGeckoData } from "@/lib/coingecko/client";

export async function GET() {
  await connection();
  try {
    const data = await getCoinGeckoData(
      "/onchain/networks/solana/new_pools?include=base_token%2Cdex&page=1"
    );

    return NextResponse.json({
      success: true,
      network: "solana",
      source: "CoinGecko / GeckoTerminal",
      fetchedAt: new Date().toISOString(),
      ...data,
    });
  } catch (error) {
    console.error(
      "Solana new-pools request failed:",
      error instanceof Error ? error.message : "Unknown error"
    );

    return NextResponse.json(
      {
        success: false,
        error: "Unable to retrieve Solana pool data.",
      },
      { status: 502 }
    );
  }
}
