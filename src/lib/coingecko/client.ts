
import { z } from "zod";

const CoinGeckoResponseSchema = z.object({
  data: z.array(z.unknown()),
  included: z.array(z.unknown()).optional(),
  meta: z.unknown().optional(),
}).passthrough();

const baseUrl =
  process.env.COINGECKO_API_BASE_URL ??
  "https://pro-api.coingecko.com/api/v3";

export async function getCoinGeckoData(path: string) {
  const apiKey = process.env.COINGECKO_API_KEY;

  if (!apiKey) {
    throw new Error("CoinGecko API key is not configured.");
  }

  if (!path.startsWith("/onchain/")) {
    throw new Error("Unsupported CoinGecko endpoint.");
  }

  const response = await fetch(`${baseUrl}${path}`, {
    headers: {
      accept: "application/json",
      "x-cg-pro-api-key": apiKey,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    throw new Error(`CoinGecko API returned HTTP ${response.status}.`);
  }

  const json: unknown = await response.json();
  const parsed = CoinGeckoResponseSchema.safeParse(json);

  if (!parsed.success) {
    throw new Error("CoinGecko returned an unexpected response format.");
  }

  return parsed.data;
}
