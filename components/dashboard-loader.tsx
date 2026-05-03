"use client";

import nextDynamic from "next/dynamic";
import React from "react";

const DashboardShell = nextDynamic(() => import("@/components/dashboard-shell"), { 
  ssr: false,
  loading: () => (
    <div className="h-screen w-full bg-[#020617] flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="h-12 w-12 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
        <p className="text-indigo-400 font-bold uppercase tracking-widest text-[10px]">Initializing 3D Engine...</p>
      </div>
    </div>
  )
});

export function DashboardLoader({ userEmail }: { userEmail: string }) {
  return (
    <DashboardShell
      userEmail={userEmail}
      initialSessions={[]}
      initialCitations={[]}
      initialSessionId={null}
    />
  );
}
