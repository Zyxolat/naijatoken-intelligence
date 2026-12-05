import type { Metadata } from "next";
import "./globals.css";
import { WatchlistProvider } from "@/components/watchlist/watchlist-provider";

export const metadata: Metadata = {
  title: "NaijaToken Intelligence",
  description:
    "Solana ecosystem intelligence, token discovery, market analytics and token survival insights.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <WatchlistProvider>{children}</WatchlistProvider>
      </body>
    </html>
  );
}
