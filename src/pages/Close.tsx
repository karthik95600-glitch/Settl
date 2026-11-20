import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { TopBar } from "../components/Layout";
import { Icon } from "../components/Icon";
import { Toast } from "../components/Toast";
import type { ToastMsg } from "../components/Toast";
import { useStore } from "../state/store";
import { inr, shortDate } from "../lib/format";
import { statusMap, STATUS_PILL } from "../lib/status";

const OPENING_BALANCE = 612400; // sample: HDFC balance on 1 Oct

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const csvCell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function Close() {
  const { data, result, decisions, setLocked, mode } = useStore();
  const P = data.period.label;
  const opening = mode === "sample" ? OPENING_BALANCE : null;
  const nav = useNavigate();
  const [summary, setSummary] = useState<string | null>(null);
  const [unlockNote, setUnlockNote] = useState("");
  const [askUnlock, setAskUnlock] = useState(false);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const closeToast = useCallback(() => setToast(null), []);

  const moneyIn = data.bank.filter((b) => b.amount > 0).reduce((s, b) => s + b.amount, 0);
  const moneyOut = data.bank.filter((b) => b.amount < 0).reduce((s, b) => s + b.amount, 0);
  const closing = (opening ?? 0) + moneyIn + moneyOut;
  const s = result.stats;
  const toReview = result.suggestions.length;
  const open = result.exceptions.length;
  const openAmount = result.exceptions.reduce((t, x) => t + x.amount, 0);
  const ready = toReview === 0 && open === 0;
  const doneSteps = 2 + (toReview === 0 ? 1 : 0) + (open === 0 ? 1 : 0) + (decisions.locked ? 1 : 0);

  const exportCsv = () => {
    const info = statusMap(result);
    const lines = [["Date", "Bank description", "Reference", "Amount (INR)", "Status", "Matched to", "Note"].map(csvCell).join(",")];
    for (const b of data.bank) {
      const i = info.get(b.id);
      const to = i?.match ? (i.match.payout ? `${i.match.payout.gateway} ${i.match.payout.payoutId}` : `${i.match.record?.party} ${i.match.record?.docNo}`) : "";
      lines.push([b.date, b.desc, b.ref ?? "", b.amount.toFixed(2), STATUS_PILL[i?.status ?? "unmatched"].label, to, decisions.notes[b.id] ?? ""].map(csvCell).join(","));
    }
    download(`settl-${P.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`, "text/csv", lines.join("\n"));
    setToast({ text: "CSV downloaded" });
  };

  const exportTally = () => {
    const vouchers = result.matches.map((m) => {
      const type = m.bank.amount >= 0 ? "Receipt" : "Payment";
      const party = m.payout ? m.payout.gateway : m.record?.party ?? "";
      return `  <VOUCHER VCHTYPE="${type}"><DATE>${m.bank.date.replace(/-/g, "")}</DATE><PARTYLEDGERNAME>${xml(party)}</PARTYLEDGERNAME><NARRATION>${xml(m.bank.desc)}</NARRATION><AMOUNT>${m.bank.amount.toFixed(2)}</AMOUNT></VOUCHER>`;
    });
    download(`settl-${P.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-tally.xml`, "application/xml", `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Simplified Tally-style export from Settl (concept project) -->\n<ENVELOPE>\n<VOUCHERS>\n${vouchers.join("\n")}\n</VOUCHERS>\n</ENVELOPE>\n`);
    setToast({ text: `Tally file downloaded with ${vouchers.length} vouchers` });
  };

  const writeSummary = () => {
    const fees = result.matches.filter((m) => m.kind === "gateway").reduce((t, m) => t + m.difference, 0);
    setSummary(
      `${P} summary for ${data.business.name}. ` +
      (opening !== null ? `The bank account opened at ${inr(opening)} and closed at ${inr(closing)}, with ${inr(moneyIn)} in and ${inr(-moneyOut)} out. ` : `${inr(moneyIn)} came in and ${inr(-moneyOut)} went out. `) +
      `${s.matchedBank} of ${s.totalBank} bank transactions (${s.reconciledPct}%) are matched to invoices, bills and gateway payouts. ` +
      `Gateway fees booked this month: ${inr(fees)}. ` +
      (open ? `${open} item${open === 1 ? "" : "s"} still open worth ${inr(openAmount)}, mainly ${result.exceptions.slice(0, 2).map((x) => x.title.toLowerCase()).join(" and ")}. ` : "No open exceptions. ") +
      (result.pendingPayouts.length ? `${result.pendingPayouts.length} payout of ${inr(s.pendingAmount)} carried to November.` : ""),
    );
  };

  return (
    <>
      <TopBar title={`Close ${P}`} subtitle={decisions.locked ? "Locked · no changes allowed" : `${doneSteps} of 5 steps done`}>
        <button className="btn sec" type="button" onClick={() => window.print()}><Icon name="download" size={16} />PDF report</button>
      </TopBar>
      <main className="c">
        <div className="row" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
          <div className="card" style={{ flex: "3 1 480px", padding: "8px 24px" }}>
            <div className="ck"><span className="bx done"><Icon name="check" size={18} /></span><div className="g"><b>All sources imported</b><span className="mut small">{data.sources.length} sources cover {data.period.label}</span></div></div>
            <div className="ck"><span className={"bx " + (toReview ? "warn" : "done")}><Icon name={toReview ? "alert" : "check"} size={18} /></span><div className="g"><b>{toReview ? `${toReview} suggestions to review` : "Suggested matches reviewed"}</b><span className="mut small">{s.matchedBank} of {s.totalBank} bank transactions matched</span></div>{toReview > 0 && <button className="btn sec sm" type="button" onClick={() => nav("/reconcile")}>Review</button>}</div>
            <div className="ck"><span className={"bx " + (open ? "warn" : "done")}><Icon name={open ? "alert" : "check"} size={18} /></span><div className="g"><b>{open ? `${open} exceptions still open` : "Exceptions resolved"}</b><span className="mut small">{open ? `${inr(openAmount)} unresolved` : "Nothing left to decide"}</span></div>{open > 0 && <button className="btn sec sm" type="button" onClick={() => nav("/exceptions")}>Resolve</button>}</div>
            <div className="ck"><span className="bx done"><Icon name="check" size={18} /></span><div className="g"><b>Pending payouts checked</b><span className="mut small">{result.pendingPayouts.length ? `${result.pendingPayouts.length} carried to November (${inr(s.pendingAmount)})` : "All payouts received"}</span></div></div>
            <div className="ck">
              <span className={"bx " + (decisions.locked ? "done" : "todo")}><Icon name={decisions.locked ? "check" : "lock"} size={16} /></span>
              <div className="g"><b>{decisions.locked ? `${P} is locked` : `Lock ${P}`}</b><span className="mut small">{decisions.locked ? "Matches and resolutions can't change. Unlocking needs a note." : ready ? "Ready to lock." : "Available once matches and exceptions are done."}</span></div>
              {decisions.locked
                ? <button className="btn sec sm" type="button" onClick={() => setAskUnlock(true)}>Unlock</button>
                : <button className="btn pri sm" type="button" disabled={!ready} onClick={() => { setLocked(true); setToast({ text: `${P} locked` }); }}>Lock period</button>}
            </div>
            {askUnlock && (
              <div className="stack" style={{ gap: 8, paddingBottom: 18 }}>
                <label className="label" htmlFor="unlock-note">Why are you unlocking {P}?</label>
                <input id="unlock-note" className="input" value={unlockNote} onChange={(e) => setUnlockNote(e.target.value)} placeholder="Late Cashfree payout arrived" />
                <div className="flexr"><button className="btn sec sm" type="button" onClick={() => setAskUnlock(false)}>Cancel</button><button className="btn pri sm" type="button" disabled={!unlockNote.trim()} onClick={() => { setLocked(false, unlockNote.trim()); setAskUnlock(false); setUnlockNote(""); }}>Unlock</button></div>
              </div>
            )}
          </div>

          <div className="stack" style={{ flex: "2 1 340px", gap: 16 }}>
            <div className="card num">
              <h2 className="h3">{P} summary</h2>
              {opening !== null && <div className="between small"><span className="mut">Opening balance</span><span>{inr(opening)}</span></div>}
              <div className="between small"><span className="mut">Money in</span><span>{inr(moneyIn)}</span></div>
              <div className="between small"><span className="mut">Money out</span><span>{inr(moneyOut)}</span></div>
              <div className="between" style={{ borderTop: "1px solid var(--line)", paddingTop: 10 }}><span className="h3">{opening !== null ? "Closing balance" : "Net movement"}</span><span className="big" style={{ fontSize: 24 }}>{inr(closing)}</span></div>
              <div className="between small"><span className="mut">Reconciled</span><span>{s.reconciledPct}%</span></div>
            </div>
            <div className="card">
              <h2 className="h3">Audit trail</h2>
              {decisions.audit.length === 0 && <span className="mut small">Every match, fix and lock you make is recorded here.</span>}
              {decisions.audit.slice(0, 5).map((a, i) => (
                <div className="between small" key={a.at + i}><span>{a.text}</span><span className="mut" style={{ whiteSpace: "nowrap" }}>{new Date(a.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span></div>
              ))}
            </div>
            <div className="card">
              <h2 className="h3">Export</h2>
              <div className="flexr">
                <button className="btn sec sm" type="button" onClick={() => window.print()}>PDF report</button>
                <button className="btn sec sm" type="button" onClick={exportCsv}>CSV</button>
                <button className="btn sec sm" type="button" onClick={exportTally}>Tally XML</button>
              </div>
            </div>
            <div className="ai-note" style={{ flexDirection: "column" }}>
              <div className="flexr" style={{ flexWrap: "nowrap" }}><span className="spark"><Icon name="spark" size={16} /></span><span className="small g">Draft a one-page {data.period.label} summary for your CA.</span><button className="chip ai" type="button" onClick={writeSummary}>{summary ? "Rewrite" : "Write summary"}</button></div>
              {summary && (
                <div className="stack" style={{ gap: 8 }}>
                  <span className="ai-tag">Settl AI · demo</span>
                  <span className="small">{summary}</span>
                  <button className="btn ghost sm" type="button" style={{ alignSelf: "flex-start", padding: 0 }} onClick={() => { navigator.clipboard?.writeText(summary).then(() => setToast({ text: "Summary copied" }), () => setToast({ text: "Couldn't copy. Select the text instead." })); }}>Copy summary</button>
                </div>
              )}
            </div>
          </div>
        </div>
        <span className="mut small">Report period {shortDate(data.period.from)} – {shortDate(data.period.to)} 2026 · {data.business.name}</span>
      </main>
      <Toast msg={toast} onClose={closeToast} />
    </>
  );
}
