// Settl's data model. Amounts are in rupees: positive = money in, negative = money out.

export type SourceKind = "bank" | "records" | "gateway";

export interface Source {
  id: string;
  kind: SourceKind;
  name: string;
  short: string; // two-letter badge, e.g. "HD"
  how: "connected" | "uploaded";
  covers: string; // human label, e.g. "1 Oct – 2 Nov"
}

/** One line from a bank statement or bank feed. */
export interface BankTxn {
  id: string;
  sourceId: string;
  date: string; // YYYY-MM-DD
  desc: string; // the bank's narration
  ref?: string; // UTR / UPI / cheque reference
  amount: number;
}

export type RecordKind = "invoice" | "bill" | "payroll" | "refund";

/** One entry from the business's own records (ledger, invoices, bills). */
export interface RecordEntry {
  id: string;
  sourceId: string;
  kind: RecordKind;
  date: string;
  party: string;
  docNo: string;
  amount: number;
  ref?: string; // reference noted in the ledger, if any
}

/** One payout from a payment gateway settlement report. */
export interface Payout {
  id: string;
  sourceId: string;
  gateway: "Razorpay" | "Cashfree";
  payoutId: string;
  date: string; // date the gateway sent it
  expectedBy: string; // date it should reach the bank
  orders: number;
  gross: number;
  fee: number;
  tax: number;
  net: number; // gross - fee - tax
}

export interface Dataset {
  business: { owner: string; name: string };
  asOf: string; // "today" in the sample
  period: { label: string; from: string; to: string };
  sources: Source[];
  bank: BankTxn[];
  records: RecordEntry[];
  payouts: Payout[];
}

/** What the user has decided so far. Stored in the browser. */
export interface AuditEntry { at: string; text: string }

export interface Decisions {
  accepted: string[]; // suggestion ids
  rejected: string[]; // suggestion ids
  resolved: Record<string, string>; // exception id -> resolution label
  notes: Record<string, string>; // bank txn id -> note for the accountant
  locked: boolean; // month closed
  audit: AuditEntry[]; // newest first
}

export const EMPTY_DECISIONS: Decisions = { accepted: [], rejected: [], resolved: {}, notes: {}, locked: false, audit: [] };
