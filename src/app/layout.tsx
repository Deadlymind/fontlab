import type { Metadata, Viewport } from "next";
import { Work_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import { DesignArrives } from "@/design/arrive";
import { Arrive } from "@/kit/Arrive";
import { openGraph, product, twitter } from "@/site/product";
import { lookBack } from "@/site/returning";
import { Shell } from "@/site/Shell";
import "./globals.css";
import { LanguageRuntime } from "./language";

const work = Work_Sans({ subsets: ["latin"], variable: "--work", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(product.url),
  title: `${product.name} — ${product.headline.replace(/\.$/, "")}`,
  description: product.about,
  alternates: { canonical: "/" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }], apple: "/icons/apple.png" },
  openGraph,
  twitter,
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1e3d" },
  ],
};

export default function Layout({ children }: { children: ReactNode }) {
  // The headlines are set in the font that the app itself makes. See src/app/fonts.
  preload("/fonts/house.woff", { as: "font", type: "font/woff", crossOrigin: "anonymous" });
  return (
    <html lang="en" className={work.variable} suppressHydrationWarning>
      <head>
        <DesignArrives here="new" />
      </head>
      <body>
        <Arrive />
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed text, nothing from outside goes in */}
        <script dangerouslySetInnerHTML={{ __html: lookBack }} />
        <Shell>{children}</Shell>
        <LanguageRuntime />
      </body>
    </html>
  );
}
