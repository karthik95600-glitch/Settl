import type { Match, Result } from "../engine/reconcile";

// One status per bank transaction, for tables and the detail drawer.
export type TxnStatus = "matched" | "review" | "duplicate" | "returned" | "short" | "unmatched";

export interface TxnInfo { status: TxnStatus; match?: Match; exceptionId?: string }

export const STATUS_PILL: Record<TxnStatus, { cls: string; icon: string; label: string }> = {
  matched: { cls: "p-matched", icon: "check", label: "Matched" },
  review: { cls: "p-primary", icon: "half", label: "To review" },
  duplicate: { cls: "p-flagged", icon: "alert", label: "Duplicate" },
  returned: { cls: "p-flagged", icon: "refund", label: "Returned" },
  short: { cls: "p-flagged", icon: "alert", label: "Short" },
  unmatched: { cls: "p-neutral", icon: "x", label: "Unmatched" },
};

export function statusMap(result: Result): Map<string, TxnInfo> {
  const m = new Map<string, TxnInfo>();
  result.matches.forEach((x) => m.set(x.bank.id, { status: "matched", match: x }));
  result.suggestions.forEach((x) => m.set(x.bank.id, { status: "review", match: x }));
  [...result.exceptions, ...result.resolved].forEach((x) =>
    x.bankIds.forEach((id) => m.set(id, { status: x.resolution ? "matched" : (x.type === "late" ? "unmatched" : x.type), exceptionId: x.id })),
  );
  result.onlyInBank.forEach((b) => m.set(b.id, { status: "unmatched" }));
  return m;
}
