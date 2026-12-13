"use client";

import { useState } from "react";
import { formatDate } from "@/lib/format";
import { PLANS, formatPrice, getPlan, membershipActions, useMembership, type Plan, type PlanId } from "@/lib/membership";
import { ConfirmDialog } from "@/components/Modal";
import { IconCheck } from "@/components/icons";

const LONG_DATE: Intl.DateTimeFormatOptions = { month: "long", day: "numeric", year: "numeric" };

function features(plan: Plan): { label: string; value: string | null }[] {
  const perMonth = (n: number) => (n === 0 ? null : `${n} / month`);
  return [
    { label: "Gym access", value: plan.gymAccess ? "Included" : null },
    { label: "Locker room", value: plan.lockerRoom ? "Included" : null },
    { label: "Group classes", value: plan.groupClasses ? "Included" : null },
    { label: "Guest passes", value: perMonth(plan.guestPassesPerMonth) },
    { label: "Personal training sessions", value: perMonth(plan.ptSessionsPerMonth) },
  ];
}

export default function MembershipPage() {
  const ms = useMembership();
  const [choosing, setChoosing] = useState<PlanId | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (ms.status === "loading") {
    return (
      <div className="loading" aria-busy="true">
        <span>Loading…</span>
      </div>
    );
  }

  const m = ms.membership;
  const active = m?.status === "active" ? m : null;
  const currentPlan = active ? getPlan(active.planId) : null;
  const choosingPlan = choosing ? getPlan(choosing) : null;

  return (
    <div className="page wide">
      <div className="page-head">
        <p className="eyebrow">Demo memberships</p>
        <h1>Membership</h1>
        <p className="muted">Fictional plans to try out. There&rsquo;s no payment step and nothing is ever charged.</p>
      </div>

      {message && (
        <div className="notice success" role="status">
          <div>{message}</div>
        </div>
      )}

      <section className="card membership-status" aria-labelledby="current-title">
        <p className="eyebrow" id="current-title">
          Current plan
        </p>
        {active && currentPlan ? (
          <>
            <div className="row between wrap">
              <h2 style={{ fontSize: 26 }}>{currentPlan.name}</h2>
              <span className="pill status-active">Active</span>
            </div>
            <dl className="status-list">
              <div>
                <dt>Price</dt>
                <dd className="num">{formatPrice(currentPlan)}</dd>
              </div>
              <div>
                <dt>Activated</dt>
                <dd>{formatDate(active.activatedAt, LONG_DATE)}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>Active (demo)</dd>
              </div>
            </dl>
            <button className="btn btn-danger-quiet" style={{ alignSelf: "flex-start", marginLeft: -12 }} onClick={() => setConfirmCancel(true)}>
              Cancel demo membership
            </button>
          </>
        ) : (
          <>
            <div className="row between wrap">
              <h2 style={{ fontSize: 22 }}>No active plan</h2>
              <span className="pill status-none">{m ? "Cancelled" : "None"}</span>
            </div>
            <p className="muted">
              {m && m.cancelledAt
                ? `Your ${getPlan(m.planId).name} demo was cancelled on ${formatDate(m.cancelledAt, LONG_DATE)}. Pick a plan below to try another.`
                : "Pick a plan below to try it. Workout logging works the same with or without a plan."}
            </p>
          </>
        )}
      </section>

      <section aria-labelledby="plans-title" className="section">
        <h2 id="plans-title">Plans</h2>
        <ul className="plan-grid">
          {PLANS.map((plan) => {
            const isCurrent = active?.planId === plan.id;
            const titleId = `plan-${plan.id}`;
            return (
              <li key={plan.id} className={`plan-card${isCurrent ? " current" : ""}`} aria-labelledby={titleId}>
                <div className="row between">
                  <h3 id={titleId} style={{ fontSize: 20 }}>
                    {plan.name}
                  </h3>
                  {isCurrent && <span className="pill">Current</span>}
                </div>
                <p className="plan-price num">
                  {plan.priceKwd} <span>KWD / month</span>
                </p>
                <p className="muted small">{plan.summary}</p>
                <ul className="plan-features">
                  {features(plan).map((f) => (
                    <li key={f.label} className={f.value ? "" : "off"}>
                      <span className="feat-label">
                        {f.value ? <IconCheck className="feat-icon" /> : <span className="feat-icon dash" aria-hidden="true">–</span>}
                        {f.label}
                      </span>
                      <span className="feat-value">{f.value ?? "Not included"}</span>
                    </li>
                  ))}
                </ul>
                <button
                  className={`btn btn-block ${isCurrent ? "btn-secondary" : "btn-primary"}`}
                  disabled={isCurrent}
                  aria-label={isCurrent ? `${plan.name} is your current plan` : `Try the ${plan.name} plan`}
                  onClick={() => {
                    setMessage(null);
                    setChoosing(plan.id);
                  }}
                >
                  {isCurrent ? "Current plan" : "Try this plan"}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="muted small">Demo only. Prices are fictional, no card or payment details are collected, and no real membership is created.</p>
      </section>

      <ConfirmDialog
        open={choosingPlan !== null}
        title={choosingPlan ? `Try ${choosingPlan.name}?` : "Try plan?"}
        tone="primary"
        message={
          choosingPlan && (
            <>
              <strong className="num" style={{ color: "var(--text)", fontSize: 20, display: "block", marginBottom: 6 }}>
                {choosingPlan.priceKwd} KWD, billed monthly
              </strong>
              {currentPlan ? `This replaces your ${currentPlan.name} demo plan. ` : ""}
              This is a demo: nothing is charged and no payment details are needed.
            </>
          )
        }
        confirmLabel="Activate plan"
        cancelLabel="Not now"
        onCancel={() => setChoosing(null)}
        onConfirm={() => {
          if (!choosingPlan) return;
          membershipActions.activate(choosingPlan.id);
          setChoosing(null);
          setMessage(`${choosingPlan.name} demo plan is active.`);
        }}
      />

      <ConfirmDialog
        open={confirmCancel}
        title="Cancel demo membership?"
        message={`Your ${currentPlan?.name ?? ""} demo plan will end now. Your workouts, history and progress stay exactly as they are.`}
        confirmLabel="Cancel membership"
        cancelLabel="Keep plan"
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => {
          const name = currentPlan?.name;
          membershipActions.cancel();
          setConfirmCancel(false);
          setMessage(`${name ?? "Your"} demo membership is cancelled.`);
        }}
      />
    </div>
  );
}
