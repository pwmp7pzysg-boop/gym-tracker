import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Setline", template: "%s · Setline" },
  description: "A quick, private workout log. Your data stays in this browser.",
  appleWebApp: { title: "Setline", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#f5f3ee",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        {/* Everything is read from localStorage in the browser, so the static shell is just a loading state. */}
        <Suspense fallback={<div className="loading">Loading…</div>}>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
