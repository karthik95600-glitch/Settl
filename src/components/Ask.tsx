import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "./Icon";
import { useStore } from "../state/store";
import { answer, SUGGESTIONS } from "../ai/answers";
import type { Answer } from "../ai/answers";
import { inr } from "../lib/format";

interface Msg { id: number; role: "user" | "bot"; text: string; answer?: Answer }
interface AskCtx { openAsk: (question?: string) => void }
const Ctx = createContext<AskCtx>({ openAsk: () => {} });
export const useAsk = () => useContext(Ctx);

type Scope = "once" | "session" | "always";

export function AskProvider({ children }: { children: ReactNode }) {
  const { data, result, aiScope, grantAi } = useStore();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [pendingQ, setPendingQ] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>("session");
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);

  const reply = useCallback((q: string) => {
    setMsgs((m) => [...m, { id: nextId.current++, role: "user", text: q }, { id: nextId.current++, role: "bot", text: "", answer: answer(q, data, result) }]);
  }, [data, result]);

  const ask = useCallback((q: string) => {
    const question = q.trim();
    if (!question) return;
    setOpen(true);
    if (aiScope === "none") { setPendingQ(question); return; }
    reply(question);
  }, [aiScope, reply]);

  const openAsk = useCallback((q?: string) => { setOpen(true); if (q) ask(q); }, [ask]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !pendingQ) setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, pendingQ]);

  const allow = () => {
    if (!pendingQ) return;
    if (scope !== "once") grantAi(scope);
    reply(pendingQ);
    setPendingQ(null);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); ask(draft); setDraft(""); };
  const value = useMemo(() => ({ openAsk }), [openAsk]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {open && (
        <aside className="ask" aria-label="Settl AI">
          <div className="drawer-h">
            <div className="flexr" style={{ color: "var(--ai)" }}><Icon name="spark" size={20} /><h2 className="h3" style={{ color: "var(--fg)" }}>Settl AI</h2><span className="pill p-neutral" style={{ height: 22 }}>Demo</span></div>
            <button className="ctl" style={{ height: 34, padding: "0 8px" }} type="button" aria-label="Close Settl AI" onClick={() => setOpen(false)}><Icon name="x" size={16} /></button>
          </div>
          <div className="ask-body">
            {msgs.length === 0 && (
              <div className="stack" style={{ gap: 8 }}>
                <span className="small">Ask about your payments. Answers are calculated from your data in this browser.</span>
                <span className="mut small">This is a demo: Settl AI matches questions to answers Settl can calculate, rather than using a live AI model.</span>
              </div>
            )}
            {msgs.map((m) => m.role === "user" ? (
              <div key={m.id} className="bub u">{m.text}</div>
            ) : (
              <div key={m.id} className="bub b">
                <span>{m.answer!.text}</span>
                {m.answer!.items && (
                  <div className="stack" style={{ gap: 8 }}>
                    {m.answer!.items.map((it, i) => (
                      <div className="between small" key={i} style={{ alignItems: "flex-start" }}>
                        <span>{it.amount !== undefined && <b className="num">{inr(it.amount)} </b>}{it.text}</span>
                        {it.cite && (it.search
                          ? <button type="button" className="cite" onClick={() => nav("/transactions", { state: { q: it.search } })}>{it.cite}</button>
                          : <span className="cite">{it.cite}</span>)}
                      </div>
                    ))}
                  </div>
                )}
                {m.answer!.actions && (
                  <div className="flexr">
                    {m.answer!.actions.map((a) => <button key={a.label} className="btn sec sm" type="button" onClick={() => nav(a.to, a.search ? { state: { q: a.search } } : undefined)}>{a.label}</button>)}
                  </div>
                )}
                {m.answer!.footer && <span className="mut" style={{ fontSize: 12 }}>{m.answer!.footer}</span>}
              </div>
            ))}
            <div ref={endRef} />
          </div>
          <div className="ask-foot">
            <div className="flexr">{SUGGESTIONS.map((s) => <button key={s} type="button" className="chip ai" onClick={() => ask(s)}>{s}</button>)}</div>
            <form className="composer" onSubmit={submit}>
              <label htmlFor="ask-input" className="sr-only">Ask about your payments</label>
              <input id="ask-input" className="g" placeholder="How much did Kavya Boutique pay me?" value={draft} onChange={(e) => setDraft(e.target.value)} autoComplete="off" />
              <button className="btn pri sm" type="submit" aria-label="Ask" style={{ width: 36, padding: 0 }} disabled={!draft.trim()}><Icon name="send" size={16} /></button>
            </form>
            <span className="mut" style={{ fontSize: 12 }}>Answers use only your Settl data. Check figures before filing taxes.</span>
          </div>
        </aside>
      )}
      {pendingQ && (
        <div className="scrim" role="dialog" aria-modal="true" aria-labelledby="perm-title">
          <div className="modal" style={{ width: 620 }}>
            <div className="flexr" style={{ flexWrap: "nowrap", gap: 14 }}><span className="spark" style={{ width: 48, height: 48 }}><Icon name="spark" size={24} /></span><h2 id="perm-title" className="big" style={{ fontSize: 24, margin: 0 }}>Let Settl AI read your transactions?</h2></div>
            <span className="mut" style={{ fontSize: 15 }}>To answer "{pendingQ}", Settl AI needs to read {data.period.label}'s transactions. In the real product they'd be sent securely to an AI provider to write the answer, then not kept. In this demo they never leave your browser.</span>
            <div className="row" style={{ gap: 12 }}>
              <div className="card g" style={{ background: "var(--raised)", border: 0, padding: 16, gap: 6 }}><div className="flexr" style={{ color: "var(--matched)" }}><Icon name="check" size={16} /><span className="label" style={{ color: "var(--matched)" }}>Shared</span></div><span className="small">Date, amount, description and status for the period you're viewing</span></div>
              <div className="card g" style={{ background: "var(--raised)", border: 0, padding: 16, gap: 6 }}><div className="flexr" style={{ color: "var(--flagged)" }}><Icon name="x" size={16} /><span className="label" style={{ color: "var(--flagged)" }}>Never shared</span></div><span className="small">Your files, account numbers, passwords or other businesses' data</span></div>
            </div>
            <div className="stack" style={{ gap: 10 }} role="radiogroup" aria-label="Allow access for">
              <span className="label">Allow access for</span>
              {([["once", "Just this question", ""], ["session", "This session", "Until you close Settl"], ["always", `Always for ${data.business.name}`, "Change or revoke anytime in Settings"]] as [Scope, string, string][]).map(([v, l, h]) => (
                <button key={v} type="button" role="radio" className="opt" aria-checked={scope === v} onClick={() => setScope(v)}><span className="rd" /><span><b>{l}</b>{h && <span className="mut small">{h}</span>}</span></button>
              ))}
            </div>
            <div className="between"><span className="mut small">You can revoke access in Settings.</span><div className="flexr"><button className="btn sec" type="button" onClick={() => setPendingQ(null)}>Not now</button><button className="btn pri" type="button" onClick={allow} autoFocus>Allow and ask</button></div></div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}
