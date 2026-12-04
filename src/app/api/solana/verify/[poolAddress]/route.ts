import { NextResponse } from "next/server";
import { isValidSolanaPoolAddress } from "@/lib/pool-address";
import { verifySolanaAccount } from "@/lib/solana/verification";

const CACHE_HEADERS = {
  "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ poolAddress: string }> }
) {
  const { poolAddress } = await context.params;

  if (!isValidSolanaPoolAddress(poolAddress)) {
    return NextResponse.json(
      { success: false, error: "Invalid Solana public key." },
      { status: 400 }
    );
  }

  const verification = await verifySolanaAccount(poolAddress);
  if (verification.status === "temporarily_unavailable") {
    return NextResponse.json(
      { success: false, network: "mainnet-beta", verification: { status: verification.status, checkedAt: verification.checkedAt } },
      {
        status: verification.reason === "rate_limited" ? 429 : 503,
        headers: verification.retryAfterSeconds
          ? { "Retry-After": String(verification.retryAfterSeconds) }
          : undefined,
      }
    );
  }

  return NextResponse.json(
    { success: true, network: "mainnet-beta", source: "Solana mainnet RPC", verification },
    { headers: CACHE_HEADERS }
  );
}