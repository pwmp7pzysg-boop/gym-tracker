"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { actions, useStore } from "@/lib/store";
import { IconBolt, IconCard, IconHistory, IconPeople, IconProgress, IconSettings, IconToday, IconVideo, IconX } from "./icons";

const NAV = [
  { href: "/", label: "Today", Icon: IconToday },
  { href: "/history", label: "History", Icon: IconHistory },
  { href: "/progress", label: "Progress", Icon: IconProgress },
  { href: "/videos", label: "Videos", Icon: IconVideo },
  { href: "/community", label: "Community", Icon: IconPeople },
  { href: "/membership", label: "Membership", Icon: IconCard, desktopOnly: true }, // on phones it's linked from Settings
  { href: "/settings", label: "Settings", Icon: IconSettings },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const store = useStore();
  const inWorkout = pathname.startsWith("/workout");

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <Link href="/" className="brand" aria-label="Setline home">
          <span className="brand-mark">
            <IconBolt width={18} height={18} />
          </span>
          Setline
        </Link>
        <nav className="topnav" aria-label="Main">
          {NAV.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={isActive(pathname, href) ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
      </header>

      <main id="main" tabIndex={-1}>
        {store.status === "ready" && store.notice && (
          <div className="page" style={{ paddingBottom: 0, gap: 0 }}>
            <div className="notice" role="alert">
              <div>{store.notice}</div>
              {store.persistent && (
                <button className="remove" onClick={actions.dismissNotice} aria-label="Dismiss message">
                  <IconX />
                </button>
              )}
            </div>
          </div>
        )}
        {children}
      </main>

      {!inWorkout && (
        <nav className="tabbar" aria-label="Main">
          {NAV.filter((n) => !n.desktopOnly).map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="tab" aria-current={isActive(pathname, href) ? "page" : undefined}>
              <Icon />
              {label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
