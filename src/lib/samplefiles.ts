import { buildSample } from "../data/sample";

// Downloadable example files, so anyone can try the upload flow without real bank data.
// The bank file copies the column layout of a typical Indian bank export.

const q = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const dmy = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y.slice(2)}`; };

export function sampleBankCsv(): string {
  const d = buildSample();
  const rows = [...d.bank].reverse();
  let bal = 612400;
  const lines = ["Date,Narration,Chq./Ref.No.,Withdrawal Amt.,Deposit Amt.,Closing Balance"];
  for (const b of rows) {
    bal += b.amount;
    lines.push([dmy(b.date), q(b.desc), b.ref ?? "", b.amount < 0 ? (-b.amount).toFixed(2) : "", b.amount > 0 ? b.amount.toFixed(2) : "", bal.toFixed(2)].join(","));
  }
  return lines.join("\n");
}

export function sampleRecordsCsv(): string {
  const d = buildSample();
  const lines = ["Date,Type,Party,Invoice No,Amount,UTR"];
  for (const r of d.records) lines.push([dmy(r.date), r.kind === "invoice" ? "Sale" : r.kind === "refund" ? "Refund" : "Bill", q(r.party), r.docNo, Math.abs(r.amount).toFixed(2), r.ref ?? ""].join(","));
  return lines.join("\n");
}

export function sampleRazorpayCsv(): string {
  const d = buildSample();
  const lines = ["settlement_id,settled_at,orders,amount,fee,tax"];
  for (const p of d.payouts.filter((x) => x.gateway === "Razorpay")) lines.push([p.payoutId, p.date, p.orders, p.gross.toFixed(2), p.fee.toFixed(2), p.tax.toFixed(2)].join(","));
  return lines.join("\n");
}

export function downloadText(name: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
