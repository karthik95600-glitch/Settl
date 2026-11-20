import type { BankTxn } from "../data/types";
import type { TxnInfo } from "./status";

// Who a bank transaction was with, as a clean name for tables ("Sunrise Retail" instead of
// "UPI/602144/SUNRISE RETAIL/okaxis"). Prefers the matched record or payout, then reads the
// name out of the bank's narration. Also returns the payment method for the second line.

export type PartyKind = "party" | "gateway" | "bank" | "cash" | "staff";
export interface Party { name: string; kind: PartyKind; method: string; initials: string }

const title = (s: string) =>
  s.toLowerCase().replace(/\s+/g, " ").trim()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\b(Gst|Upi|Neft|Imps|Atm|Sms|Llp|Pvt|Ltd)\b/g, (w) => w.toUpperCase());

function method(desc: string): string {
  if (/^UPI/i.test(desc)) return "UPI";
  if (/^NEFT RETURN/i.test(desc)) return "NEFT return";
  if (/^NEFT BULK/i.test(desc)) return "NEFT bulk";
  if (/^NEFT/i.test(desc)) return "NEFT";
  if (/^IMPS/i.test(desc)) return "IMPS";
  if (/^ACH/i.test(desc)) return "Auto-debit";
  if (/^ATW/i.test(desc)) return "ATM";
  if (/^CHRG/i.test(desc)) return "Bank charge";
  return "Bank";
}

function initialsOf(name: string): string {
  const w = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w[1]?.[0] ?? w[0]?.[1] ?? "")).toUpperCase();
}

export function partyOf(b: BankTxn, info?: TxnInfo): Party {
  const m = method(b.desc);
  const mk = (name: string, kind: PartyKind): Party => ({ name, kind, method: m, initials: initialsOf(name) });
  const rec = info?.match?.record, pay = info?.match?.payout;
  if (pay) return mk(`${pay.gateway} payout`, "gateway");
  if (/RAZORPAY/i.test(b.desc)) return mk("Razorpay payout", "gateway");
  if (/CASHFREE/i.test(b.desc)) return mk("Cashfree payout", "gateway");
  if (/^CHRG/i.test(b.desc)) return mk("Bank charges", "bank");
  if (/^ATW|CASH WDL/i.test(b.desc)) return mk("Cash withdrawal", "cash");
  if (/SALARY/i.test(b.desc)) return mk(rec?.party ?? "Staff salaries", "staff");
  if (rec) return mk(rec.party, "party");
  if (/UPI\/REFUND/i.test(b.desc)) return mk("Customer refund", "party");
  const ach = b.desc.match(/^ACH\s*D-\s*([^/]+)/i);
  if (ach) return mk(title(ach[1]), "party");
  const parts = b.desc.split("/").map((p) => p.trim()).filter(Boolean);
  // UPI/ref/NAME/handle, NEFT/Nref/NAME, NEFT RETURN/Nref/NAME/reason
  const raw = parts.length >= 3 ? parts[2] : parts[1] ?? parts[0] ?? "Unknown";
  return mk(title(raw.replace(/\s+(RENT|PAYMENT)$/i, "")), "party");
}

/** Stable tint per name, so a repeat customer always gets the same colour. */
const TINTS = ["#e85002", "#c10801", "#d9c3ab", "#a16207", "#15803d", "#2563eb", "#7c3aed", "#0e7490"];
export function tintOf(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}
