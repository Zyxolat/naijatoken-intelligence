import type { Metadata } from "next";
import PoolDetailClient from "@/components/tokens/pool-detail-client";

export async function generateMetadata({ params }: { params: Promise<{ poolAddress: string }> }): Promise<Metadata> {
  const { poolAddress } = await params;
  return {
    title: `Solana Pool ${poolAddress.slice(0, 8)}…${poolAddress.slice(-6)} | NaijaToken Intelligence`,
    description: "Verified historical observations, explainable market risk, and liquidity intelligence for a tracked Solana pool.",
  };
}

export default function PoolDetailPage({ params }: { params: Promise<{ poolAddress: string }> }) {
  return <PoolDetailClient params={params} />;
}

export const instant = false;
