import type { Metadata } from "next";
import IntelligenceEngineClient from "@/components/tokens/intelligence-engine-client";

export const metadata: Metadata = {
  title: "Intelligence Engine | NaijaToken Intelligence",
  description: "Evidence-backed market changes from stored Solana pool observations.",
};

export default function IntelligencePage() {
  return <IntelligenceEngineClient />;
}
