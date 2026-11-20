import { useCallback, useEffect, useState } from "react";
import { TopBar } from "../components/Layout";
import { Icon } from "../components/Icon";
import { Toast } from "../components/Toast";
import type { ToastMsg } from "../components/Toast";
import { useStore } from "../state/store";
import { daysBetween, inr, shortDate } from "../lib/format";
import { EXCEPTION_PILL } from "./Overview";
import type { Dataset } from "../data/types";
import type { ExceptionItem, ExceptionType } from "../engine/reconcile";

type Filter = "all" | ExceptionType | "resolved";

interface Option { label: string; hint: string; recommended?: boolean }

const OPTIONS: Record<ExceptionType, Option[]> = {
  duplicate: [
    { label: "Remove the duplicate entry", hint: "Keeps one copy in your records.", recommended: true },
    { label: "Keep both entries", hint: "Use this if they really are two separate sales." },
  ],
  returned: [
    { label: "Pay the vendor again", hint: "Adds a reminder to pay once their bank details are fixed.", recommended: true },
    { label: "Cancel the payment", hint: "Marks the bill as unpaid." },
  ],
  short: [
    { label: "Raise it with the gateway", hint: "The gap is bigger than normal fees, so it's worth asking.", recommended: true },
    { label: "Book the difference as charges", hint: "Adds an expense entry for your accountant." },
  ],
  late: [
    { label: "Remind me in 3 days", hint: "Settl brings it back if it still hasn't arrived.", recommended: true },
    { label: "Mark as received outside Settl", hint: "Use this if it reached another account." },
  ],
};

/** Scripted "Settl AI" explanation for each problem, calculated from the data. Demo, no live AI. */
function explain(x: ExceptionItem, data: Dataset): string {
  switch (x.type) {
    case "duplicate":
      return `This invoice appears twice in your records with the same amount and date, but your bank received ${inr(x.amount)} only once. One of the entries is probably a copy.`;
    case "returned": {
      const back = data.bank.find((b) => b.id === x.bankIds[1]);
      const why = back?.desc.split("/").pop()?.toLowerCase();
      return `The bank sent this payment back a day later${why ? `, with the note "${why}"` : ""}. The vendor's account details are probably out of date, so the bill is still unpaid.`;
    }
    case "short":
      return x.payout
        ? `${x.payout.gateway}'s report says ${inr(x.payout.net, 2)} was sent after fees, but only ${inr(x.payout.net - x.amount, 2)} reached your bank. Normal fees are already counted, so the ${inr(x.amount, 2)} gap needs checking with ${x.payout.gateway}.`
        : "Less money reached the bank than expected.";
    case "late":
      return x.payout
        ? `${x.payout.gateway} sent this payout on ${shortDate(x.payout.date)}. Payouts usually reach your bank within a day, so it's ${daysBetween(x.payout.expectedBy, data.asOf)} days late.`
        : "This payout is late.";
  }
}

export function Exceptions() {
  const { data, result, resolve, unresolve } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [selId, setSelId] = useState<string | null>(null);
  const [choice, setChoice] = useState(0);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const closeToast = useCallback(() => setToast(null), []);

  const list = filter === "resolved" ? result.resolved : result.exceptions.filter((x) => filter === "all" || x.type === filter);
  const sel = list.find((x) => x.id === selId) ?? list[0];
  useEffect(() => { setChoice(0); }, [sel?.id]);

  const atStake = result.exceptions.reduce((s, x) => s + x.amount, 0);
  const filters: { id: Filter; label: string; n: number }[] = [
    { id: "all", label: "All", n: result.exceptions.length },
    { id: "duplicate", label: "Duplicates", n: result.stats.byType.duplicate },
    { id: "returned", label: "Returned", n: result.stats.byType.returned },
    { id: "short", label: "Short payouts", n: result.stats.byType.short },
    { id: "late", label: "Late payouts", n: result.stats.byType.late },
    { id: "resolved", label: "Resolved", n: result.resolved.length },
  ];

  const doResolve = (x: ExceptionItem, label: string) => {
    const i = list.findIndex((y) => y.id === x.id);
    const next = list[i + 1] ?? list[i - 1];
    resolve(x.id, label);
    setSelId(next?.id ?? null);
    setToast({ text: `Resolved: ${label}`, undo: () => { unresolve(x.id); setSelId(x.id); } });
  };

  return (
    <>
      <TopBar title="Exceptions" subtitle={result.exceptions.length ? `${result.exceptions.length} open · ${inr(atStake)} at stake` : "Nothing open"} />
      <main className="c">
        <div className="tabs" role="tablist">
          {filters.map((f) => (
            <button key={f.id} className="tab" role="tab" type="button" aria-selected={filter === f.id} onClick={() => { setFilter(f.id); setSelId(null); }}>{f.label} <i>{f.n}</i></button>
          ))}
        </div>

        {list.length === 0 ? (
          <div className="card empty">
            <span className="spark" style={{ background: "var(--matched-tint)", color: "var(--matched)" }}><Icon name="check" size={22} /></span>
            <h2 className="h3">{filter === "resolved" ? "Nothing resolved yet" : "No exceptions here"}</h2>
            <span className="mut">{filter === "resolved" ? "Resolved problems appear here, so you can undo them." : "Everything in this group is sorted."}</span>
          </div>
        ) : (
          <div className="row" style={{ alignItems: "flex-start" }}>
            <div className="card exlist" aria-label="Exceptions">
              {list.map((x) => {
                const p = EXCEPTION_PILL[x.type];
                return (
                  <button key={x.id} type="button" className="exrow" aria-current={x.id === sel?.id} onClick={() => setSelId(x.id)}>
                    <div><b>{x.title}</b><span className="mut small">{shortDate(x.date)} · {inr(x.amount)}</span></div>
                    <span className={"pill " + p.cls}><Icon name={p.icon} size={12} />{p.label}</span>
                  </button>
                );
              })}
            </div>

            {sel && (
              <div className="card g" style={{ gap: 18, padding: 24 }}>
                <div className="stack" style={{ gap: 6 }}>
                  <span className="big" style={{ fontSize: 26 }}>{sel.title}</span>
                  <span className="mut">{sel.detail}</span>
                </div>
                <div className="ai-note">
                  <span className="spark"><Icon name="spark" size={16} /></span>
                  <div className="stack" style={{ gap: 4 }}><span className="ai-tag">Settl AI · demo</span><span className="small">{explain(sel, data)}</span></div>
                </div>

                {sel.resolution ? (
                  <div className="between" style={{ flexWrap: "wrap" }}>
                    <span className="pill p-matched"><Icon name="check" size={12} />Resolved: {sel.resolution}</span>
                    <button className="btn sec" type="button" onClick={() => unresolve(sel.id)}>Reopen</button>
                  </div>
                ) : (
                  <>
                    <div className="stack" style={{ gap: 10 }} role="radiogroup" aria-label="How should Settl resolve it?">
                      <span className="label">How should Settl resolve it?</span>
                      {OPTIONS[sel.type].map((o, i) => (
                        <button key={o.label} type="button" role="radio" className="opt" aria-checked={choice === i} onClick={() => setChoice(i)}>
                          <span className="rd" />
                          <span><b>{o.label}</b><span className="mut small">{o.recommended ? "Recommended. " : ""}{o.hint}</span></span>
                        </button>
                      ))}
                    </div>
                    <div className="between" style={{ marginTop: 4 }}>
                      <span className="mut small">Nothing changes until you click Resolve.</span>
                      <div className="flexr">
                        <button className="btn sec" type="button" onClick={() => doResolve(sel, "Ignored")}>Ignore</button>
                        <button className="btn pri" type="button" onClick={() => doResolve(sel, OPTIONS[sel.type][choice].label)}>Resolve</button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </main>
      <Toast msg={toast} onClose={closeToast} />
    </>
  );
}
