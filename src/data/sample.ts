import type { BankTxn, Dataset, Payout, RecordEntry } from "./types";
import { addDays } from "../lib/format";

// Karthik Textiles, October 2026. Generated from a fixed seed, so every visitor
// sees the same believable month, with real problems planted for the demo:
// duplicates, returned payments, a short payout, a late payout, partial
// payments, unpaid invoices and bank lines nobody recorded.

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CUSTOMERS = ["Meera Textiles", "Kavya Boutique", "Lakshmi Silks", "Anand Garments", "Priya Fashions", "Sai Traders", "Ganesh Fabrics", "Nisha Creations", "Vasanth Stores", "Deepa Tailors", "Royal Weaves", "Sunrise Retail"];
const VENDORS = ["Shree Packaging", "Kumar Dyeing", "Bharat Threads", "Ravi Transport", "Mahalakshmi Yarns", "Vijay Printers"];

export function buildSample(owner = "Karthik", businessName = "Karthik Textiles"): Dataset {
  const r = seeded(20261103);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const amount = (min: number, max: number, step = 10) => Math.round((min + r() * (max - min)) / step) * step;
  const digits = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 10)).join("");
  const alnum = (n: number) => Array.from({ length: n }, () => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789"[Math.floor(r() * 54)]).join("");
  const day = (d: number) => addDays("2026-09-30", d); // day 1 = 1 Oct, day 32 = 1 Nov

  const bank: BankTxn[] = [];
  const records: RecordEntry[] = [];
  const payouts: Payout[] = [];
  let bi = 0, ri = 0, inv = 2201, bill = 701;

  const B = (d: number, desc: string, amt: number, ref?: string, sourceId = "hdfc") => {
    const t: BankTxn = { id: `b${++bi}`, sourceId, date: day(d), desc, ref, amount: amt };
    bank.push(t);
    return t;
  };
  const R = (d: number, kind: RecordEntry["kind"], party: string, docNo: string, amt: number, ref?: string) => {
    const e: RecordEntry = { id: `r${++ri}`, sourceId: "ledger", kind, date: day(Math.max(1, d)), party, docNo, amount: amt, ref };
    records.push(e);
    return e;
  };
  const upi = (ref: string, name: string) => `UPI/${ref}/${name.toUpperCase()}/okaxis`;
  const neft = (ref: string, name: string) => `NEFT/N${ref}/${name.toUpperCase()}`;

  // Customer payments with matching invoices. Most invoices note the UTR (exact match);
  // the rest only share name, amount and a nearby date (close match).
  for (let i = 0; i < 70; i++) {
    const d = 1 + Math.floor(r() * 32);
    const party = pick(CUSTOMERS);
    const a = amount(1500, 48000);
    const ref = digits(12);
    B(d, r() < 0.6 ? upi(ref, party) : neft(ref, party), a, ref);
    R(d - Math.floor(r() * 4), "invoice", party, `INV-${inv++}`, a, r() < 0.85 ? ref : undefined);
  }

  // Vendor payments with matching bills.
  for (let i = 0; i < 16; i++) {
    const d = 1 + Math.floor(r() * 31);
    const vendor = pick(VENDORS);
    const a = amount(3000, 60000);
    const ref = digits(12);
    B(d, neft(ref, vendor), -a, ref, "icici");
    R(d - Math.floor(r() * 3), "bill", vendor, `BILL-${bill++}`, -a, r() < 0.6 ? ref : undefined);
  }

  // Fixed monthly costs.
  // Rent, salaries and utilities go out of the SBI account; vendor payments out of ICICI.
  B(5, `NEFT/N${digits(12)}/SRI LAKSHMI ESTATES RENT`, -65000, "RENT1026", "sbi");
  R(5, "bill", "Sri Lakshmi Estates", "RENT-OCT", -65000, "RENT1026");
  B(30, "NEFT BULK/SALARY OCT 2026/15 STAFF", -385000, "SAL1026", "sbi");
  R(30, "payroll", "Staff salaries", "PAY-OCT", -385000, "SAL1026");

  // Razorpay payouts every two days. Fees are 2% plus 18% GST on the fee.
  let shortDone = false;
  for (let d = 2; d <= 32; d += 2) {
    const gross = amount(30000, 90000, 1);
    const fee = Math.round(gross * 0.02);
    const tax = Math.round(fee * 0.18);
    const net = gross - fee - tax;
    const payoutId = "pout_" + alnum(4);
    payouts.push({ id: `p_${payoutId}`, sourceId: "razorpay", gateway: "Razorpay", payoutId, date: day(d), expectedBy: day(d + 1), orders: 10 + Math.floor(r() * 30), gross, fee, tax, net });
    let received = net;
    if (!shortDone && d === 24) { received = net - 1870; shortDone = true; } // planted: payout arrived short
    B(d + 1, `NEFT/N${digits(12)}/RAZORPAY SOFTWARE ${payoutId}`, received);
  }

  // Cashfree payouts weekly. The last one hasn't reached the bank yet.
  [6, 13, 20, 27, 31].forEach((d, i) => {
    const gross = amount(15000, 40000, 1);
    const fee = Math.round(gross * 0.019);
    const tax = Math.round(fee * 0.18);
    const net = gross - fee - tax;
    const payoutId = "CF" + digits(6);
    payouts.push({ id: `p_${payoutId}`, sourceId: "cashfree", gateway: "Cashfree", payoutId, date: day(d), expectedBy: day(d + 1), orders: 5 + Math.floor(r() * 15), gross, fee, tax, net });
    if (i < 4) B(d + 1, `NEFT/N${digits(12)}/CASHFREE PAYMENTS ${payoutId}`, net);
  });

  // Planted: vendor payments returned by the beneficiary's bank.
  [[9, "Bharat Threads", 12450], [17, "Ravi Transport", 8600], [26, "Vijay Printers", 15200]].forEach(([d, v, a]) => {
    const ref = digits(12);
    B(d as number, neft(ref, v as string), -(a as number), ref, "icici");
    B((d as number) + 1, `NEFT RETURN/N${ref}/${(v as string).toUpperCase()}/ACCOUNT CLOSED`, a as number, undefined, "icici");
  });

  // Planted: the same invoice entered twice in the ledger.
  {
    const ref = digits(12);
    B(32, upi(ref, "Meera Textiles"), 310, ref);
    R(32, "invoice", "Meera Textiles", "INV-2299", 310, ref);
    R(32, "invoice", "Meera Textiles", "INV-2299", 310);
    const ref2 = digits(12);
    B(21, neft(ref2, "Royal Weaves"), 5600, ref2);
    R(20, "invoice", "Royal Weaves", "INV-2285", 5600, ref2);
    R(20, "invoice", "Royal Weaves", "INV-2285", 5600);
  }

  // Planted: partial payments (bank charges, TDS) and a refund.
  { const ref = digits(12); B(32, neft(ref, "Shree Packaging"), -18500, ref, "icici"); R(31, "bill", "Shree Packaging", "SP-1182", -18850); }
  { const ref = digits(12); B(15, neft(ref, "Kumar Dyeing"), -24500, ref, "icici"); R(14, "bill", "Kumar Dyeing", "KD-0457", -25000); }
  { B(28, "UPI/REFUND/ORDER 4402/CUSTOMER", -1150, "RFD4402"); R(28, "refund", "Order #4402", "RFD-4402", -1150, "RFD4402"); }

  // Planted: bank lines nobody recorded.
  B(30, "ACH D-BESCOM ELECTRICITY/BESC88213", -6240, "BESC88213", "sbi");
  B(31, "CHRG/SMS ALERT CHARGES Q3", -590, undefined, "sbi");
  B(12, `ATW-512345XXXX-CASH WDL`, -10000);
  { const ref = digits(12); B(19, upi(ref, "R Menon"), 4999, ref); }

  // Planted: invoices not paid yet.
  R(8, "invoice", "Nisha Creations", "INV-2291", 18400);
  R(16, "invoice", "Sunrise Retail", "INV-2292", 32750);
  R(25, "invoice", "Deepa Tailors", "INV-2293", 9800);

  bank.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));

  return {
    business: { owner, name: businessName },
    asOf: "2026-11-03",
    period: { label: "October 2026", from: "2026-10-01", to: "2026-11-02" },
    sources: [
      { id: "hdfc", kind: "bank", name: "HDFC Current ••4821", short: "HD", how: "connected", covers: "1 Oct – 2 Nov" },
      { id: "icici", kind: "bank", name: "ICICI Current ••0193", short: "IC", how: "connected", covers: "1 Oct – 2 Nov" },
      { id: "sbi", kind: "bank", name: "SBI Savings ••7712", short: "SB", how: "uploaded", covers: "1 Oct – 31 Oct" },
      { id: "ledger", kind: "records", name: "Sales ledger Oct.xlsx", short: "XL", how: "uploaded", covers: "1 Oct – 2 Nov" },
      { id: "razorpay", kind: "gateway", name: "Razorpay settlement report", short: "RP", how: "uploaded", covers: "1 Oct – 1 Nov" },
      { id: "cashfree", kind: "gateway", name: "Cashfree payout report", short: "CF", how: "uploaded", covers: "1 Oct – 31 Oct" },
    ],
    bank,
    records,
    payouts,
  };
}
