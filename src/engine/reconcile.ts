import type { BankTxn, Dataset, Decisions, Payout, RecordEntry } from "../data/types";
import { daysBetween } from "../lib/format";

// Settl's matching engine. Fixed rules, not AI, so every result can be traced and repeated.
// Rounds run from most certain to least:
//   0. Exceptions first: duplicate records, returned payments
//   1. Exact: same reference and same amount           -> matched automatically
//   2. Gateway: payout ID in the bank narration         -> suggested, fees explained
//   3. Close: same amount, nearby date, similar name    -> suggested with a score
//   4. Partial: amount within 2% (charges, TDS)         -> suggested, difference explained
// The user's accepted/rejected suggestions and resolved exceptions are layered on top.

export type MatchKind = "exact" | "gateway" | "close" | "partial";

export interface Reason { ok: boolean | "partial"; text: string }

export interface Match {
  id: string;
  kind: MatchKind;
  bank: BankTxn;
  record?: RecordEntry;
  payout?: Payout;
  confidence: number; // 0–100
  reasons: Reason[];
  difference: number; // record/payout amount minus bank amount (0 when equal)
  differenceNote?: string;
  status: "matched" | "suggested";
}

export type ExceptionType = "duplicate" | "returned" | "short" | "late";

export interface ExceptionItem {
  id: string;
  type: ExceptionType;
  title: string;
  detail: string;
  date: string;
  amount: number; // money at stake (positive)
  bankIds: string[];
  recordIds: string[];
  payout?: Payout;
  resolution?: string;
}

export interface Result {
  matches: Match[]; // matched (auto + accepted)
  suggestions: Match[]; // waiting for the user
  exceptions: ExceptionItem[]; // open
  resolved: ExceptionItem[];
  onlyInBank: BankTxn[];
  onlyInRecords: RecordEntry[];
  pendingPayouts: Payout[]; // sent by a gateway, not in the bank yet
  stats: {
    totalBank: number;
    matchedBank: number;
    reconciledPct: number;
    unmatchedAmount: number;
    unmatchedCount: number;
    pendingAmount: number;
    unbookedFees: number;
    attention: number;
    byType: Record<ExceptionType, number>;
  };
}

const STOP = new Set(["the", "and", "pvt", "ltd", "private", "limited", "stores", "traders"]);
function nameTokens(name: string): string[] {
  return name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w));
}
function nameMatches(party: string, desc: string): boolean {
  const d = desc.toLowerCase();
  return nameTokens(party).some((w) => d.includes(w));
}
const sameSign = (a: number, b: number) => (a >= 0) === (b >= 0);

export function reconcile(data: Dataset, decisions: Decisions): Result {
  const accepted = new Set(decisions.accepted);
  const rejected = new Set(decisions.rejected);
  const usedBank = new Set<string>();
  const usedRec = new Set<string>();
  const exceptions: ExceptionItem[] = [];
  const all: Match[] = [];

  // ---- Round 0a: duplicate records (same party, document, amount and date) ----
  const seen = new Map<string, RecordEntry>();
  for (const r of data.records) {
    const key = [r.party, r.docNo, r.amount, r.date].join("|");
    const first = seen.get(key);
    if (!first) { seen.set(key, r); continue; }
    usedRec.add(r.id);
    exceptions.push({
      id: `x:dup:${r.id}`, type: "duplicate", title: "Duplicate entry in your records",
      detail: `${r.party} · ${r.docNo} is entered twice`, date: r.date, amount: Math.abs(r.amount),
      bankIds: [], recordIds: [first.id, r.id],
    });
  }

  // ---- Round 0b: returned payments (money out, then the same amount back marked RETURN) ----
  const returns = data.bank.filter((b) => b.amount > 0 && /RETURN|REVERSAL/i.test(b.desc));
  for (const back of returns) {
    const out = data.bank.find((b) => !usedBank.has(b.id) && b.amount === -back.amount && daysBetween(b.date, back.date) >= 0 && daysBetween(b.date, back.date) <= 5 && (b.ref && back.desc.includes(b.ref)));
    if (!out) continue;
    usedBank.add(out.id); usedBank.add(back.id);
    const who = out.desc.split("/").pop() ?? "";
    exceptions.push({
      id: `x:ret:${out.id}`, type: "returned", title: "Payment returned",
      detail: `${titleCase(who)} · paid ${fmtShort(out.date)}, returned ${fmtShort(back.date)}`, date: back.date, amount: back.amount,
      bankIds: [out.id, back.id], recordIds: data.records.filter((r) => r.amount === out.amount && nameMatches(r.party, out.desc)).map((r) => r.id),
    });
  }

  // ---- Round 1: exact reference + amount ----
  for (const b of data.bank) {
    if (usedBank.has(b.id) || !b.ref) continue;
    const r = data.records.find((x) => !usedRec.has(x.id) && x.ref === b.ref && x.amount === b.amount);
    if (!r) continue;
    usedBank.add(b.id); usedRec.add(r.id);
    all.push({ id: `m:${b.id}:${r.id}`, kind: "exact", bank: b, record: r, confidence: 100, difference: 0, status: "matched",
      reasons: [{ ok: true, text: "Reference number matches" }, { ok: true, text: "Same amount" }] });
  }

  // ---- Round 2: gateway payouts (payout ID in the bank narration) ----
  const pendingPayouts: Payout[] = [];
  for (const p of data.payouts) {
    const b = data.bank.find((x) => !usedBank.has(x.id) && x.desc.includes(p.payoutId));
    if (!b) { pendingPayouts.push(p); continue; }
    usedBank.add(b.id);
    if (b.amount < p.net) {
      exceptions.push({
        id: `x:short:${p.id}`, type: "short", title: `${p.gateway} payout short`,
        detail: `Expected ${money(p.net)} for payout ${p.payoutId}, received ${money(b.amount)}`, date: b.date, amount: p.net - b.amount,
        bankIds: [b.id], recordIds: [], payout: p,
      });
      continue;
    }
    const id = `s:${b.id}:${p.id}`;
    if (rejected.has(id)) { usedBank.delete(b.id); continue; }
    const days = Math.abs(daysBetween(p.date, b.date));
    all.push({
      id, kind: "gateway", bank: b, payout: p, confidence: days <= 2 ? 96 : 90, difference: p.gross - b.amount,
      differenceNote: `${p.gateway} fee ${money(p.fee, 2)} + GST ${money(p.tax, 2)}`,
      status: accepted.has(id) ? "matched" : "suggested",
      reasons: [{ ok: true, text: "Payout ID found in bank description" }, { ok: true, text: `Dates ${days} day${days === 1 ? "" : "s"} apart` }, { ok: "partial", text: `Amount differs by ${money(p.gross - b.amount)} in fees` }],
    });
  }

  // ---- Rounds 3 and 4: close and partial matches, best score first ----
  type Cand = { b: BankTxn; r: RecordEntry; score: number; kind: MatchKind; days: number; name: boolean; diff: number };
  const cands: Cand[] = [];
  for (const b of data.bank) {
    if (usedBank.has(b.id)) continue;
    for (const r of data.records) {
      if (usedRec.has(r.id) || !sameSign(b.amount, r.amount)) continue;
      const days = Math.abs(daysBetween(r.date, b.date));
      if (days > 5) continue;
      const name = nameMatches(r.party, b.desc);
      const diff = r.amount - b.amount;
      if (diff === 0) {
        const score = Math.min(99, 40 + Math.max(0, 20 - days * 4) + (name ? 36 : 0));
        if (score >= 60) cands.push({ b, r, score, kind: "close", days, name, diff });
      } else if (name && Math.abs(diff) <= Math.max(500, Math.abs(r.amount) * 0.02)) {
        cands.push({ b, r, score: Math.max(60, 88 - days * 3), kind: "partial", days, name, diff });
      }
    }
  }
  cands.sort((a, b) => b.score - a.score);
  for (const c of cands) {
    const id = `s:${c.b.id}:${c.r.id}`;
    if (usedBank.has(c.b.id) || usedRec.has(c.r.id) || rejected.has(id)) continue;
    usedBank.add(c.b.id); usedRec.add(c.r.id);
    const reasons: Reason[] = c.kind === "close"
      ? [{ ok: true, text: "Same amount" }, { ok: c.days <= 2, text: `Dates ${c.days} day${c.days === 1 ? "" : "s"} apart` }, { ok: c.name, text: c.name ? "Name found in bank description" : "Name not found in description" }]
      : [{ ok: true, text: "Name found in bank description" }, { ok: c.days <= 2, text: `Dates ${c.days} day${c.days === 1 ? "" : "s"} apart` }, { ok: "partial", text: `Amount differs by ${money(Math.abs(c.diff))}` }];
    all.push({
      id, kind: c.kind, bank: c.b, record: c.r, confidence: c.score, reasons, difference: c.diff,
      differenceNote: c.kind === "partial" ? (Math.abs(c.diff) >= 400 ? "Likely TDS deducted" : "Likely bank charges") : undefined,
      status: accepted.has(id) ? "matched" : "suggested",
    });
  }

  // ---- Late payouts become exceptions; everything not yet due stays pending ----
  for (const p of pendingPayouts) {
    if (daysBetween(p.expectedBy, data.asOf) > 1) {
      exceptions.push({ id: `x:late:${p.id}`, type: "late", title: "Payout not received", detail: `${p.gateway} payout ${p.payoutId} was due ${fmtShort(p.expectedBy)}`, date: p.expectedBy, amount: p.net, bankIds: [], recordIds: [], payout: p });
    }
  }

  const open = exceptions.filter((x) => !decisions.resolved[x.id]).sort((a, b) => b.amount - a.amount);
  const resolved = exceptions.filter((x) => decisions.resolved[x.id]).map((x) => ({ ...x, resolution: decisions.resolved[x.id] }));
  const matches = all.filter((m) => m.status === "matched");
  const suggestions = all.filter((m) => m.status === "suggested").sort((a, b) => b.confidence - a.confidence);
  const inMatch = new Set(all.map((m) => m.bank.id));
  const inException = new Set(exceptions.flatMap((x) => x.bankIds));
  const onlyInBank = data.bank.filter((b) => !inMatch.has(b.id) && !inException.has(b.id));
  const recInMatch = new Set(all.flatMap((m) => (m.record ? [m.record.id] : [])));
  const recInException = new Set(exceptions.flatMap((x) => x.recordIds));
  const onlyInRecords = data.records.filter((r) => !recInMatch.has(r.id) && !recInException.has(r.id));

  const resolvedBank = new Set(resolved.flatMap((x) => x.bankIds));
  const matchedBank = matches.length + data.bank.filter((b) => resolvedBank.has(b.id)).length;
  const byType: Record<ExceptionType, number> = { duplicate: 0, returned: 0, short: 0, late: 0 };
  open.forEach((x) => byType[x.type]++);

  return {
    matches, suggestions, exceptions: open, resolved, onlyInBank, onlyInRecords, pendingPayouts,
    stats: {
      totalBank: data.bank.length,
      matchedBank,
      reconciledPct: Math.round((matchedBank / data.bank.length) * 100),
      unmatchedAmount: onlyInBank.reduce((s, b) => s + Math.abs(b.amount), 0),
      unmatchedCount: onlyInBank.length,
      pendingAmount: pendingPayouts.reduce((s, p) => s + p.net, 0),
      unbookedFees: suggestions.filter((m) => m.kind === "gateway").reduce((s, m) => s + m.difference, 0),
      attention: open.length,
      byType,
    },
  };
}

// Small local helpers (kept here so the engine has no UI dependencies).
const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function fmtShort(iso: string) { const [, m, d] = iso.split("-").map(Number); return `${d} ${M[m - 1]}`; }
function money(n: number, dp: 0 | 2 = 0) {
  return "₹" + Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp });
}
function titleCase(s: string) { return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()); }
