"use client";

import type { ReactNode } from "react";
import { useStore } from "@/lib/store";

/**
 * Data lives in localStorage, so the server render (and the first hydration pass) only shows a
 * loading state. Pages render their real content once the browser store is ready, which also
 * guarantees nothing is ever written before saved data has been read.
 */
export function Ready({ children }: { children: ReactNode }) {
  const { status } = useStore();
  if (status === "loading") {
    return (
      <div className="loading" aria-busy="true">
        <span>Loading your workouts…</span>
      </div>
    );
  }
  return <>{children}</>;
}
