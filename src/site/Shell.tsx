"use client";
import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { Kit } from "@/kit";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { pages, product } from "./product";

export function Shell({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange>
      <a href="#main" className="skip">
        Skip to content
      </a>
      <Header />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <Footer />
      <Kit app={product.id} pages={[{ href: "/", title: "Home" }, ...pages]} />
    </ThemeProvider>
  );
}
