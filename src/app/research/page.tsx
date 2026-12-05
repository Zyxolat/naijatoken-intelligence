import type { Metadata } from "next";
import ResearchAssistantClient from "@/components/tokens/research-assistant-client";

export const metadata: Metadata = {
  title: "Research Assistant | NaijaToken Intelligence",
  description: "Evidence-based analysis of tracked Solana pool observations.",
};

export default function ResearchPage() {
  return <ResearchAssistantClient />;
}
