import type { Metadata } from "next";
import { Inter, Oswald } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const oswald = Oswald({ variable: "--font-oswald", subsets: ["latin"], weight: ["700"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], weight: ["400", "600", "700"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "Pact — save together",
  description:
    "A group commitment savings pact. Everyone locks the same amount toward one date. You never lose money you put in.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${oswald.variable} ${inter.variable} h-full`}>
      <body className="min-h-full bg-alabaster text-body">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
