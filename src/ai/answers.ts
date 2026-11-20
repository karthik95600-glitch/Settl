import type { Dataset } from "../data/types";
import type { Result } from "../engine/reconcile";
import { inr, shortDate } from "../lib/format";

// Settl AI, demo version. No AI model and no data leaves the browser: questions are matched
// to a handful of intents and answered with numbers calculated from the user's data.

export interface AnswerItem { text: string; amount?: number; cite?: string; search?: string }
export interface Answer {
  text: string;
  items?: AnswerItem[];
  footer?: string;
  actions?: { label: string; to: string; search?: string }[];
}

export const SUGGESTIONS = [
  "Why don't my bank and records match?",
  "Which clients haven't paid?",
  "How much did I pay in gateway fees?",
  "Summarise this month",
];

const has = (q: string, ...words: string[]) => words.some((w) => q.includes(w));
const title = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function answer(question: string, data: Dataset, result: Result): Answer {
  const q = question.toLowerCase();
  const s = result.stats;

  // 1. Why don't bank and records match?
  if (has(q, "why", "differ", "gap", "off", "match", "mismatch")) {
    const items: AnswerItem[] = [];
    result.exceptions.slice(0, 4).forEach((x) => items.push({ text: x.title, amount: x.amount, cite: x.payout?.payoutId ?? x.detail.split(" · ")[0], search: x.payout?.payoutId }));
    if (s.unbookedFees > 0) items.push({ text: "Gateway fees not booked yet", amount: s.unbookedFees, cite: `${result.suggestions.filter((m) => m.kind === "gateway").length} payouts` });
    if (result.onlyInBank.length) items.push({ text: `${result.onlyInBank.length} bank lines with no record`, amount: s.unmatchedAmount, cite: "Only in bank" });
    if (!items.length) return { text: `Everything in ${data.period.label} matches. There's nothing left to explain.` };
    return {
      text: `These explain the difference between your bank and your records for ${data.period.label}:`,
      items,
      footer: "Actions ask you to confirm before anything changes.",
      actions: [{ label: "Open Exceptions", to: "/exceptions" }, { label: "Review matches", to: "/reconcile" }],
    };
  }

  // 2. Who hasn't paid?
  if (has(q, "paid", "owe", "unpaid", "pending invoice", "outstanding", "haven't")) {
    const unpaid = result.onlyInRecords.filter((r) => r.amount > 0);
    if (!unpaid.length) return { text: "Every invoice in your records has a matching payment in the bank." };
    const total = unpaid.reduce((t, r) => t + r.amount, 0);
    return {
      text: `${unpaid.length} invoice${unpaid.length === 1 ? " hasn't" : "s haven't"} been paid yet, worth ${inr(total)} in total:`,
      items: unpaid.slice(0, 6).map((r) => ({ text: `${r.party} · since ${shortDate(r.date)}`, amount: r.amount, cite: r.docNo })),
      actions: [{ label: "See unpaid invoices", to: "/reconcile" }],
    };
  }

  // 3. Fees
  if (has(q, "fee", "charges", "commission")) {
    const fees = data.payouts.reduce((t, p) => t + p.fee + p.tax, 0);
    const byGw = ["Razorpay", "Cashfree"].map((g) => ({ g, n: data.payouts.filter((p) => p.gateway === g) })).filter((x) => x.n.length);
    if (!fees) return { text: "There are no gateway reports in your data, so Settl can't see any fees yet." };
    return {
      text: `You paid ${inr(fees, 2)} in gateway fees and GST on fees in ${data.period.label}:`,
      items: byGw.map(({ g, n }) => ({ text: `${g} · ${n.length} payouts`, amount: n.reduce((t, p) => t + p.fee + p.tax, 0), cite: g })),
      footer: s.unbookedFees > 0 ? `${inr(s.unbookedFees)} of this isn't booked yet. Accepting the gateway matches books it.` : undefined,
      actions: s.unbookedFees > 0 ? [{ label: "Book fees in Reconcile", to: "/reconcile" }] : undefined,
    };
  }

  // 4. Pending payouts
  if (has(q, "payout", "settlement", "waiting", "expected")) {
    if (!result.pendingPayouts.length) return { text: "Every payout in your gateway reports has reached the bank." };
    return {
      text: `${result.pendingPayouts.length} payout${result.pendingPayouts.length === 1 ? " hasn't" : "s haven't"} reached your bank yet:`,
      items: result.pendingPayouts.map((p) => ({ text: `${p.gateway} · sent ${shortDate(p.date)}`, amount: p.net, cite: p.payoutId })),
    };
  }

  // 5. Duplicates
  if (has(q, "duplicate", "twice", "double")) {
    const d = result.exceptions.filter((x) => x.type === "duplicate");
    if (!d.length) return { text: "Settl hasn't found any duplicate entries." };
    return { text: `Settl found ${d.length} duplicate entr${d.length === 1 ? "y" : "ies"} in your records:`, items: d.map((x) => ({ text: x.detail, amount: x.amount, cite: "Records" })), actions: [{ label: "Fix in Exceptions", to: "/exceptions" }] };
  }

  // 6. Summary
  if (has(q, "summar", "overview", "how am i", "month", "report")) {
    const moneyIn = data.bank.filter((b) => b.amount > 0).reduce((t, b) => t + b.amount, 0);
    const moneyOut = data.bank.filter((b) => b.amount < 0).reduce((t, b) => t - b.amount, 0);
    return {
      text: `${data.period.label} at a glance for ${data.business.name}:`,
      items: [
        { text: "Money in", amount: moneyIn },
        { text: "Money out", amount: -moneyOut },
        { text: `Reconciled: ${s.matchedBank} of ${s.totalBank} transactions (${s.reconciledPct}%)` },
        { text: `${result.suggestions.length} suggestions to review, ${s.attention} items needing attention` },
      ],
      actions: [{ label: "Open month-end close", to: "/reports" }],
    };
  }

  // 7. Money from a named party ("how much from Kavya Boutique")
  const words = q.replace(/[^a-z ]/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !["much", "from", "received", "receive", "money", "what", "have", "with", "paid"].includes(w));
  for (const w of words) {
    const hits = data.bank.filter((b) => b.desc.toLowerCase().includes(w));
    if (hits.length) {
      const inSum = hits.filter((b) => b.amount > 0).reduce((t, b) => t + b.amount, 0);
      const outSum = hits.filter((b) => b.amount < 0).reduce((t, b) => t - b.amount, 0);
      return {
        text: `${hits.length} transaction${hits.length === 1 ? "" : "s"} mention "${title(w)}" in ${data.period.label}:`,
        items: [inSum ? { text: "Received", amount: inSum } : null, outSum ? { text: "Paid", amount: -outSum } : null].filter(Boolean) as AnswerItem[],
        actions: [{ label: "Show them in Transactions", to: "/transactions", search: w }],
      };
    }
  }

  return {
    text: "In this demo, Settl AI answers questions about your matches, unpaid invoices, fees, payouts and duplicates. Try one of the suggestions below, or ask how much you received from a customer.",
  };
}
