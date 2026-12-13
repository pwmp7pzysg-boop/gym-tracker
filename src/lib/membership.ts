"use client";

import { useSyncExternalStore } from "react";

/**
 * Demo memberships. Entirely simulated: no payment form, provider or charge.
 * Stored under its own key so it can never affect workout data or backups.
 */

export type PlanId = "basic" | "plus" | "premium";

export interface Plan {
  id: PlanId;
  name: string;
  priceKwd: number;
  period: "month";
  summary: string;
  /** Comparable values, same rows for every plan. */
  gymAccess: boolean;
  lockerRoom: boolean;
  groupClasses: boolean;
  guestPassesPerMonth: number;
  ptSessionsPerMonth: number;
}

export const PLANS: readonly Plan[] = [
  {
    id: "basic",
    name: "Basic",
    priceKwd: 15,
    period: "month",
    summary: "The essentials",
    gymAccess: true,
    lockerRoom: true,
    groupClasses: false,
    guestPassesPerMonth: 0,
    ptSessionsPerMonth: 0,
  },
  {
    id: "plus",
    name: "Plus",
    priceKwd: 25,
    period: "month",
    summary: "Everything in Basic, plus classes",
    gymAccess: true,
    lockerRoom: true,
    groupClasses: true,
    guestPassesPerMonth: 1,
    ptSessionsPerMonth: 0,
  },
  {
    id: "premium",
    name: "Premium",
    priceKwd: 40,
    period: "month",
    summary: "Everything in Plus, plus coaching",
    gymAccess: true,
    lockerRoom: true,
    groupClasses: true,
    guestPassesPerMonth: 3,
    ptSessionsPerMonth: 2,
  },
];

export function getPlan(id: PlanId): Plan {
  return PLANS.find((p) => p.id === id)!;
}

export function formatPrice(plan: Plan) {
  return `${plan.priceKwd} KWD / ${plan.period}`;
}

export interface Membership {
  version: 1;
  planId: PlanId;
  status: "active" | "cancelled";
  activatedAt: string; // ISO
  cancelledAt: string | null; // ISO
}

export type MembershipState = { status: "loading" } | { status: "ready"; membership: Membership | null };

export const MEMBERSHIP_KEY = "setline.membership";

const SERVER: MembershipState = { status: "loading" };
let state: MembershipState | null = null;
const listeners = new Set<() => void>();

function isPlanId(v: unknown): v is PlanId {
  return v === "basic" || v === "plus" || v === "premium";
}

function isDate(v: unknown): v is string {
  return typeof v === "string" && !Number.isNaN(Date.parse(v));
}

/** Returns null for anything that isn't a well-formed membership record. */
export function parseMembership(raw: unknown): Membership | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1 || !isPlanId(r.planId) || !isDate(r.activatedAt)) return null;
  if (r.status === "active") return { version: 1, planId: r.planId, status: "active", activatedAt: r.activatedAt, cancelledAt: null };
  if (r.status === "cancelled" && isDate(r.cancelledAt))
    return { version: 1, planId: r.planId, status: "cancelled", activatedAt: r.activatedAt, cancelledAt: r.cancelledAt };
  return null;
}

function load(): MembershipState {
  try {
    const raw = window.localStorage.getItem(MEMBERSHIP_KEY);
    return { status: "ready", membership: raw ? parseMembership(JSON.parse(raw)) : null };
  } catch {
    return { status: "ready", membership: null };
  }
}

function current(): MembershipState {
  if (state === null) state = load();
  return state;
}

function commit(membership: Membership) {
  try {
    window.localStorage.setItem(MEMBERSHIP_KEY, JSON.stringify(membership));
  } catch {
    /* storage blocked: still works for this tab */
  }
  state = { status: "ready", membership };
  for (const l of listeners) l();
}

function onStorage(e: StorageEvent) {
  if (e.key === MEMBERSHIP_KEY || e.key === null) {
    state = load();
    for (const l of listeners) l();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export function useMembership(): MembershipState {
  return useSyncExternalStore(subscribe, current, () => SERVER);
}

export const membershipActions = {
  /** Activate or switch to a plan. Switching restarts the activation date. */
  activate(planId: PlanId) {
    commit({ version: 1, planId, status: "active", activatedAt: new Date().toISOString(), cancelledAt: null });
  },
  cancel() {
    const s = current();
    if (s.status !== "ready" || !s.membership || s.membership.status !== "active") return;
    commit({ ...s.membership, status: "cancelled", cancelledAt: new Date().toISOString() });
  },
};
