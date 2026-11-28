import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { Providers } from "@/components/providers";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "Pact — save together",
  description:
    "A group commitment savings pact. Everyone locks the same amount toward one date. You never lose money you put in.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full bg-stone-50 text-stone-900">
        <Providers>
          <header className="mx-auto flex w-full max-w-md items-center justify-between px-5 pt-6">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              Pact
            </Link>
            <span className="text-xs text-stone-500">devnet</span>
          </header>
          <main className="mx-auto w-full max-w-md px-5 pb-16 pt-4">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
