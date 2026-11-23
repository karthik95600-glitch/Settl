import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { TopBar } from "../components/Layout";
import { Icon } from "../components/Icon";
import { useStore } from "../state/store";
import { inr, shortDate } from "../lib/format";
import { STATUS_PILL, statusMap } from "../lib/status";
import type { TxnStatus } from "../lib/status";
import { partyOf, tintOf } from "../lib/party";
import type { Party } from "../lib/party";

type Dir = "all" | "in" | "out";

export function Transactions() {
  const { data, result, decisions, setNote } = useStore();
  const info = useMemo(() => statusMap(result), [result]);
  // A business can have several bank accounts, so name each line's own account.
  const bankName = (sourceId?: string) => data.sources.find((s) => s.id === sourceId)?.name ?? "Your bank";
  const [dir, setDir] = useState<Dir>("all");
  const [status, setStatus] = useState<"all" | TxnStatus>("all");
  const location = useLocation();
  const [q, setQ] = useState<string>(() => (location.state as { q?: string } | null)?.q ?? "");
  useEffect(() => { const s = (location.state as { q?: string } | null)?.q; if (s) setQ(s); }, [location.state]);
  const [selId, setSelId] = useState<string | null>(null);
  const [showWhy, setShowWhy] = useState(false);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase().replace(/[₹,\s]/g, "");
    return data.bank.filter((b) => {
      if (dir === "in" && b.amount < 0) return false;
      if (dir === "out" && b.amount >= 0) return false;
      if (status !== "all" && info.get(b.id)?.status !== status) return false;
      if (!needle) return true;
      return b.desc.toLowerCase().replace(/\s/g, "").includes(needle) || partyOf(b, info.get(b.id)).name.toLowerCase().replace(/\s/g, "").includes(needle) || String(Math.abs(b.amount)).includes(needle) || (b.ref ?? "").toLowerCase().includes(needle);
    });
  }, [data.bank, dir, status, q, info]);

  const sel = data.bank.find((b) => b.id === selId);
  const sInfo = sel ? info.get(sel.id) : undefined;
  const [note, setNoteDraft] = useState("");
  useEffect(() => { setNoteDraft(sel ? decisions.notes[sel.id] ?? "" : ""); setShowWhy(false); }, [sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = { all: data.bank.length, in: data.bank.filter((b) => b.amount >= 0).length, out: data.bank.filter((b) => b.amount < 0).length };
  const m = sInfo?.match;

  return (
    <>
      <TopBar title="Transactions" subtitle={`${data.bank.length} in ${data.period.label}`} />
      <div className="row" style={{ flex: 1, gap: 0, alignItems: "stretch", minHeight: 0 }}>
        <main className="c" style={{ gap: 16, minWidth: 0, flex: 1 }}>
          {/* The count stays on the right: the filters wrap among themselves instead of pushing it down. */}
          <div className="between" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
            <div className="flexr" style={{ flex: "1 1 auto", minWidth: 0, flexWrap: "nowrap" }}>
              {/* The search box gives up width when the slip opens, so the status filter stays on this row. */}
              <label className="search-box" style={{ flex: "0 1 300px", minWidth: 140 }}><Icon name="search" size={16} /><input className="input" style={{ width: "100%" }} type="search" placeholder="Name, amount or reference" aria-label="Search transactions" value={q} onChange={(e) => setQ(e.target.value)} /></label>
              <select className="select" style={{ flex: "none" }} aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as "all" | TxnStatus)}>
                <option value="all">Status: All</option>
                {(Object.keys(STATUS_PILL) as TxnStatus[]).map((k) => <option key={k} value={k}>{STATUS_PILL[k].label}</option>)}
              </select>
            </div>
            <span className="glow-chip" style={{ flex: "none", whiteSpace: "nowrap" }}>{rows.length} shown</span>
          </div>
          <div className="tabs" role="tablist">
            {([["all", "All"], ["in", "Money in"], ["out", "Money out"]] as [Dir, string][]).map(([id, label]) => (
              <button key={id} className="tab" role="tab" type="button" aria-selected={dir === id} onClick={() => setDir(id)}>{label} <i>{counts[id]}</i></button>
            ))}
          </div>
          {/* Keeps the name column readable when the detail panel is open on a narrow screen. */}
          {/* Filters and tabs above span the full width; the slip opens beside the list only, so they never move. */}
          <div className="tx-split">
          <div className="card" style={{ padding: "0 6px", overflowX: "auto", flex: "1 1 0", minWidth: 0 }}>
            <table className="t" style={{ tableLayout: "fixed", minWidth: 580 }}>
              <colgroup><col style={{ width: 76 }} /><col /><col style={{ width: 132 }} /><col style={{ width: 132 }} /></colgroup>
              <thead><tr><th>Date</th><th>Paid to / received from</th><th>Status</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {rows.map((b) => {
                  const p = STATUS_PILL[info.get(b.id)?.status ?? "unmatched"];
                  const who = partyOf(b, info.get(b.id));
                  return (
                    <tr key={b.id} className="click" aria-selected={b.id === selId} onClick={() => setSelId(b.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") setSelId(b.id); }}>
                      <td className="mut" style={{ whiteSpace: "nowrap" }}>{shortDate(b.date)}</td>
                      <td title={b.desc}>
                        <div className="party">
                          <PartyAvatar who={who} />
                          <div className="party-txt">
                            <b>{who.name}</b>
                            <span className="mut small">{who.method}{b.ref ? ` · ${b.ref}` : ""}{decisions.notes[b.id] ? " · note" : ""}</span>
                          </div>
                        </div>
                      </td>
                      <td><span className={"pill " + p.cls}><Icon name={p.icon} size={12} />{p.label}</span></td>
                      <td className="r">{inr(b.amount, 2)}</td>
                    </tr>
                  );
                })}
                {rows.length === 0 && <tr><td colSpan={4} className="mut" style={{ textAlign: "center" }}>No transactions match. Try a different name or amount.</td></tr>}
              </tbody>
            </table>
          </div>

        {sel && sInfo && (
          <aside className="drawer" aria-label="Transaction details">
            <div className="drawer-h"><h2 className="h3">Transaction</h2><button className="ctl" style={{ height: 34, padding: "0 8px" }} type="button" aria-label="Close" onClick={() => setSelId(null)}><Icon name="x" size={16} /></button></div>
            <div className="drawer-b">
              <div className="stack" style={{ gap: 6 }}>
                {(() => { const who = partyOf(sel, sInfo); return <div className="party" style={{ marginBottom: 4 }}><PartyAvatar who={who} size={40} /><div className="party-txt"><b style={{ fontSize: 16 }}>{who.name}</b><span className="mut small">{sel.amount >= 0 ? "Received from" : "Paid to"} · {who.method}</span></div></div>; })()}
                <span className="big num" style={{ fontSize: 30 }}>{inr(sel.amount, 2)}</span>
                <span className="mut small">{shortDate(sel.date)} {sel.date.slice(0, 4)} · {bankName(sel.sourceId)}</span>
                <span className={"pill " + STATUS_PILL[sInfo.status].cls} style={{ alignSelf: "flex-start" }}><Icon name={STATUS_PILL[sInfo.status].icon} size={12} />{STATUS_PILL[sInfo.status].label}</span>
              </div>
              {m && (
                <div className="card" style={{ padding: 16, gap: 6 }}>
                  <span className="label">{sInfo.status === "matched" ? "Matched to" : "Suggested match"}</span>
                  <b>{m.payout ? `${m.payout.gateway} payout ${m.payout.payoutId}` : `${m.record!.party} · ${m.record!.docNo}`}</b>
                  <span className="mut small">{m.payout ? `${inr(m.payout.gross, 2)} gross · ${m.payout.orders} orders` : inr(m.record!.amount, 2)}{m.difference ? ` · difference ${inr(Math.abs(m.difference), 2)}` : ""}</span>
                </div>
              )}
              {!m && sInfo.status === "unmatched" && <div className="card" style={{ padding: 16 }}><span className="small">Nothing in your records matches this yet. Add it to your ledger, then upload the ledger again.</span></div>}
              <div className="stack" style={{ gap: 10 }}>
                <span className="label">Details</span>
                <div className="stack small" style={{ gap: 4 }}><span className="mut">Bank description</span><span className="code" style={{ color: "var(--fg)" }}>{sel.desc}</span></div>
                <div className="between small"><span className="mut">Reference</span><span>{sel.ref ?? "None"}</span></div>
                <div className="between small"><span className="mut">Source</span><span>{bankName(sel.sourceId)}</span></div>
              </div>
              <div className="stack" style={{ gap: 8 }}>
                <label className="label" htmlFor="txn-note">Note for your accountant</label>
                <textarea id="txn-note" className="textarea" placeholder="Paid in two parts, second part on 5 Nov" value={note} onChange={(e) => setNoteDraft(e.target.value)} />
                <button className="btn sec sm" type="button" style={{ alignSelf: "flex-start" }} disabled={note === (decisions.notes[sel.id] ?? "")} onClick={() => setNote(sel.id, note.trim())}>Save note</button>
              </div>
              <button className="btn ai" type="button" style={{ alignSelf: "flex-start" }} aria-expanded={showWhy} onClick={() => setShowWhy((v) => !v)}><Icon name="spark" size={16} />Explain this transaction</button>
              {showWhy && (
                <div className="ai-note">
                  <span className="spark"><Icon name="spark" size={16} /></span>
                  <div className="stack" style={{ gap: 4 }}>
                    <span className="ai-tag">Settl AI · demo</span>
                    <span className="small">{explainTxn(sel.desc, sel.amount, sInfo.status)}</span>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
          </div>
        </main>
      </div>
    </>
  );
}

// Initials in a tinted circle; icons for the bank itself and cash. No photos: bank data has none,
// and most counterparties are businesses.
function PartyAvatar({ who, size = 34 }: { who: Party; size?: number }) {
  const icon = who.kind === "bank" ? "db" : who.kind === "cash" ? "download" : null;
  const tint = who.kind === "bank" || who.kind === "cash" ? "#646464" : tintOf(who.name);
  return (
    <span className="party-av" aria-hidden="true" style={{ width: size, height: size, background: `${tint}33`, boxShadow: `inset 0 0 0 1px ${tint}55` }}>
      {icon ? <Icon name={icon} size={Math.round(size * 0.45)} /> : who.initials}
    </span>
  );
}

function explainTxn(desc: string, amount: number, status: TxnStatus): string {
  const parts = desc.split("/");
  const mode = /^UPI/.test(desc) ? "a UPI payment" : /^NEFT RETURN/.test(desc) ? "a returned bank transfer" : /^NEFT/.test(desc) ? "a NEFT bank transfer" : /^ACH/.test(desc) ? "an automatic debit (ACH)" : /^ATW/.test(desc) ? "a cash withdrawal at an ATM" : /^CHRG/.test(desc) ? "a bank charge" : "a bank transaction";
  const who = parts.length > 2 ? parts[2].replace(/okaxis/i, "").trim() : "";
  const direction = amount >= 0 ? "received" : "paid";
  const state = status === "matched" ? "It's matched to your records." : status === "review" ? "Settl has a suggested match waiting in Reconcile." : status === "unmatched" ? "Nothing in your records matches it yet." : "It's flagged in Exceptions.";
  return `This is ${mode}${who ? ` involving ${who.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())}` : ""}: you ${direction} ${inr(Math.abs(amount), 2)}. ${state}`;
}
