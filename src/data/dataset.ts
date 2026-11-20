import type { BankTxn, Dataset, Payout, RecordEntry, Source } from "./types";
import { addDays, shortDate } from "../lib/format";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "October 2026" when the data sits in one month, otherwise "1 Sep – 15 Oct 2026". */
export function periodLabel(from: string, to: string): string {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  if (fy === ty && fm === tm) return `${MONTHS[fm - 1]} ${fy}`;
  // Allow a couple of days spill into the next month (payouts often land on the 1st or 2nd).
  if ((tm === fm + 1 || (fm === 12 && tm === 1)) && td <= 3) return `${MONTHS[fm - 1]} ${fy}`;
  return `${shortDate(from)} – ${shortDate(to)} ${ty}`;
}

export interface OwnParts {
  owner: string;
  business: string;
  bankName: string;
  bankHow: "connected" | "uploaded";
  /** Several bank accounts shared at once (demo Account Aggregator). Each transaction's sourceId names its account. */
  bankAccounts?: { id: string; name: string }[];
  bank: BankTxn[];
  records: RecordEntry[];
  recordsName?: string;
  payouts: Payout[];
  payoutSources: Source[];
}

/** Build a Dataset from the files a user added during onboarding. */
export function makeDataset(p: OwnParts): Dataset {
  const dates = p.bank.map((b) => b.date).sort();
  const from = dates[0] ?? "2026-10-01";
  const to = dates[dates.length - 1] ?? from;
  const range = `${shortDate(from)} – ${shortDate(to)}`;
  const sources: Source[] = p.bankAccounts?.length
    ? p.bankAccounts.map((a) => {
        const ds = p.bank.filter((b) => b.sourceId === a.id).map((b) => b.date).sort();
        const covers = ds.length ? `${shortDate(ds[0])} – ${shortDate(ds[ds.length - 1])}` : range;
        return { id: a.id, kind: "bank" as const, name: a.name, short: initials(a.name), how: p.bankHow, covers };
      })
    : [{ id: p.bank[0]?.sourceId ?? "bank", kind: "bank", name: p.bankName, short: initials(p.bankName), how: p.bankHow, covers: range }];
  if (p.records.length) sources.push({ id: p.records[0].sourceId, kind: "records", name: p.recordsName ?? "Your records", short: "XL", how: "uploaded", covers: range });
  sources.push(...p.payoutSources);
  return {
    business: { owner: p.owner || "Karthik", name: p.business || "Your business" },
    asOf: addDays(to, 1),
    period: { label: periodLabel(from, to), from, to },
    sources,
    bank: [...p.bank].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    records: p.records,
    payouts: p.payouts,
  };
}

export function initials(name: string): string {
  const w = name.replace(/[^A-Za-z ]/g, " ").split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "B") + (w[1]?.[0] ?? w[0]?.[1] ?? "")).toUpperCase();
}
