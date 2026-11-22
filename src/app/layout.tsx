import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "EquiGen - AI Equity Research Report Generator",
  description:
    "AI-assisted equity research drafting for analysts — faster financial modeling, filing ingestion, and research note generation. Early MVP.",
};

import { GlobalClientListeners } from "@/components/GlobalClientListeners";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <GlobalClientListeners />
        {children}
      </body>
    </html>
  );
}
