import Papa from "papaparse";
import * as XLSX from "xlsx";
import type { BankTxn, Payout, RecordEntry } from "../data/types";

// Reads bank statements, ledgers and gateway reports in the browser. Nothing is uploaded.

export type Cell = string;
export interface Sheet { fileName: string; rows: Cell[][] }

export async function readFile(file: File): Promise<Sheet> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    const text = await file.text();
    const res = Papa.parse<string[]>(text, { skipEmptyLines: true });
    return { fileName: file.name, rows: res.data.map((r) => r.map((c) => String(c ?? "").trim())) };
  }
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: "" });
    return {
      fileName: file.name,
      rows: raw.map((r) => r.map((c) => (c instanceof Date ? isoFromDate(c) : String(c ?? "").trim()))).filter((r) => r.some((c) => c !== "")),
    };
  }
  if (name.endsWith(".pdf")) throw new Error("PDF statements aren't supported in this demo yet. Download the statement as Excel or CSV from net banking instead.");
  throw new Error("Settl reads CSV and Excel files. Try exporting the file as .csv or .xlsx.");
}

function isoFromDate(d: Date): string {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// ---------- Values ----------

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Indian bank dates: 01/10/26, 01-10-2026, 01 Oct 2026, 2026-10-01, Excel serials. Day comes first. */
export function parseDate(s: string): string | null {
  const v = s.trim();
  if (!v) return null;
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return mk(+m[1], +m[2], +m[3]);
  m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) return mk(year(+m[3]), +m[2], +m[1]);
  m = v.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]+(\d{2,4})/);
  if (m && MON[m[2].toLowerCase()]) return mk(year(+m[3]), MON[m[2].toLowerCase()], +m[1]);
  if (/^\d{5}(\.\d+)?$/.test(v)) { const n = Math.floor(+v); if (n > 30000 && n < 60000) return isoFromDate(new Date(Date.UTC(1899, 11, 30) + n * 86400000)); }
  return null;
}
const year = (y: number) => (y < 100 ? 2000 + y : y);
function mk(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "1,24,380.00", "₹ 500", "(1,200)", "500 Dr" -> number. Empty -> null. */
export function parseAmount(s: string): number | null {
  let v = s.trim();
  if (!v || v === "-" || v === "—") return null;
  let sign = 1;
  if (/^\(.*\)$/.test(v)) { sign = -1; v = v.slice(1, -1); }
  if (/\bdr\.?$/i.test(v)) { sign = -1; v = v.replace(/\bdr\.?$/i, ""); }
  v = v.replace(/\bcr\.?$/i, "").replace(/[₹,\s]|inr|rs\.?/gi, "");
  if (v.startsWith("-")) { sign = -sign; v = v.slice(1); }
  const n = Number(v);
  return Number.isFinite(n) && v !== "" ? Math.round(sign * n * 100) / 100 : null;
}

// ---------- Columns ----------

export type BankField = "date" | "desc" | "ref" | "out" | "in" | "amount" | "drcr" | "ignore";
export const BANK_FIELD_LABEL: Record<BankField, string> = {
  date: "Date", desc: "Description", ref: "Reference", out: "Money out", in: "Money in", amount: "Amount (+/−)", drcr: "Dr / Cr", ignore: "Ignore",
};

const norm = (h: string) => h.toLowerCase().replace(/\s+/g, " ").trim();

export function guessBankField(header: string): BankField | null {
  const h = norm(header);
  if (!h) return null;
  if (/balance/.test(h)) return "ignore";
  if (/dr\s*\/\s*cr|cr\s*\/\s*dr|^type$|debit\s*\/\s*credit/.test(h)) return "drcr";
  if (/withdraw|debit|^dr\.?$|paid out|money out/.test(h)) return "out";
  if (/deposit|credit|^cr\.?$|paid in|money in/.test(h)) return "in";
  if (/value d/.test(h)) return "ignore";
  if (/date|^dt$|txn dt|tran dt/.test(h)) return "date";
  if (/ref|chq|cheque|utr/.test(h)) return "ref";
  if (/narration|description|particular|remark|details/.test(h)) return "desc";
  if (/^amount|^amt|amount \(inr\)/.test(h)) return "amount";
  return null;
}

/** Find the header row: the first row (in the top 30) with at least 3 recognisable column names. */
export function findHeaderRow(rows: Cell[][], guess: (h: string) => string | null): number {
  for (let i = 0; i < Math.min(30, rows.length); i++) {
    const hits = rows[i].filter((c) => { const g = guess(c); return g && g !== "ignore"; }).length;
    if (hits >= 3) return i;
  }
  return -1;
}

export interface BankMapping { headerRow: number; fields: (BankField | null)[] }

export function detectBankMapping(rows: Cell[][]): BankMapping {
  const headerRow = Math.max(0, findHeaderRow(rows, guessBankField));
  const fields = (rows[headerRow] ?? []).map(guessBankField);
  return { headerRow, fields };
}

export function bankMappingComplete(fields: (BankField | null)[]): boolean {
  const has = (f: BankField) => fields.includes(f);
  return has("date") && has("desc") && (has("out") || has("in") || has("amount"));
}

export function buildBank(rows: Cell[][], map: BankMapping, sourceId: string): { txns: BankTxn[]; skipped: number } {
  const col = (f: BankField) => map.fields.indexOf(f);
  const [cDate, cDesc, cRef, cOut, cIn, cAmt, cDrcr] = (["date", "desc", "ref", "out", "in", "amount", "drcr"] as BankField[]).map(col);
  const txns: BankTxn[] = [];
  let skipped = 0;
  rows.slice(map.headerRow + 1).forEach((r, i) => {
    const date = cDate >= 0 ? parseDate(r[cDate] ?? "") : null;
    let amount: number | null = null;
    if (cOut >= 0 || cIn >= 0) {
      const out = cOut >= 0 ? parseAmount(r[cOut] ?? "") : null;
      const inn = cIn >= 0 ? parseAmount(r[cIn] ?? "") : null;
      if (out) amount = -Math.abs(out); else if (inn) amount = Math.abs(inn);
    } else if (cAmt >= 0) {
      amount = parseAmount(r[cAmt] ?? "");
      if (amount !== null && cDrcr >= 0 && /^d/i.test((r[cDrcr] ?? "").trim())) amount = -Math.abs(amount);
    }
    if (!date || amount === null || amount === 0) { skipped++; return; }
    const ref = cRef >= 0 ? (r[cRef] ?? "").replace(/^0+$/, "").trim() || undefined : undefined;
    txns.push({ id: `${sourceId}-${i}`, sourceId, date, desc: (r[cDesc] ?? "").trim() || "(no description)", ref, amount });
  });
  return { txns, skipped };
}

// ---------- Records (ledger, invoices, bills) ----------

type RecField = "date" | "party" | "doc" | "amount" | "out" | "in" | "ref" | "type";
function guessRecField(header: string): RecField | null {
  const h = norm(header);
  if (!h) return null;
  if (/utr|ref|transaction id/.test(h)) return "ref";
  if (/date/.test(h)) return "date";
  if (/party|customer|client|vendor|supplier|ledger|^name/.test(h)) return "party";
  if (/invoice|bill|voucher|^doc|number|^no\.?$/.test(h)) return "doc";
  if (/^type|kind|category/.test(h)) return "type";
  if (/payment|paid|debit|purchase/.test(h)) return "out";
  if (/receipt|received|credit|sales/.test(h)) return "in";
  if (/amount|total|value/.test(h)) return "amount";
  return null;
}

export function buildRecords(rows: Cell[][], sourceId: string): { entries: RecordEntry[]; skipped: number } | null {
  const hr = findHeaderRow(rows, guessRecField);
  if (hr < 0) return null;
  const f = rows[hr].map(guessRecField);
  const c = (k: RecField) => f.indexOf(k);
  if (c("date") < 0 || c("party") < 0 || (c("amount") < 0 && c("out") < 0 && c("in") < 0)) return null;
  const entries: RecordEntry[] = [];
  let skipped = 0;
  rows.slice(hr + 1).forEach((r, i) => {
    const date = parseDate(r[c("date")] ?? "");
    const type = (r[c("type")] ?? "").toLowerCase();
    let amount: number | null = null;
    if (c("amount") >= 0) amount = parseAmount(r[c("amount")] ?? "");
    if (amount === null && c("out") >= 0) { const v = parseAmount(r[c("out")] ?? ""); if (v) amount = -Math.abs(v); }
    if (amount === null && c("in") >= 0) { const v = parseAmount(r[c("in")] ?? ""); if (v) amount = Math.abs(v); }
    if (amount !== null && amount > 0 && /bill|purchase|payment|expense|salary|payroll/.test(type)) amount = -amount;
    const party = (r[c("party")] ?? "").trim();
    if (!date || amount === null || amount === 0 || !party) { skipped++; return; }
    const kind = amount < 0 ? (/salary|payroll/.test(type) ? "payroll" : "bill") : /refund/.test(type) ? "refund" : "invoice";
    entries.push({ id: `${sourceId}-${i}`, sourceId, kind, date, party, docNo: (r[c("doc")] ?? "").trim() || `Row ${i + 1}`, amount, ref: (r[c("ref")] ?? "").trim() || undefined });
  });
  return { entries, skipped };
}

// ---------- Gateway settlement reports ----------

export function buildPayouts(rows: Cell[][], sourceId: string, fileName: string): Payout[] | null {
  const hr = rows.findIndex((r) => r.some((c) => /settlement|payout/i.test(c)) && r.some((c) => /fee/i.test(c)));
  if (hr < 0) return null;
  const h = rows[hr].map(norm);
  const c = (re: RegExp) => h.findIndex((x) => re.test(x));
  const cId = c(/settlement.?id|payout.?id|settlement|payout/), cFee = c(/fee/), cTax = c(/tax|gst/);
  const cAmt = c(/^amount|gross|^total/), cNet = c(/^net|settled amount/), cDate = c(/settled.?at|settlement date|date|created/), cOrders = c(/orders|count/);
  if (cId < 0 || (cAmt < 0 && cNet < 0) || cDate < 0) return null;
  const gateway = /cashfree/i.test(fileName) ? "Cashfree" : "Razorpay";
  const groups = new Map<string, Payout>();
  rows.slice(hr + 1).forEach((r) => {
    const id = (r[cId] ?? "").trim();
    const date = parseDate(r[cDate] ?? "");
    if (!id || !date) return;
    const fee = cFee >= 0 ? parseAmount(r[cFee] ?? "") ?? 0 : 0;
    const tax = cTax >= 0 ? parseAmount(r[cTax] ?? "") ?? 0 : 0;
    const net = cNet >= 0 ? parseAmount(r[cNet] ?? "") : null;
    const gross = cAmt >= 0 ? parseAmount(r[cAmt] ?? "") ?? 0 : (net ?? 0) + fee + tax;
    const orders = cOrders >= 0 ? Number(r[cOrders]) || 1 : 1;
    const g = groups.get(id) ?? { id: `p_${id}`, sourceId, gateway, payoutId: id, date, expectedBy: date, orders: 0, gross: 0, fee: 0, tax: 0, net: 0 };
    g.gross += gross; g.fee += fee; g.tax += tax; g.orders += orders;
    if (date > g.date) g.date = date;
    groups.set(id, g);
  });
  const out = [...groups.values()].map((p) => {
    const next = new Date(Date.parse(p.date) + 86400000).toISOString().slice(0, 10);
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return { ...p, gross: r2(p.gross), fee: r2(p.fee), tax: r2(p.tax), net: r2(p.gross - p.fee - p.tax), expectedBy: next };
  });
  return out.length ? out : null;
}

/** Guess what kind of file this is from its headers. */
export function classify(sheet: Sheet): "bank" | "records" | "gateway" | "unknown" {
  if (buildPayouts(sheet.rows.slice(0, 40), "x", sheet.fileName)) return "gateway";
  const top = sheet.rows.slice(0, 30).flat().map(norm).join(" | ");
  if (/narration|particulars|withdraw|deposit|closing balance|chq/.test(top)) return "bank";
  if (/party|customer|client|vendor|supplier|invoice|bill no/.test(top)) return "records";
  if (findHeaderRow(sheet.rows, guessBankField) >= 0) return "bank";
  return "unknown";
}
