import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { TopBar } from "../components/Layout";
import { Icon } from "../components/Icon";
import { useStore } from "../state/store";
import { useAsk } from "../components/Ask";
import { AccountStack } from "../components/AccountStack";
import { inr, shortDate } from "../lib/format";
import { useCountUp } from "../lib/useCountUp";
import type { BankTxn } from "../data/types";
import type { ExceptionType } from "../engine/reconcile";

export const EXCEPTION_PILL: Record<ExceptionType, { cls: string; icon: string; label: string }> = {
  duplicate: { cls: "p-flagged", icon: "alert", label: "Duplicate" },
  returned: { cls: "p-flagged", icon: "refund", label: "Returned" },
  short: { cls: "p-flagged", icon: "alert", label: "Short" },
  late: { cls: "p-pending", icon: "clock", label: "Late" },
};

const BUCKETS = [
  { label: "1–7 Oct", to: "2026-10-07" },
  { label: "8–14 Oct", to: "2026-10-14" },
  { label: "15–21 Oct", to: "2026-10-21" },
  { label: "22–28 Oct", to: "2026-10-28" },
  { label: "29 Oct–2 Nov", to: "2026-11-02" },
];

function weekly(bank: BankTxn[]) {
  const inn = BUCKETS.map(() => 0), out = BUCKETS.map(() => 0);
  for (const b of bank) {
    const i = BUCKETS.findIndex((k) => b.date <= k.to);
    if (i < 0) continue;
    if (b.amount >= 0) inn[i] += b.amount; else out[i] += -b.amount;
  }
  return { inn, out };
}

// Segmented bar + legend, in the style of an "Order status" card.
type Seg = { label: string; value: number; color: string; shown?: string };
function SegBreakdown({ segs, total, empty }: { segs: Seg[]; total: number; empty: string }) {
  const live = segs.filter((g) => g.value > 0);
  return (
    <div className="segs">
      <div className="segbar" role="img" aria-label={live.map((g) => `${g.label} ${g.shown ?? g.value}`).join(", ") || empty}>
        {live.length ? live.map((g) => <i key={g.label} style={{ flexGrow: g.value, background: g.color }} />) : <i className="none" />}
      </div>
      {total > 0 ? (
        <div className="seg-legend">
          {segs.map((g) => (
            <div key={g.label} className={g.value ? "" : "zero"}>
              <span className="dot" style={{ background: g.color }} />
              <span className="lbl">{g.label}</span>
              <b className="num">{g.shown ?? g.value}</b>
              <span className="pct num">{Math.round((g.value / total) * 100)}%</span>
            </div>
          ))}
        </div>
      ) : (
        <span className="mut small">{empty}</span>
      )}
    </div>
  );
}

const lakh = (v: number) => `₹${+(v / 100000).toFixed(1)}L`;

// Side-by-side bars per week (money in next to money out), in the rounded gradient style of a
// "Customers" card. Not stacked: in and out aren't parts of one total. The highlighted week gets
// a soft column behind it and a tooltip (hover or focus a week to move it).
const BAR_R = 8; // bar corner radius: softly rounded, not full pills

function MoneyChart({ inn, out }: { inn: number[]; out: number[] }) {
  const top = Math.max(...inn, ...out, 1);
  const step = top > 600000 ? 200000 : 100000;
  const max = Math.ceil(top / step) * step;
  const ticks = Array.from({ length: max / step + 1 }, (_, i) => i * step);
  // t leaves headroom above the tallest bar so the tooltip always fits straight above its week.
  const cw = 760, ch = 340, l = 56, r = 8, b = 34, t = 86;
  const plotH = ch - b - t, plotW = cw - l - r, n = BUCKETS.length;
  const gw = plotW / n, bw = Math.min(40, gw * 0.3), gap = 6;
  const cx = (i: number) => l + gw * i + gw / 2;
  const y = (v: number) => t + plotH - (v / max) * plotH;
  const floor = t + plotH;
  const busiest = inn.indexOf(Math.max(...inn));
  const [hi, setHi] = useState(busiest);
  const topY = Math.min(y(inn[hi]), y(out[hi]));

  return (
    <div className="lc" onMouseLeave={() => setHi(busiest)}>
      <svg viewBox={`0 0 ${cw} ${ch}`} width="100%" role="img" aria-label="Weekly money in and money out">
        <defs>
          <linearGradient id="mc-in" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--bar-in-top)" }} />
            <stop offset="1" style={{ stopColor: "var(--bar-in-bottom)" }} />
          </linearGradient>
          <linearGradient id="mc-out" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--out-line)", stopOpacity: 0.95 }} />
            <stop offset="1" style={{ stopColor: "var(--out-line)", stopOpacity: 0.45 }} />
          </linearGradient>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={l} x2={cw - r} y1={y(v)} y2={y(v)} style={{ stroke: "var(--line)" }} />
            <text x={l - 12} y={y(v) + 5} style={{ fill: "var(--muted)", fontWeight: 600 }} fontSize={14} fontFamily="Manrope, sans-serif" textAnchor="end">{v ? lakh(v) : "₹0"}</text>
          </g>
        ))}
        <rect x={cx(hi) - gw / 2 + 6} y={t - 10} width={gw - 12} height={plotH + 10} rx={16} style={{ fill: "var(--inset)", transition: "x 0.2s ease" }} />
        {BUCKETS.map((k, i) => (
          <g key={k.label}>
            {/* Fully rounded (pill) bars; capped so very short bars stay a soft rounded stub. */}
            <rect className="mc-bar" style={{ animationDelay: `${0.8 + i * 0.08}s` }} x={cx(i) - bw - gap / 2} y={y(inn[i])} width={bw} height={floor - y(inn[i])} rx={Math.min(BAR_R, bw / 2, (floor - y(inn[i])) / 2)} fill="url(#mc-in)" />
            <rect className="mc-bar" style={{ animationDelay: `${0.86 + i * 0.08}s` }} x={cx(i) + gap / 2} y={y(out[i])} width={bw} height={Math.max(0, floor - y(out[i]))} rx={Math.min(BAR_R, bw / 2, Math.max(0, floor - y(out[i])) / 2)} fill="url(#mc-out)" />
            <text x={cx(i)} y={ch - 10} style={{ fill: i === hi ? "var(--fg)" : "var(--muted)", fontWeight: i === hi ? 700 : 600 }} fontSize={14} fontFamily="Manrope, sans-serif" textAnchor="middle">{k.label}</text>
            <rect x={cx(i) - gw / 2} y={t} width={gw} height={plotH} fill="transparent"
              tabIndex={0} aria-label={`${k.label}: in ${inr(inn[i])}, out ${inr(out[i])}`}
              onMouseEnter={() => setHi(i)} onFocus={() => setHi(i)} style={{ outline: "none" }} />
          </g>
        ))}
      </svg>
      {/* Opens straight above the taller bar of the highlighted week. */}
      <div
        className="lc-tip"
        data-edge={hi === 0 ? "start" : hi === n - 1 ? "end" : undefined}
        style={{ left: `${(cx(hi) / cw) * 100}%`, top: `${(topY / ch) * 100}%` }}
      >
        <span className="mut">{BUCKETS[hi].label}</span>
        <b className="num">{inr(inn[hi])}</b>
        <span className="lc-tip-out num">Out {inr(out[hi])}</span>
      </div>
    </div>
  );
}

export function Overview() {
  const { data, result, updateProfile } = useStore();
  const nav = useNavigate();
  const { openAsk } = useAsk();
  const s = result.stats;
  const [nameDraft, setNameDraft] = useState("");
  const flow = useMemo(() => {
    const w = weekly(data.bank);
    const sum = (a: number[]) => a.reduce((t, v) => t + v, 0);
    return { ...w, inTotal: sum(w.inn), outTotal: sum(w.out) };
  }, [data.bank]);
  const net = flow.inTotal - flow.outTotal;
  const unmatchedPct =s.totalBank ? Math.round((s.unmatchedCount / s.totalBank) * 100) : 0;

  // Entrance: numbers count up after the text has arrived; the ring sweeps with its percentage.
  const pctAnim = useCountUp(s.reconciledPct, 1000, 350);
  const matchedAnim = Math.round(useCountUp(s.matchedBank, 900, 350));
  const reviewAnim = Math.round(useCountUp(result.suggestions.length, 900, 400));
  const fixedAnim = Math.round(useCountUp(result.resolved.length, 900, 400));
  const unmatchedAnim = Math.round(useCountUp(s.unmatchedAmount, 900, 400));
  const pendingAnim = Math.round(useCountUp(result.pendingPayouts.length, 700, 450));
  const attentionAnim = Math.round(useCountUp(s.attention, 700, 500));
  const netAnim = Math.round(useCountUp(net, 1000, 700));

  // Personal greeting: the user's first name (from onboarding or Settings) and the time of day.
  // "there" is the placeholder saved when the name was skipped, so treat it as no name.
  const owner = data.business.owner.trim();
  const named = owner !== "" && owner.toLowerCase() !== "there";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  // "Settl AI noticed": explain the gap between bank and records from the biggest open items.
  const late = result.exceptions.find((x) => x.type === "late");
  const dup = result.exceptions.find((x) => x.type === "duplicate");
  const parts: { text: string; amount: number }[] = [];
  if (late?.payout) parts.push({ text: `a late ${late.payout.gateway} payout`, amount: late.amount });
  if (s.unbookedFees > 0) parts.push({ text: "unbooked gateway fees", amount: s.unbookedFees });
  if (dup) parts.push({ text: "a duplicate entry", amount: dup.amount });
  const gap = parts.reduce((t, p) => t + p.amount, 0);

  const latestDue = result.pendingPayouts.map((p) => p.expectedBy).sort().pop();

  // Pending payouts split by gateway (by amount), and open problems split by type (by count).
  const payoutSegs: Seg[] = (["Razorpay", "Cashfree"] as const).map((gw, i) => {
    const sum = result.pendingPayouts.filter((p) => p.gateway === gw).reduce((t, p) => t + p.net, 0);
    return { label: gw, value: sum, shown: inr(sum), color: i === 0 ? "var(--seg-1)" : "var(--seg-2)" };
  });
  const payoutTotal = payoutSegs.reduce((t, g) => t + g.value, 0);
  const attentionSegs: Seg[] = [
    { label: "Returned", value: s.byType.returned ?? 0, color: "var(--t-returned)" },
    { label: "Duplicate", value: s.byType.duplicate ?? 0, color: "var(--t-duplicate)" },
    { label: "Short paid", value: s.byType.short ?? 0, color: "var(--t-short)" },
    { label: "Late payout", value: s.byType.late ?? 0, color: "var(--t-late)" },
  ];

  return (
    <>
      <TopBar title="Overview"><span className="ctl">{data.period.label}</span></TopBar>
      <main className="c ov-enter">
        <section className="ov-head" aria-label="Summary">
          <div style={{ minWidth: 0 }}>
            <div className="who">
              <span className="who-av" aria-hidden="true">{named ? owner.charAt(0).toUpperCase() : <Icon name="spark" size={16} />}</span>
              <span className="eyebrow">{data.period.label} · All accounts</span>
            </div>
            {named ? (
              <h2>{greeting}, {owner}.</h2>
            ) : (
              <>
                <h2>{greeting}.</h2>
                <form className="name-ask" onSubmit={(e) => { e.preventDefault(); if (nameDraft.trim()) updateProfile(nameDraft.trim(), data.business.name); }}>
                  <label htmlFor="hero-name" className="sr-only">Your first name</label>
                  <input id="hero-name" value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} placeholder="What should we call you?" autoComplete="given-name" />
                  <button className="btn pri sm" type="submit" disabled={!nameDraft.trim()}>Save</button>
                </form>
              </>
            )}
            <p>
              <b>{s.reconciledPct}% reconciled</b> so far.{" "}
              {s.attention ? <><b>{s.attention} {s.attention === 1 ? "item needs" : "items need"} you</b> before you can close the month.</> : "Nothing is blocking your month-end close."}
            </p>
          </div>
          <div className="acts">
            <button className="btn sec" type="button" onClick={() => nav("/reports")}><Icon name="download" size={16} />Export report</button>
            <button className="btn ai-solid" type="button" onClick={() => openAsk()}><Icon name="spark" size={16} />Settl AI</button>
          </div>
        </section>

        <div className="kpis">
          <div className="gcard feature">
            <div className="kpi-h"><span className="itile"><Icon name="check" size={20} /></span><span className="label">Reconciled</span></div>
            <div className="rec-body">
              {/* Thick ring with an inset centre disc, in the style of a "Fulfillment speed" card. */}
              <div className="rec-ring" role="img" aria-label={`${s.reconciledPct}% reconciled`}>
                <svg width={112} height={112} viewBox="0 0 112 112" aria-hidden="true">
                  <defs>
                    <linearGradient id="rec-arc" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" style={{ stopColor: "var(--arc-1)" }} />
                      <stop offset="1" style={{ stopColor: "var(--arc-2)" }} />
                    </linearGradient>
                  </defs>
                  <circle cx={56} cy={56} r={48} fill="none" stroke="#ffffff1f" strokeWidth={13} />
                  {pctAnim > 0.5 && (
                    <circle cx={56} cy={56} r={48} fill="none" stroke="url(#rec-arc)" strokeWidth={13} strokeLinecap="round" strokeDasharray={`${(pctAnim / 100) * 301.6} 301.6`} transform="rotate(-90 56 56)" />
                  )}
                  <circle className="rec-disc" cx={56} cy={56} r={35} />
                </svg>
                <div className="rec-mid"><span className="rec-pct num">{Math.round(pctAnim)}%</span><span className="rec-sub">reconciled</span></div>
              </div>
              <div className="rec-stats">
                <div><b className="num">{matchedAnim} of {s.totalBank}</b><span>Lines matched</span></div>
                <div><b className="num">{reviewAnim}</b><span>To review</span></div>
                <div><b className="num">{fixedAnim}</b><span>Fixed by you</span></div>
              </div>
            </div>
          </div>
          <div className="gcard">
            <div className="kpi-h"><span className="itile"><Icon name="half" size={20} /></span><span className="label">Unmatched amount</span></div>
            <span className="big num">{inr(unmatchedAnim)}</span>
            {/* Progress bar in the style of an "Abandoned checkouts" card: label + "x of y · %" over a thin track. */}
            <div className="meter-row">
              <div className="between small"><span className="mut">No record yet</span><span className="num"><b>{s.unmatchedCount}</b> of {s.totalBank} · {unmatchedPct}%</span></div>
              <div className="meter" role="img" aria-label={`${s.unmatchedCount} of ${s.totalBank} bank lines have no record`}><span style={{ width: `${unmatchedPct}%` }} /></div>
            </div>
          </div>
          <div className="gcard">
            <div className="kpi-h"><span className="itile" style={{ color: "var(--pending)" }}><Icon name="clock" size={20} /></span><span className="label">Pending payouts</span></div>
            <span className="big num">{pendingAnim}<small className="unit">{result.pendingPayouts.length === 1 ? "payout" : "payouts"}</small></span>
            {result.pendingPayouts.length > 0 && <span className="mut small">{inr(s.pendingAmount)} due by {shortDate(latestDue!)}</span>}
            <SegBreakdown total={payoutTotal} empty="All payouts have reached your bank" segs={payoutSegs} />
          </div>
          <div className="gcard">
            <div className="kpi-h"><span className="itile" style={{ color: "var(--flagged)" }}><Icon name="alert" size={20} /></span><span className="label">Needs attention</span></div>
            <span className="big num">{attentionAnim}<small className="unit">{s.attention === 1 ? "item" : "items"}</small></span>
            <SegBreakdown total={s.attention} empty="Nothing open" segs={attentionSegs} />
          </div>
        </div>

        {parts.length > 0 && (
          <div className="ov-ai">
            <span className="spark"><Icon name="spark" size={20} /></span>
            <div className="stack msg" style={{ gap: 2 }}>
              <span className="small" style={{ color: "var(--ai)", fontWeight: 700 }}>Settl AI noticed</span>
              <span style={{ fontSize: 15 }}>
                Your bank and records differ by {inr(gap)}.{" "}
                {parts.map((p, i) => `${i === 0 ? "" : i === parts.length - 1 ? " and " : ", "}${i === 0 ? p.text.charAt(0).toUpperCase() + p.text.slice(1) : p.text} (${inr(p.amount)})`).join("")} explain{parts.length === 1 ? "s" : ""} all of it.
              </span>
            </div>
            <div className="flexr" style={{ flexWrap: "nowrap" }}>
              <button className="btn ghost" type="button" onClick={() => openAsk("Why don't my bank and records match?")}>Explain more</button>
              <button className="btn pri" type="button" onClick={() => nav("/exceptions")}>Review {parts.length} items</button>
            </div>
          </div>
        )}

        <div className="ov-grid">
          <div className="gcard" style={{ minHeight: 360 }}>
            <div className="between">
              <div className="kpi-h"><span className="itile"><Icon name="swap" size={20} /></span><div><h2 className="h3">Money in vs money out</h2><span className="mut small">Weekly, across all accounts</span></div></div>
              <span className="ctl" style={{ height: 34, borderRadius: 99 }}>{data.period.label}</span>
            </div>
            <div className="lc-head">
              <span className="big num">{inr(netAnim)}<small className="unit">net</small></span>
              <span className={"delta " + (net >= 0 ? "up" : "down")}>{net >= 0 ? "↑" : "↓"} {flow.inTotal ? Math.round((Math.abs(net) / flow.inTotal) * 100) : 0}% of money in {net >= 0 ? "kept" : "overspent"}</span>
            </div>
            <div style={{ flex: 1, display: "flex", alignItems: "flex-end" }}><MoneyChart inn={flow.inn} out={flow.out} /></div>
            <div className="lc-legend">
              <span><i className="solid" />Money in · {inr(flow.inTotal)}</span>
              <span><i className="dash" />Money out · {inr(flow.outTotal)}</span>
            </div>
          </div>
          <AccountStack />
          <div className="gcard ov-span">
            <div className="between"><h2 className="h3">Needs attention</h2><button className="btn ghost sm" type="button" onClick={() => nav("/exceptions")}>View all</button></div>
            <div className="att-grid">
              {result.exceptions.slice(0, 6).map((x) => {
                const p = EXCEPTION_PILL[x.type];
                return (
                  <div className="att" key={x.id}>
                    <div><b>{x.title}</b><span className="mut small">{inr(x.amount)} · {shortDate(x.date)}</span></div>
                    <span className={"pill " + p.cls}><Icon name={p.icon} size={14} />{p.label}</span>
                  </div>
                );
              })}
              {result.exceptions.length === 0 && <span className="mut">Nothing needs your attention.</span>}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
