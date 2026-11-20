import { useState } from "react";
import { Icon } from "./Icon";
import { CardArt, Chip, Contactless, bankKey } from "./CardArt";
import { useStore } from "../state/store";
import { inr } from "../lib/format";
import type { Source } from "../data/types";

// "Connected accounts" bento card: the business's bank accounts linked to Settl,
// shown as a stack of cards with the bank's name on each. Clicking the front card sends it to the back so the next one shows.
//
// Privacy: anyone at the business may see this screen, so the card leads with reconciliation
// status (matched, to review, problems) and never with how much money the business has.
// The one money figure is hidden until the viewer reveals it, and hides again on the next card.

const SKINS = ["skin-deep", "skin-aqua", "skin-slate", "skin-ink"];
const OUT_MS = 280; // how long the front card takes to slide away before it re-joins at the back

type Tone = "ok" | "warn" | "bad" | undefined;
interface Fact { label: string; value: string; tone?: Tone }
interface Acct { src: Source; title: string; kind: string; last4: string; facts: Fact[]; money: { label: string; value: string } }

const tone = (n: number, bad: Tone = "bad"): Tone => (n > 0 ? bad : "ok");

export function AccountStack() {
  const { data, result } = useStore();
  const [front, setFront] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [reveal, setReveal] = useState(false);

  // One card per bank account. Names come from the source, e.g. "ICICI Current ••0193".
  const accts: Acct[] = data.sources.filter((s) => s.kind === "bank").map((src) => {
    const last4 = src.name.match(/(\d{4})\s*$/)?.[1] ?? src.short;
    const words = src.name.replace(/\s*[•*]+\s*\d{4}\s*$/, "").split(/\s+/);
    const bankWord = words[0] ?? "Your";
    const lines = data.bank.filter((b) => b.sourceId === src.id);
    const ids = new Set(lines.map((b) => b.id));
    const matched = result.matches.filter((m) => ids.has(m.bank.id)).length;
    const review = result.suggestions.filter((m) => ids.has(m.bank.id)).length;
    const problems = result.exceptions.filter((x) => x.bankIds.some((id) => ids.has(id))).length;
    const pct = lines.length ? Math.round((matched / lines.length) * 100) : 0;
    return {
      src, last4,
      // "HDFC" -> "HDFC Bank"; SBI is already a bank's full short name.
      title: bankWord === "SBI" || /bank$/i.test(bankWord) ? bankWord : `${bankWord} Bank`,
      kind: `${words.slice(1).join(" ") || "Bank"} account`,
      facts: [
        { label: "Reconciled", value: `${pct}%  ·  ${matched} of ${lines.length}`, tone: pct === 100 ? "ok" : undefined },
        { label: "To review", value: String(review), tone: tone(review, "warn") },
        { label: "Problems", value: String(problems), tone: tone(problems) },
      ],
      money: { label: "Money in this period", value: inr(lines.filter((b) => b.amount > 0).reduce((t, b) => t + b.amount, 0)) },
    };
  });

  const n = accts.length;
  if (!n) return null;
  const cur = accts[front % n];

  const go = (dir: 1 | -1) => {
    if (n < 2 || leaving) return;
    setReveal(false); // never carry a revealed amount over to another account
    if (dir === -1) { setFront((f) => (f - 1 + n) % n); return; }
    setLeaving(true);
    window.setTimeout(() => { setFront((f) => (f + 1) % n); setLeaving(false); }, OUT_MS);
  };

  return (
    <div className="gcard acc-card">
      <div className="between">
        <h2 className="h3">Connected accounts <span className="acc-n">{n}</span></h2>
        <div className="flexr" style={{ gap: 6 }}>
          <button className="acc-arrow" type="button" aria-label="Previous account" onClick={() => go(-1)} disabled={n < 2}><Icon name="left" size={16} /></button>
          <button className="acc-arrow" type="button" aria-label="Next account" onClick={() => go(1)} disabled={n < 2}><Icon name="right" size={16} /></button>
        </div>
      </div>

      <button
        type="button"
        className="acc-stack"
        style={{ paddingTop: Math.min(n - 1, 3) * 16 }}
        onClick={() => go(1)}
        aria-label={`${cur.title}, ${cur.kind}, card ${(front % n) + 1} of ${n}. Show next account.`}
      >
        {accts.map((a, i) => {
          const pos = (i - (front % n) + n) % n; // 0 = front
          const out = pos === 0 && leaving;
          const bk = bankKey(a.title);
          return (
            <div
              key={a.src.id}
              className={`acc ${bk ? `card-${bk}` : SKINS[i % SKINS.length]}${out ? " out" : ""}`}
              aria-hidden="true"
              style={{
                zIndex: n - pos,
                transform: out ? undefined : `translateY(${-Math.min(pos, 3) * 16}px) scale(${1 - Math.min(pos, 3) * 0.06})`,
                opacity: pos > 3 ? 0 : 1,
              }}
            >
              {bk && <CardArt bank={bk} />}
              <div className="acc-top">
                <span className="acc-kind">{a.kind}</span>
                <b className="acc-bank">{a.title}</b>
              </div>
              <div className="acc-mid">
                <span className="flexr" style={{ gap: 8 }}><Chip />{bk === "icici" && <Contactless />}</span>
                <div className="acc-num">•••• •••• •••• {a.last4}</div>
              </div>
              <div className="acc-bot">
                <span className="acc-holder">{data.business.name}</span>
                <span className="acc-how"><i />{a.src.how === "connected" ? "Live feed" : "Uploaded"}</span>
              </div>
            </div>
          );
        })}
      </button>

      <div className="acc-dots" aria-hidden="true">
        {accts.map((a, i) => <i key={a.src.id} className={i === front % n ? "on" : ""} />)}
      </div>

      <div className="acc-facts" aria-live="polite">
        {cur.facts.map((f) => (
          <div key={f.label}>
            <b className={"num" + (f.tone ? " t-" + f.tone : "")}>{f.value}</b>
            <span>{f.label}</span>
          </div>
        ))}
        <div className="acc-money">
          <span className="flexr" style={{ gap: 6, flexWrap: "nowrap" }}>
            <b className="num">{reveal ? cur.money.value : "₹ ••••••"}</b>
            <button className="acc-eye" type="button" onClick={() => setReveal((r) => !r)} aria-pressed={reveal} aria-label={reveal ? `Hide ${cur.money.label.toLowerCase()}` : `Show ${cur.money.label.toLowerCase()}`}>
              <Icon name={reveal ? "eyeOff" : "eye"} size={15} />
            </button>
          </span>
          <span>{cur.money.label}</span>
        </div>
      </div>
      <span className="mut small">{cur.src.how === "connected" ? "Synced daily" : "Uploaded file"} · covers {cur.src.covers}</span>
    </div>
  );
}
