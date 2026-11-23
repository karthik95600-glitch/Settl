import { useCallback, useEffect, useMemo, useState } from "react";
import { TopBar } from "../components/Layout";
import { Icon } from "../components/Icon";
import { Toast } from "../components/Toast";
import type { ToastMsg } from "../components/Toast";
import { useStore } from "../state/store";
import { inr, shortDate } from "../lib/format";
import type { Match } from "../engine/reconcile";

type Tab = "suggested" | "bank" | "records";

const confColor = (c: number) => (c >= 90 ? "var(--matched)" : c >= 75 ? "var(--pending)" : "var(--flagged)");

function title(m: Match) {
  if (m.payout) return `${m.payout.gateway} settlement`;
  return m.record?.party ?? "Bank transaction";
}
function otherSide(m: Match) {
  if (m.payout) return `payout ${m.payout.payoutId}`;
  return m.record?.docNo ?? "";
}

/** Settl's scripted "Settl AI" explanation, built from the engine's reasons. Demo, no live AI. */
function explain(m: Match): string {
  if (m.kind === "gateway" && m.payout) {
    return `${m.payout.gateway} sent payout ${m.payout.payoutId} worth ${inr(m.payout.gross, 2)} for ${m.payout.orders} orders. After its fee (${inr(m.payout.fee, 2)}) and GST on the fee (${inr(m.payout.tax, 2)}), exactly ${inr(m.bank.amount, 2)} reached your bank. Accepting books the ${inr(m.difference, 2)} as gateway charges.`;
  }
  if (m.kind === "partial" && m.record) {
    return `The amounts differ by ${inr(Math.abs(m.difference), 2)}, but the name matches and the dates are close. ${m.differenceNote ?? ""}. If you accept, Settl records the difference so your books still balance.`;
  }
  const ok = m.reasons.filter((r) => r.ok === true).map((r) => r.text.toLowerCase());
  return `Settl suggested this because of: ${ok.join(", ")}. There's no reference number in your records to confirm it, so it needs your eye.`;
}

export function Reconcile() {
  const { data, result, accept, reject, undoSuggestion } = useStore();
  // Several bank accounts: the subtitle names them all, each match card names its own account.
  const banks = data.sources.filter((s) => s.kind === "bank");
  const bankName = banks.length > 1 ? `${banks.length} bank accounts` : banks[0]?.name ?? "Your bank";
  const bankOf = (sourceId: string) => data.sources.find((s) => s.id === sourceId)?.name ?? "Your bank";
  const [tab, setTab] = useState<Tab>("suggested");
  const [selId, setSelId] = useState<string | null>(null);
  const [showWhy, setShowWhy] = useState(false);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const closeToast = useCallback(() => setToast(null), []);

  const list = result.suggestions;
  const high = useMemo(() => list.filter((m) => m.confidence >= 90), [list]);
  const idx = Math.max(0, list.findIndex((m) => m.id === selId));
  const sel = list[idx];

  useEffect(() => { setShowWhy(false); }, [sel?.id]);

  const go = useCallback((d: number) => { const n = list[Math.min(list.length - 1, Math.max(0, idx + d))]; if (n) setSelId(n.id); }, [list, idx]);
  const doAccept = useCallback((m: Match) => {
    const next = list[idx + 1] ?? list[idx - 1];
    accept([m.id]); setSelId(next?.id ?? null);
    setToast({ text: m.kind === "gateway" ? `Matched and booked ${inr(m.difference)} in fees` : "Matched", undo: () => { undoSuggestion(m.id); setSelId(m.id); } });
  }, [accept, undoSuggestion, list, idx]);
  const doReject = useCallback((m: Match) => {
    const next = list[idx + 1] ?? list[idx - 1];
    reject(m.id); setSelId(next?.id ?? null);
    setToast({ text: "Marked as not a match", undo: () => { undoSuggestion(m.id); setSelId(m.id); } });
  }, [reject, undoSuggestion, list, idx]);

  // Keyboard shortcuts: A accept, N not a match, J/K next/previous.
  useEffect(() => {
    if (tab !== "suggested" || !sel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "a") doAccept(sel);
      else if (k === "n") doReject(sel);
      else if (k === "j") go(1);
      else if (k === "k") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, sel, doAccept, doReject, go]);

  const tabs: { id: Tab; label: string; n: number }[] = [
    { id: "suggested", label: "Suggested", n: list.length },
    { id: "bank", label: "Only in bank", n: result.onlyInBank.length },
    { id: "records", label: "Only in records", n: result.onlyInRecords.length },
  ];

  return (
    <>
      <TopBar title="Reconcile" subtitle={`${data.period.label} · ${bankName} vs your records`}>
        {high.length > 0 && <span className="mut small">{high.length} suggestions are 90% or more</span>}
        {high.length > 0 && (
          <button className="btn ink" type="button" onClick={() => { accept(high.map((m) => m.id)); setSelId(null); setToast({ text: `Accepted ${high.length} matches` }); }}>
            <Icon name="check" size={16} />Accept {high.length}
          </button>
        )}
      </TopBar>
      <main className="c">
        <div className="tabs" role="tablist">
          {tabs.map((t) => (
            <button key={t.id} className="tab" role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label} <i>{t.n}</i></button>
          ))}
        </div>

        {tab === "suggested" && (list.length === 0 ? (
          <div className="card empty"><span className="spark" style={{ background: "var(--matched-tint)", color: "var(--matched)" }}><Icon name="check" size={22} /></span><h2 className="h3">All suggestions reviewed</h2><span className="mut">Nice work. Anything left is in Exceptions or the other two tabs.</span></div>
        ) : (
          <div className="row" style={{ alignItems: "flex-start" }}>
            <div className="queue" aria-label="Suggested matches">
              {list.map((m) => (
                <button key={m.id} type="button" className="qi" aria-current={m.id === sel?.id} onClick={() => setSelId(m.id)}>
                  <div className="between" style={{ width: "100%" }}><b>{title(m)}</b><span className="conf" style={{ color: confColor(m.confidence) }}>{m.confidence}%</span></div>
                  <span className="mut small num">{inr(m.bank.amount)} ↔ {otherSide(m)}</span>
                </button>
              ))}
            </div>

            {sel && (
              <div className="card g" style={{ gap: 18, padding: 24 }}>
                <div className="between">
                  <h2 className="h3">Suggested match</h2>
                  <div className="flexr mut small">
                    <span>{idx + 1} of {list.length}</span>
                    <button className="ctl" style={{ height: 32, padding: "0 8px" }} type="button" aria-label="Previous" onClick={() => go(-1)}><Icon name="left" size={16} /></button>
                    <button className="ctl" style={{ height: 32, padding: "0 8px" }} type="button" aria-label="Next" onClick={() => go(1)}><Icon name="right" size={16} /></button>
                  </div>
                </div>
                <div className="row" style={{ alignItems: "stretch" }}>
                  <div className="rec"><span className="label">Bank · {bankOf(sel.bank.sourceId)}</span><span className="big num" style={{ fontSize: 28 }}>{inr(sel.bank.amount, 2)}</span><span className="mut small">{shortDate(sel.bank.date)} {sel.bank.date.slice(0, 4)}</span><span className="code">{sel.bank.desc}</span></div>
                  <div className="stack" style={{ width: 96, flex: "none", alignItems: "center", justifyContent: "center", gap: 4 }}>
                    <span className="ring" style={{ color: confColor(sel.confidence) }}>{sel.confidence}%</span><span className="mut small">confidence</span>
                  </div>
                  <div className="rec">
                    <span className="label">Your records · {sel.payout ? sel.payout.gateway : sel.record?.kind === "bill" ? "Bill" : sel.record?.kind === "invoice" ? "Invoice" : "Entry"}</span>
                    <span className="big num" style={{ fontSize: 28 }}>{inr(sel.payout ? sel.payout.gross : sel.record!.amount, 2)}</span>
                    <span className="mut small">{shortDate(sel.payout ? sel.payout.date : sel.record!.date)} {(sel.payout ? sel.payout.date : sel.record!.date).slice(0, 4)}</span>
                    <span className="code">{sel.payout ? `Payout ${sel.payout.payoutId} · ${sel.payout.orders} orders` : `${sel.record!.party} · ${sel.record!.docNo}`}</span>
                  </div>
                </div>
                <div className="flexr">
                  {sel.reasons.map((r) => (
                    <span key={r.text} className="chip">
                      <span style={{ display: "inline-flex", color: r.ok === true ? "var(--matched)" : r.ok === "partial" ? "var(--pending)" : "var(--flagged)" }}><Icon name={r.ok === true ? "check" : r.ok === "partial" ? "half" : "x"} size={14} /></span>{r.text}
                    </span>
                  ))}
                </div>

                {sel.kind === "gateway" && sel.payout && (
                  <div className="breakdown">
                    <div className="between"><span className="mut">Payout total</span><span>{inr(sel.payout.gross, 2)}</span></div>
                    <div className="between"><span className="mut">{sel.payout.gateway} fee</span><span>{inr(-sel.payout.fee, 2)}</span></div>
                    <div className="between"><span className="mut">GST on fee (18%)</span><span>{inr(-sel.payout.tax, 2)}</span></div>
                    <div className="between"><span>Reached your bank</span><span style={{ color: "var(--matched)" }}>{inr(sel.bank.amount, 2)} ✓</span></div>
                  </div>
                )}
                {sel.kind === "partial" && sel.record && (
                  <div className="breakdown">
                    <div className="between"><span className="mut">In your records</span><span>{inr(sel.record.amount, 2)}</span></div>
                    <div className="between"><span className="mut">Difference · {sel.differenceNote}</span><span>{inr(sel.difference, 2)}</span></div>
                    <div className="between"><span>In your bank</span><span>{inr(sel.bank.amount, 2)}</span></div>
                  </div>
                )}

                {showWhy && (
                  <div className="ai-note">
                    <span className="spark"><Icon name="spark" size={16} /></span>
                    <div className="stack" style={{ gap: 4 }}><span className="ai-tag">Settl AI · demo</span><span className="small">{explain(sel)}</span></div>
                  </div>
                )}

                <div className="between" style={{ marginTop: "auto", flexWrap: "wrap" }}>
                  <button className="btn ai" type="button" onClick={() => setShowWhy((v) => !v)} aria-expanded={showWhy}><Icon name="spark" size={16} />{showWhy ? "Hide explanation" : "Explain this match"}</button>
                  <div className="flexr">
                    <button className="btn sec" type="button" onClick={() => doReject(sel)}>Not a match</button>
                    <button className="btn pri-deep" type="button" onClick={() => doAccept(sel)}>{sel.kind === "gateway" ? "Accept and book fees" : "Accept match"}</button>
                  </div>
                </div>
                <div className="kbd"><span><b>A</b>Accept</span><span><b>N</b>Not a match</span><span><b>J</b><b>K</b>Next / previous</span></div>
              </div>
            )}
          </div>
        ))}

        {tab === "bank" && (
          <div className="card" style={{ padding: "4px 8px" }}>
            <table className="t">
              <thead><tr><th>Date</th><th>Bank description</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {result.onlyInBank.map((b) => (<tr key={b.id}><td className="mut">{shortDate(b.date)}</td><td>{b.desc}</td><td className="r">{inr(b.amount, 2)}</td></tr>))}
              </tbody>
            </table>
            <span className="mut small" style={{ padding: "8px 14px 12px" }}>These reached your bank but aren't in your records. Add them to your ledger, or mark them in Exceptions.</span>
          </div>
        )}

        {tab === "records" && (
          <div className="card" style={{ padding: "4px 8px" }}>
            <table className="t">
              <thead><tr><th>Date</th><th>Party</th><th>Document</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {result.onlyInRecords.map((r) => (<tr key={r.id}><td className="mut">{shortDate(r.date)}</td><td>{r.party}</td><td className="mut">{r.docNo}</td><td className="r">{inr(r.amount, 2)}</td></tr>))}
              </tbody>
            </table>
            <span className="mut small" style={{ padding: "8px 14px 12px" }}>In your records but not in the bank yet: usually invoices that haven't been paid.</span>
          </div>
        )}
      </main>
      <Toast msg={toast} onClose={closeToast} />
    </>
  );
}
