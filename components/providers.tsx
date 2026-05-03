"use client";

import dynamic from "next/dynamic";
import { Toaster } from "sonner";
import * as React from "react";
import { LazyMotion, domMax } from "framer-motion";

const ThemeProvider = dynamic(
  () => import("@/components/theme-provider").then((mod) => mod.ThemeProvider),
  { ssr: false }
);

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <LazyMotion features={domMax}>
        {children}
        <Toaster richColors position="top-right" />
      </LazyMotion>
    </ThemeProvider>
  );
}
