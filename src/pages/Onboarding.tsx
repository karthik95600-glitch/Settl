import { useMemo, useRef, useState } from "react";
import type { DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Logo } from "../components/Logo";
import { Icon } from "../components/Icon";
import { useStore } from "../state/store";
import { buildSample } from "../data/sample";
import { makeDataset } from "../data/dataset";
import type { BankTxn, Payout, RecordEntry, Source } from "../data/types";
import { EMPTY_DECISIONS } from "../data/types";
import { reconcile } from "../engine/reconcile";
import { inr, shortDate } from "../lib/format";
import { useCountUp } from "../lib/useCountUp";
import { BANK_FIELD_LABEL, bankMappingComplete, buildBank, buildPayouts, buildRecords, classify, detectBankMapping, readFile } from "../lib/parse";
import type { BankField, BankMapping, Sheet } from "../lib/parse";
import { downloadText, sampleBankCsv, sampleRazorpayCsv, sampleRecordsCsv } from "../lib/samplefiles";

type Step = "bank" | "columns" | "records" | "review" | "score";
const BANKS = [["HD", "HDFC Bank"], ["IC", "ICICI Bank"], ["SB", "SBI"], ["AX", "Axis Bank"], ["KO", "Kotak"]] as const;

// Demo Account Aggregator: the mobile number always finds the same three accounts (HDFC, ICICI,
// SBI), whichever banks are picked on the first screen. Each takes over a slice of the sample
// bank's transactions (its sourceId), so the Overview card stack, Sources and Transactions all
// show several accounts.
const DEFAULT_BANKS = ["HDFC Bank", "ICICI Bank", "SBI"];
interface AaAccount { id: string; bank: string; name: string; label: string }
const AA_ACCOUNTS: AaAccount[] = [
  { id: "hdfc", bank: "HDFC Bank", name: "HDFC Current ••4821", label: "Current account ••4821" },
  { id: "icici", bank: "ICICI Bank", name: "ICICI Current ••0193", label: "Current account ••0193" },
  { id: "sbi", bank: "SBI", name: "SBI Savings ••7712", label: "Savings account ••7712" },
];
const FORMATS_KEY = "settl:formats";

interface RecordFile { name: string; kind: "records" | "gateway"; count: number; from: string; to: string }

function rememberedFormat(headers: string[]): (BankField | null)[] | null {
  try { const all = JSON.parse(localStorage.getItem(FORMATS_KEY) ?? "{}"); return all[headers.join("|")] ?? null; } catch { return null; }
}
function rememberFormat(headers: string[], fields: (BankField | null)[]) {
  try { const all = JSON.parse(localStorage.getItem(FORMATS_KEY) ?? "{}"); all[headers.join("|")] = fields; localStorage.setItem(FORMATS_KEY, JSON.stringify(all)); } catch { /* ignore */ }
}

function Stepper({ current }: { current: number }) {
  const steps = ["Connect bank", "Your records", "Review"];
  return (
    <div className="stepper" aria-label={`Step ${Math.min(current, 3)} of 3`}>
      {steps.map((s, i) => {
        const n = i + 1, cls = n < current ? " done" : n === current ? " on" : "";
        return (
          <div key={s} style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {i > 0 && <span className="st-line" />}
            <div className={"st" + cls}><i>{n < current ? <Icon name="check" size={14} /> : n}</i>{s}</div>
          </div>
        );
      })}
    </div>
  );
}

/** A number that counts up from 0 when it first appears. */
function Counted({ value, delay = 0 }: { value: number; delay?: number }) {
  return <>{Math.round(useCountUp(value, 900, delay))}</>;
}

/** The score ring: sweeps round in step with its counting percentage. */
function ScoreRing({ pct }: { pct: number }) {
  const v = useCountUp(pct, 1100, 400);
  return (
    <div className="score-ring" style={{ position: "relative", width: 200, height: 200, flex: "none", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <svg width={200} height={200} viewBox="0 0 200 200" aria-hidden="true" style={{ position: "absolute", inset: 0 }}>
        <circle cx={100} cy={100} r={84} fill="none" style={{ stroke: "var(--raised)" }} strokeWidth={18} />
        {v > 0.5 && <circle cx={100} cy={100} r={84} fill="none" style={{ stroke: "var(--primary)" }} strokeWidth={18} strokeLinecap="round" strokeDasharray={`${(v / 100) * 527.8} 527.8`} transform="rotate(-90 100 100)" />}
      </svg>
      <div className="stack" style={{ alignItems: "center" }} role="img" aria-label={`${pct}% reconciled`}><span className="big num" style={{ fontSize: 48 }}>{Math.round(v)}%</span><span className="mut small">reconciled</span></div>
    </div>
  );
}

export function Onboarding() {
  const nav = useNavigate();
  const { startSample, startOwn } = useStore();
  const [step, setStep] = useState<Step>("bank");

  // Step 1: about you + bank
  const [owner, setOwner] = useState("");
  const [business, setBusiness] = useState("");
  const [banks, setBanks] = useState<string[]>(DEFAULT_BANKS); // several can be picked; three to start
  const toggleBank = (n: string) => setBanks((b) => (b.includes(n) ? (b.length > 1 ? b.filter((x) => x !== n) : b) : [...b, n]));
  const [mobile, setMobile] = useState("");
  const [aa, setAa] = useState<null | "otp" | "approve">(null);
  const [otp, setOtp] = useState("");
  const [bankErr, setBankErr] = useState<string | null>(null);
  const [bankTxns, setBankTxns] = useState<BankTxn[] | null>(null);
  const [bankName, setBankName] = useState("");
  const [bankHow, setBankHow] = useState<"connected" | "uploaded">("connected");
  const [demoBank, setDemoBank] = useState(false);
  const [bankNote, setBankNote] = useState<string | null>(null);
  const found = AA_ACCOUNTS;
  const [share, setShare] = useState<string[]>(AA_ACCOUNTS.map((a) => a.id)); // all ticked by default
  const [accounts, setAccounts] = useState<AaAccount[]>([]); // what was actually shared
  const bankInput = useRef<HTMLInputElement>(null);

  // Column check
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [mapping, setMapping] = useState<BankMapping | null>(null);

  // Step 2: records
  const [records, setRecords] = useState<RecordEntry[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [payoutSources, setPayoutSources] = useState<Source[]>([]);
  const [files, setFiles] = useState<RecordFile[]>([]);
  const [recErr, setRecErr] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const recInput = useRef<HTMLInputElement>(null);

  const digits = mobile.replace(/\D/g, "");
  const mobileOk = digits.length === 10 || (digits.length === 12 && digits.startsWith("91"));

  // ---------- Bank: demo Account Aggregator connection ----------
  const finishDemoConnect = () => {
    const sample = buildSample(owner || "Karthik", business || "Karthik Textiles");
    const shared = found.filter((a) => share.includes(a.id));
    const txns = sample.bank.filter((b) => share.includes(b.sourceId ?? "hdfc"));
    setBankTxns(txns);
    setAccounts(shared);
    setBankName(shared[0]?.name ?? "HDFC Current ••4821");
    setBankHow("connected");
    setDemoBank(true);
    setBankNote(`Connected ${shared.length} account${shared.length === 1 ? "" : "s"}. ${txns.length} transactions fetched from the sample bank.`);
    setAa(null); setOtp("");
    setStep("records");
  };

  // ---------- Bank: upload a statement ----------
  const onBankFile = async (file: File) => {
    setBankErr(null);
    try {
      const sh = await readFile(file);
      const kind = classify(sh);
      if (kind === "records" || kind === "gateway") { setBankErr(`${file.name} looks like your records, not a bank statement. Add it in the next step.`); return; }
      const m = detectBankMapping(sh.rows);
      const remembered = rememberedFormat(sh.rows[m.headerRow] ?? []);
      const map = remembered ? { ...m, fields: remembered } : m;
      // Column check is a fallback: only shown when Settl can't tell what a column means.
      if (bankMappingComplete(map.fields)) { acceptBank(sh, map); return; }
      setSheet(sh); setMapping(map); setStep("columns");
    } catch (e) {
      setBankErr(e instanceof Error ? e.message : "Settl couldn't read that file.");
    }
  };
  const acceptBank = (sh: Sheet, map: BankMapping) => {
    const { txns, skipped } = buildBank(sh.rows, map, "bank");
    if (!txns.length) { setBankErr("No transactions were found. Check that the right columns are chosen."); setStep("columns"); return; }
    rememberFormat(sh.rows[map.headerRow] ?? [], map.fields);
    setBankTxns(txns);
    setBankName(sh.fileName.replace(/\.(csv|xlsx?|txt)$/i, ""));
    setBankHow("uploaded");
    setDemoBank(false);
    setAccounts([]);
    setBankNote(`Read ${txns.length} transactions from ${sh.fileName}${skipped ? `. Skipped ${skipped} rows without a date or amount (usually totals or blank lines).` : "."}`);
    setStep("records");
  };

  // ---------- Records ----------
  const addRecordFiles = async (list: FileList | File[]) => {
    setRecErr(null);
    for (const file of Array.from(list)) {
      try {
        const sh = await readFile(file);
        const kind = classify(sh);
        if (kind === "gateway") {
          const ps = buildPayouts(sh.rows, `gw-${files.length}-${file.name}`, file.name);
          if (!ps) throw new Error(`Settl couldn't read the payouts in ${file.name}.`);
          setPayouts((p) => [...p, ...ps]);
          setPayoutSources((s) => [...s, { id: ps[0].sourceId, kind: "gateway", name: `${ps[0].gateway} settlement report`, short: ps[0].gateway === "Razorpay" ? "RP" : "CF", how: "uploaded", covers: "" }]);
          const ds = ps.map((p) => p.date).sort();
          setFiles((f) => [...f, { name: file.name, kind: "gateway", count: ps.length, from: ds[0], to: ds[ds.length - 1] }]);
        } else if (kind === "bank") {
          throw new Error(`${file.name} looks like a bank statement. Add bank statements in step 1.`);
        } else {
          const res = buildRecords(sh.rows, `rec-${files.length}`);
          if (!res || !res.entries.length) throw new Error(`Settl couldn't find dates, names and amounts in ${file.name}. Check it has columns like Date, Party and Amount.`);
          setRecords((r) => [...r, ...res.entries]);
          const ds = res.entries.map((e) => e.date).sort();
          setFiles((f) => [...f, { name: file.name, kind: "records", count: res.entries.length, from: ds[0], to: ds[ds.length - 1] }]);
        }
      } catch (e) {
        setRecErr(e instanceof Error ? e.message : `Settl couldn't read ${file.name}.`);
      }
    }
  };
  const addDemoRecords = () => {
    const s = buildSample(owner || "Karthik", business || "Karthik Textiles");
    setRecords(s.records);
    setPayouts(s.payouts);
    setPayoutSources(s.sources.filter((x) => x.kind === "gateway"));
    setFiles([
      { name: "Sales ledger Oct.xlsx", kind: "records", count: s.records.length, from: s.period.from, to: s.period.to },
      { name: "razorpay_settlements_oct.csv", kind: "gateway", count: s.payouts.filter((p) => p.gateway === "Razorpay").length, from: "2026-10-02", to: "2026-11-01" },
      { name: "cashfree_payouts_oct.csv", kind: "gateway", count: s.payouts.filter((p) => p.gateway === "Cashfree").length, from: "2026-10-06", to: "2026-10-31" },
    ]);
  };
  const removeFile = (i: number) => {
    // Simple and predictable: removing a file clears all records and asks for them again.
    void i; setRecords([]); setPayouts([]); setPayoutSources([]); setFiles([]);
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) void addRecordFiles(e.dataTransfer.files); };

  // ---------- Review + score ----------
  const dataset = useMemo(() => bankTxns ? makeDataset({
    owner: owner.trim() || "Karthik", business: business.trim() || "Your business", bankName, bankHow, bank: bankTxns,
    bankAccounts: accounts.length ? accounts.map((a) => ({ id: a.id, name: a.name })) : undefined,
    records, recordsName: files.find((f) => f.kind === "records")?.name, payouts, payoutSources,
  }) : null, [bankTxns, owner, business, bankName, bankHow, accounts, records, files, payouts, payoutSources]);
  const preview = useMemo(() => (dataset && step === "score" ? reconcile(dataset, EMPTY_DECISIONS) : null), [dataset, step]);

  const finish = (to: string) => { if (dataset) startOwn(dataset); nav(to); };
  const useSample = () => { startSample(owner, business); nav("/overview"); };

  const stepNo = step === "bank" || step === "columns" ? 1 : step === "records" ? 2 : step === "review" ? 3 : 4;

  return (
    <div className="ob">
      <div className="demo-banner">Settl is a concept project for a product design portfolio. Your files are read in this browser and never uploaded.</div>
      <header className="ob-top">
        <div className="flexr" style={{ gap: 10 }}><Logo /><b style={{ fontFamily: "var(--font-display)", fontSize: 22, letterSpacing: "-0.03em" }}>settl</b></div>
        <Stepper current={stepNo} />
        {step === "score" ? <button className="btn ghost" type="button" onClick={() => finish("/overview")}>Go to overview</button> : <button className="btn ghost" type="button" onClick={useSample}>Use sample data</button>}
      </header>

      {step === "bank" && (
        <div className="ob-body">
          <div className="ob-main">
            <div className="stack" style={{ gap: 8 }}><h1 className="title">Connect your banks</h1><span className="mut" style={{ fontSize: 16 }}>Safe and secure through India's RBI-approved system. You stay in control.</span></div>
            {/* Portfolio demo: tell visitors they don't need to enter real details. */}
            <div className="demo-note" role="note"><Icon name="info" size={16} /><span><b>This is a demo.</b> Use any name and any 10-digit number. Nothing is checked or sent anywhere.</span></div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <div className="field"><label className="label" htmlFor="ob-owner">What should we call you?</label><input id="ob-owner" className="input" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Karthik" autoComplete="given-name" /></div>
              <div className="field"><label className="label" htmlFor="ob-biz">Business name <span style={{ fontWeight: 400 }}>(optional)</span></label><input id="ob-biz" className="input" value={business} onChange={(e) => setBusiness(e.target.value)} placeholder="Karthik Textiles" autoComplete="organization" /></div>
            </div>
            <div className="stack" style={{ gap: 10 }} role="group" aria-label="Choose your banks">
              <span className="label">Choose your banks</span>
              <div className="banks">
                {BANKS.map(([s, n]) => {
                  const on = banks.includes(n);
                  return (
                    <button key={n} type="button" className="bank" aria-pressed={on} onClick={() => toggleBank(n)}>
                      <span className="bl">{s}</span>{n}{on && <span className="tick"><Icon name="check" size={12} /></span>}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <div className="field"><label className="label" htmlFor="ob-mobile">Mobile number linked to your bank</label><input id="ob-mobile" className="input" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="98765 43210" autoComplete="tel-national" /></div>
              <div className="field"><label className="label" htmlFor="ob-months">Fetch transactions from</label><select id="ob-months" className="select" defaultValue="6"><option value="1">Last month</option><option value="3">Last 3 months</option><option value="6">Last 6 months</option></select></div>
            </div>
            {mobile && !mobileOk && <span className="err">Enter the 10-digit mobile number linked to your bank.</span>}
            <button className="btn pri lg" type="button" disabled={!mobileOk} onClick={() => setAa("otp")}>Connect your banks</button>
            <div className="or"><span />or<span /></div>
            <div className="between" style={{ flexWrap: "wrap" }}>
              <span className="mut">Bank not on Account Aggregator, or prefer files?</span>
              <button className="btn sec" type="button" onClick={() => bankInput.current?.click()}><Icon name="upload" size={16} />Upload a statement instead</button>
              <input ref={bankInput} type="file" accept=".csv,.xlsx,.xls,.pdf" className="sr-only" aria-label="Bank statement file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onBankFile(f); e.target.value = ""; }} />
            </div>
            {bankErr && <span className="err" role="alert">{bankErr}</span>}
          </div>
          <div className="ob-side">
            <div className="card" style={{ gap: 18, padding: 24 }}>
              <h2 className="h3">What happens next</h2>
              <div className="stepcard"><i>1</i><span className="mut">You get an OTP from your Account Aggregator app.</span></div>
              <div className="stepcard"><i>2</i><span className="mut">You approve which accounts and months Settl can read.</span></div>
              <div className="stepcard"><i>3</i><span className="mut">Transactions appear in Settl and sync every day.</span></div>
            </div>
            <div className="card" style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <span className="spark" style={{ background: "var(--primary-tint)", color: "var(--primary)" }}><Icon name="lock" size={20} /></span>
              <span className="small">Settl never sees your banking password. Everything stays in this browser.</span>
            </div>
            <span className="pill p-neutral" style={{ alignSelf: "flex-start" }}>Demo connects to a sample bank</span>
            <div className="card" style={{ gap: 8 }}>
              <span className="small" style={{ fontWeight: 700 }}>No statement handy?</span>
              <span className="mut small">Download example files and upload them to try the file path.</span>
              <div className="flexr">
                <button className="btn ghost sm" type="button" style={{ padding: 0 }} onClick={() => downloadText("example-bank-statement.csv", sampleBankCsv())}>Bank statement</button>
                <button className="btn ghost sm" type="button" style={{ padding: "0 8px" }} onClick={() => downloadText("example-sales-ledger.csv", sampleRecordsCsv())}>Ledger</button>
                <button className="btn ghost sm" type="button" style={{ padding: 0 }} onClick={() => downloadText("example-razorpay-settlements.csv", sampleRazorpayCsv())}>Razorpay report</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {step === "columns" && sheet && mapping && (() => {
        const headers = sheet.rows[mapping.headerRow] ?? [];
        const sample = sheet.rows.slice(mapping.headerRow + 1, mapping.headerRow + 6);
        const known = mapping.fields.filter((f) => f && f !== "ignore").length;
        const complete = bankMappingComplete(mapping.fields);
        return (
          <div className="ob-body" style={{ flexDirection: "column", gap: 24, padding: "40px 72px" }}>
            <div className="between" style={{ flexWrap: "wrap" }}>
              <div className="stack" style={{ gap: 8 }}><h1 className="title">Check your columns</h1><span className="mut" style={{ fontSize: 16 }}>We read <b style={{ color: "var(--fg)" }}>{sheet.fileName}</b> and recognised {known} of {headers.length} columns. Choose what each column means.</span></div>
              <button className="btn sec" type="button" onClick={() => { setStep("bank"); setSheet(null); }}>Choose another file</button>
            </div>
            <div className="card" style={{ padding: "22px 22px 6px", overflowX: "auto" }}>
              <div className="row" style={{ gap: 14, minWidth: headers.length * 150 }}>
                {headers.map((h, ci) => {
                  const f = mapping.fields[ci];
                  return (
                    <div key={ci} className={"mapcol" + (f ? "" : " need")}>
                      <div className="head">
                        <span className="mut small" title={h}>{h || `Column ${ci + 1}`}</span>
                        <select className="select" aria-label={`Meaning of column ${h || ci + 1}`} value={f ?? ""} onChange={(e) => { const v = (e.target.value || null) as BankField | null; setMapping({ ...mapping, fields: mapping.fields.map((x, j) => (j === ci ? v : x)) }); }}>
                          <option value="">Choose…</option>
                          {(Object.keys(BANK_FIELD_LABEL) as BankField[]).map((k) => <option key={k} value={k}>{BANK_FIELD_LABEL[k]}</option>)}
                        </select>
                        {f ? <span className="pill p-matched" style={{ alignSelf: "flex-start" }}><Icon name="check" size={12} />{f === "ignore" ? "Ignored" : "Set"}</span> : <span className="pill p-pending" style={{ alignSelf: "flex-start" }}><Icon name="half" size={12} />Needs you</span>}
                      </div>
                      {sample.map((r, ri) => <div key={ri} className="cell">{r[ci] || "—"}</div>)}
                    </div>
                  );
                })}
              </div>
            </div>
            {!complete && <span className="err">Settl needs a Date, a Description, and either Money out and Money in, or an Amount column.</span>}
            {bankErr && <span className="err" role="alert">{bankErr}</span>}
            <div className="between" style={{ flexWrap: "wrap" }}>
              <div className="flexr mut"><Icon name="check" size={16} />Settl remembers this format, so you won't see this screen again for this bank.</div>
              <button className="btn pri lg" type="button" disabled={!complete} onClick={() => acceptBank(sheet, mapping)}>Looks right, continue</button>
            </div>
          </div>
        );
      })()}

      {step === "records" && (
        <div className="ob-body">
          <div className="ob-main">
            <div className="stack" style={{ gap: 8 }}><h1 className="title">Add your records</h1><span className="mut" style={{ fontSize: 16 }}>Invoices, bills, sales ledger or gateway reports. Settl compares them with your bank to find what's matched and what's missing.</span></div>
            {bankNote && <div className="flexr small" style={{ color: "var(--matched)" }}><Icon name="check" size={16} />{bankNote}</div>}
            {demoBank && files.length === 0 && (
              <div className="ai-note" style={{ borderColor: "var(--field)", alignItems: "center" }}>
                <span className="small g">You connected the sample bank. Add the matching sample records to see Settl's matching in action.</span>
                <button className="btn pri sm" type="button" onClick={addDemoRecords}>Add sample records</button>
              </div>
            )}
            <div className={"drop" + (over ? " over" : "")} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
              <span className="spark"><Icon name="upload" size={24} /></span>
              <b style={{ fontSize: 16 }}>Drop your records here</b>
              <span className="mut">Excel or CSV exports from Tally, Zoho, Vyapar, your own spreadsheet, or a Razorpay or Cashfree report</span>
              <button className="btn sec sm" type="button" onClick={() => recInput.current?.click()}>Choose files</button>
              <input ref={recInput} type="file" multiple accept=".csv,.xlsx,.xls" className="sr-only" aria-label="Record files" onChange={(e) => { if (e.target.files) void addRecordFiles(e.target.files); e.target.value = ""; }} />
            </div>
            {recErr && <span className="err" role="alert">{recErr}</span>}
            {files.map((f, i) => (
              <div className="file" key={f.name + i}>
                <span className="fi"><Icon name="file" size={20} /></span>
                <div className="stack g"><b className="small">{f.name}</b><span className="mut small">{f.kind === "gateway" ? "Gateway report" : "Records"} · {f.count} {f.kind === "gateway" ? "payouts" : "entries"} · {shortDate(f.from)}–{shortDate(f.to)}</span></div>
                <span className="pill p-matched"><Icon name="check" size={12} />Read</span>
                <button className="btn ghost sm" type="button" onClick={() => removeFile(i)}>Remove</button>
              </div>
            ))}
            <div className="between" style={{ marginTop: "auto", flexWrap: "wrap" }}>
              {files.length === 0 ? <button className="btn ghost" type="button" onClick={() => setStep("review")}>Skip for now</button> : <span />}
              <div className="flexr"><button className="btn sec" type="button" onClick={() => setStep("bank")}>Back</button><button className="btn pri lg" type="button" onClick={() => setStep("review")}>Continue</button></div>
            </div>
          </div>
          <div className="ob-side">
            <div className="card" style={{ gap: 12, padding: 22 }}><h2 className="h3">Use Razorpay or Cashfree?</h2><span className="mut">Add the settlement report so Settl can match each payout to its orders and explain the fees.</span></div>
            <div className="card" style={{ gap: 12, padding: 22 }}><h2 className="h3">No records yet?</h2><span className="mut">You can skip this. Settl will show your bank activity until you add them, but nothing can be matched.</span></div>
            <div className="flexr mut small"><Icon name="lock" size={16} />Files are read in this browser and never uploaded.</div>
          </div>
        </div>
      )}

      {step === "review" && dataset && (
        <div className="ob-body" style={{ flexDirection: "column", padding: "40px 160px", gap: 22 }}>
          <div className="stack" style={{ gap: 8 }}><h1 className="title">Ready to match</h1><span className="mut" style={{ fontSize: 16 }}>Check what Settl will compare for {dataset.period.label}. You can add more later.</span></div>
          <div className="card" style={{ padding: "4px 8px" }}>
            <table className="t">
              <thead><tr><th>Source</th><th>Side</th><th>How</th><th>Covers</th><th className="r">Items</th></tr></thead>
              <tbody>
                {dataset.sources.filter((s) => s.kind === "bank").map((s) => (
                  <tr key={s.id}><td><b>{s.name}</b></td><td><span className="pill p-primary">Bank</span></td><td className="mut">{bankHow === "connected" ? "Connected · syncs daily" : "Uploaded"}</td><td>{s.covers}</td><td className="r">{dataset.sources.length > 1 && accounts.length ? bankTxns?.filter((b) => b.sourceId === s.id).length : bankTxns?.length}</td></tr>
                ))}
                {files.map((f) => (
                  <tr key={f.name}><td><b>{f.name}</b></td><td><span className="pill p-neutral">Your records</span></td><td className="mut">Uploaded</td><td style={{ color: f.to < dataset.period.to ? "var(--pending)" : undefined }}>{shortDate(f.from)} – {shortDate(f.to)}</td><td className="r">{f.count}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          {files.length === 0 && <div className="warn-box"><span className="flexr" style={{ flexWrap: "nowrap" }}><Icon name="alert" size={20} />No records added, so Settl can only show your bank activity. Matching needs invoices, bills or a ledger.</span><button className="btn sec sm" type="button" onClick={() => setStep("records")}>Add records</button></div>}
          {files.filter((f) => f.kind === "gateway" && f.to < dataset.period.to).slice(0, 1).map((f) => (
            <div className="warn-box" key={f.name}><span className="flexr" style={{ flexWrap: "nowrap" }}><Icon name="alert" size={20} />{f.name} ends on {shortDate(f.to)}. Payouts after that will show as pending.</span></div>
          ))}
          <div className="between" style={{ marginTop: "auto" }}><button className="btn sec" type="button" onClick={() => setStep("records")}>Back</button><button className="btn pri lg" type="button" onClick={() => setStep("score")}>Match {dataset.period.label}</button></div>
        </div>
      )}

      {step === "score" && preview && dataset && (
        <div className="ob-body score-enter" style={{ flexDirection: "column", alignItems: "center", gap: 32, padding: "48px 160px" }}>
          <div className="row" style={{ gap: 48, alignItems: "center", flexWrap: "wrap", justifyContent: "center" }}>
            <ScoreRing pct={preview.stats.reconciledPct} />
            <div className="stack score-text" style={{ gap: 10, maxWidth: 560 }}>
              <h1 className="title" style={{ fontSize: 38 }}><Counted value={preview.matches.length} delay={350} /> of {preview.stats.totalBank} transactions matched automatically</h1>
              <span className="mut" style={{ fontSize: 16 }}>{records.length || payouts.length ? `${preview.suggestions.length + preview.exceptions.length + preview.onlyInBank.length} need a look, and most take one click.` : "Add your records to start matching. For now you can explore your bank activity."}</span>
            </div>
          </div>
          <div className="row" style={{ width: "100%", flexWrap: "wrap" }}>
            <div className="statcard"><div className="flexr"><span className="dot" style={{ background: "var(--matched)" }} /><span className="label">Matched</span></div><span className="big num"><Counted value={preview.matches.length} delay={450} /></span><span className="mut small">Bank and records agree</span></div>
            <div className="statcard"><div className="flexr"><span className="dot" style={{ background: "var(--primary)" }} /><span className="label">Suggested</span></div><span className="big num"><Counted value={preview.suggestions.length} delay={500} /></span><span className="mut small">Likely matches to confirm</span></div>
            <div className="statcard"><div className="flexr"><span className="dot" style={{ background: "var(--flagged)" }} /><span className="label">Needs attention</span></div><span className="big num"><Counted value={preview.exceptions.length} delay={550} /></span><span className="mut small">{preview.exceptions.length ? inr(preview.exceptions.reduce((t, x) => t + x.amount, 0)) + " at stake" : "Nothing flagged"}</span></div>
            <div className="statcard"><div className="flexr"><span className="dot" style={{ background: "var(--ignored)" }} /><span className="label">Unmatched</span></div><span className="big num"><Counted value={preview.onlyInBank.length} delay={600} /></span><span className="mut small">Nothing to match yet</span></div>
          </div>
          <div className="flexr" style={{ justifyContent: "center" }}>
            {preview.suggestions.length > 0 && <button className="btn pri lg" type="button" onClick={() => finish("/reconcile")}>Review {preview.suggestions.length} suggestions</button>}
            <button className={"btn lg " + (preview.suggestions.length ? "sec" : "pri")} type="button" onClick={() => finish("/overview")}>Go to overview</button>
          </div>
        </div>
      )}

      {aa && (
        <div className="scrim" role="dialog" aria-modal="true" aria-labelledby="aa-title">
          <div className="modal">
            <div className="flexr" style={{ gap: 12 }}><span className="spark" style={{ background: "var(--primary-tint)", color: "var(--primary)" }}><Icon name="lock" size={20} /></span><h2 id="aa-title" className="h3" style={{ fontSize: 20 }}>{aa === "otp" ? "Enter your Account Aggregator OTP" : "Approve sharing with Settl"}</h2></div>
            {aa === "otp" ? (
              <>
                <span className="mut">We sent a 6-digit code to {mobile}. <span className="pill p-neutral" style={{ height: 22 }}>Demo: any 6 digits work</span></span>
                <input className="input" style={{ height: 52, fontSize: 22, letterSpacing: "0.4em", textAlign: "center" }} inputMode="numeric" maxLength={6} aria-label="One-time password" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} autoFocus />
                <div className="between"><button className="btn sec" type="button" onClick={() => { setAa(null); setOtp(""); }}>Cancel</button><button className="btn pri" type="button" disabled={otp.length !== 6} onClick={() => setAa("approve")}>Verify</button></div>
              </>
            ) : (
              <>
                <div className="stack" style={{ gap: 8 }} role="group" aria-labelledby="aa-accts">
                  <span id="aa-accts" className="label">Accounts linked to {mobile} <span className="mut" style={{ fontWeight: 400 }}>· {share.length} of {found.length} selected</span></span>
                  {found.map((a) => {
                    const on = share.includes(a.id);
                    return (
                      <label key={a.id} className={"aa-acc" + (on ? " on" : "")}>
                        <input type="checkbox" checked={on} disabled={on && share.length === 1} onChange={() => setShare((s) => (on ? s.filter((x) => x !== a.id) : [...s, a.id]))} />
                        <span className="bl">{BANKS.find(([, n]) => n === a.bank)?.[0] ?? a.bank.slice(0, 2).toUpperCase()}</span>
                        <span className="stack" style={{ gap: 0 }}><b className="small">{a.bank}</b><span className="mut small">{a.label}</span></span>
                        <span className="aa-box" aria-hidden="true">{on && <Icon name="check" size={12} />}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="card" style={{ background: "var(--raised)", border: 0, gap: 8 }}>
                  <div className="between small"><span className="mut">Data</span><span>Transactions only</span></div>
                  <div className="between small"><span className="mut">Period</span><span>Last 6 months, refreshed daily</span></div>
                  <div className="between small"><span className="mut">Shared with</span><span>Settl, until you revoke</span></div>
                </div>
                <span className="mut small">In the real product this approval happens inside your Account Aggregator app. Here it connects to a sample bank.</span>
                <div className="between"><button className="btn sec" type="button" onClick={() => { setAa(null); setOtp(""); }}>Deny</button><button className="btn pri" type="button" onClick={finishDemoConnect}>Approve {share.length} account{share.length === 1 ? "" : "s"}</button></div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
