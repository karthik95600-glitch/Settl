import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Dataset, Decisions } from "../data/types";
import { EMPTY_DECISIONS } from "../data/types";
import { buildSample } from "../data/sample";
import { reconcile } from "../engine/reconcile";
import type { Result } from "../engine/reconcile";

// App state. Everything is saved in this browser only (localStorage): nothing goes to a server.
//   mode "none"   -> first visit, show onboarding
//   mode "sample" -> Karthik Textiles demo data (regenerated from a seed, so it isn't stored)
//   mode "own"    -> the user's own files, stored here in the browser

const KEY = "settl:v1";
export type Mode = "none" | "sample" | "own";

export type AiScope = "none" | "session" | "always";
interface Saved { mode: Mode; profile: { owner: string; business: string }; own?: Dataset; decisions: Decisions; aiAlways?: boolean }

const DEFAULT: Saved = { mode: "none", profile: { owner: "Karthik", business: "Karthik Textiles" }, decisions: EMPTY_DECISIONS };

function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<Saved>;
      // Older saves (before onboarding existed) had only decisions: treat them as the sample.
      return { ...DEFAULT, mode: s.mode ?? "sample", ...s, decisions: { ...EMPTY_DECISIONS, ...(s.decisions ?? {}) } };
    }
  } catch { /* storage blocked or corrupt: start fresh */ }
  return DEFAULT;
}

interface Store {
  mode: Mode;
  data: Dataset;
  result: Result;
  decisions: Decisions;
  saveError: string | null;
  aiScope: AiScope;
  grantAi: (scope: "session" | "always") => void;
  revokeAi: () => void;
  exportBackup: () => string;
  importBackup: (json: string) => void;
  startSample: (owner?: string, business?: string) => void;
  startOwn: (data: Dataset) => void;
  startOver: () => void;
  updateProfile: (owner: string, business: string) => void;
  accept: (ids: string[], label?: string) => void;
  reject: (id: string) => void;
  undoSuggestion: (id: string) => void;
  resolve: (exceptionId: string, resolution: string, label?: string) => void;
  unresolve: (exceptionId: string) => void;
  setNote: (bankId: string, note: string) => void;
  setLocked: (locked: boolean, note?: string) => void;
  resetDecisions: () => void;
}

const Ctx = createContext<Store | null>(null);

const stamp = () => new Date().toISOString();
const log = (d: Decisions, text: string): Decisions => ({ ...d, audit: [{ at: stamp(), text }, ...d.audit].slice(0, 200) });

export function StoreProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved>(load);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [aiSession, setAiSession] = useState(false);
  const aiScope: AiScope = saved.aiAlways ? "always" : aiSession ? "session" : "none";
  const grantAi = useCallback((scope: "session" | "always") => { setAiSession(true); if (scope === "always") setSaved((s) => ({ ...s, aiAlways: true })); }, []);
  const revokeAi = useCallback(() => { setAiSession(false); setSaved((s) => ({ ...s, aiAlways: false })); }, []);
  const exportBackup = useCallback(() => JSON.stringify({ app: "settl", version: 1, ...saved }, null, 2), [saved]);
  const importBackup = useCallback((json: string) => {
    const s = JSON.parse(json) as Partial<Saved> & { app?: string };
    if (s.app !== "settl" || !s.mode) throw new Error("That file isn't a Settl backup.");
    setSaved({ ...DEFAULT, ...s, decisions: { ...EMPTY_DECISIONS, ...(s.decisions ?? {}) } } as Saved);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)); setSaveError(null); }
    catch { setSaveError("This browser couldn't save your data, so changes will be lost when you close the tab."); }
  }, [saved]);

  const data = useMemo<Dataset>(
    () => (saved.mode === "own" && saved.own ? saved.own : buildSample(saved.profile.owner, saved.profile.business)),
    [saved.mode, saved.own, saved.profile.owner, saved.profile.business],
  );
  const result = useMemo(() => reconcile(data, saved.decisions), [data, saved.decisions]);

  const setDec = useCallback((f: (d: Decisions) => Decisions) => setSaved((s) => ({ ...s, decisions: f(s.decisions) })), []);

  const startSample = useCallback((owner?: string, business?: string) => setSaved({
    mode: "sample", decisions: EMPTY_DECISIONS,
    profile: { owner: owner?.trim() || "Karthik", business: business?.trim() || (owner?.trim() ? `${owner.trim()}'s business` : "Karthik Textiles") },
  }), []);
  const startOwn = useCallback((d: Dataset) => setSaved({ mode: "own", own: d, decisions: EMPTY_DECISIONS, profile: { owner: d.business.owner, business: d.business.name } }), []);
  const startOver = useCallback(() => { setAiSession(false); setSaved(DEFAULT); }, []);
  const updateProfile = useCallback((owner: string, business: string) => setSaved((s) => ({
    ...s, profile: { owner, business }, own: s.own ? { ...s.own, business: { owner, name: business } } : s.own,
  })), []);

  const accept = useCallback((ids: string[], label?: string) => setDec((d) => log({ ...d, accepted: [...new Set([...d.accepted, ...ids])] }, label ?? (ids.length === 1 ? "Accepted a match" : `Accepted ${ids.length} matches`))), [setDec]);
  const reject = useCallback((id: string) => setDec((d) => log({ ...d, rejected: [...new Set([...d.rejected, id])] }, "Marked a suggestion as not a match")), [setDec]);
  const undoSuggestion = useCallback((id: string) => setDec((d) => log({ ...d, accepted: d.accepted.filter((x) => x !== id), rejected: d.rejected.filter((x) => x !== id) }, "Undid a match decision")), [setDec]);
  const resolve = useCallback((id: string, resolution: string, label?: string) => setDec((d) => log({ ...d, resolved: { ...d.resolved, [id]: resolution } }, label ?? `Resolved an exception: ${resolution}`)), [setDec]);
  const unresolve = useCallback((id: string) => setDec((d) => { const r = { ...d.resolved }; delete r[id]; return log({ ...d, resolved: r }, "Reopened an exception"); }), [setDec]);
  const setNote = useCallback((bankId: string, note: string) => setDec((d) => ({ ...d, notes: { ...d.notes, [bankId]: note } })), [setDec]);
  const setLocked = useCallback((locked: boolean, note?: string) => setDec((d) => log({ ...d, locked }, locked ? "Locked the period" : `Unlocked the period${note ? `: "${note}"` : ""}`)), [setDec]);
  const resetDecisions = useCallback(() => setDec(() => EMPTY_DECISIONS), [setDec]);

  const value = useMemo<Store>(() => ({
    mode: saved.mode, data, result, decisions: saved.decisions, saveError,
    aiScope, grantAi, revokeAi, exportBackup, importBackup,
    startSample, startOwn, startOver, updateProfile, accept, reject, undoSuggestion, resolve, unresolve, setNote, setLocked, resetDecisions,
  }), [saved.mode, data, result, saved.decisions, saveError, aiScope, grantAi, revokeAi, exportBackup, importBackup, startSample, startOwn, startOver, updateProfile, accept, reject, undoSuggestion, resolve, unresolve, setNote, setLocked, resetDecisions]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore must be used inside StoreProvider");
  return s;
}
