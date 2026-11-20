import { useCallback, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { TopBar } from "../components/Layout";
import { Icon } from "../components/Icon";
import { Toast } from "../components/Toast";
import type { ToastMsg } from "../components/Toast";
import { useStore } from "../state/store";
import { downloadText } from "../lib/samplefiles";
import { getThemePref, setThemePref } from "../lib/theme";
import type { ThemePref } from "../lib/theme";

export function Settings() {
  const { data, mode, aiScope, revokeAi, updateProfile, exportBackup, importBackup, startOver, resetDecisions } = useStore();
  const nav = useNavigate();
  const [owner, setOwner] = useState(data.business.owner);
  const [biz, setBiz] = useState(data.business.name);
  const [theme, setTheme] = useState<ThemePref>(getThemePref);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const restoreInput = useRef<HTMLInputElement>(null);

  const restore = async (f: File) => {
    try { importBackup(await f.text()); setToast({ text: "Backup restored" }); }
    catch (e) { setToast({ text: e instanceof Error ? e.message : "That file couldn't be restored." }); }
  };

  return (
    <>
      <TopBar title="Settings" subtitle={data.business.name} />
      <main className="c">
        <div className="row" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
          <div className="stack" style={{ flex: "3 1 480px", gap: 16 }}>
            <section className="card" style={{ padding: "22px 24px", gap: 4 }} aria-labelledby="set-data">
              <h2 id="set-data" className="h3">Your data</h2>
              <span className="mut" style={{ marginBottom: 6 }}>Everything in Settl is stored only in this browser on this computer. Nothing is uploaded to Settl's servers.</span>
              <div className="setrow"><div><b>Back up your data</b><span className="mut small">Download a file you can restore on another computer.</span></div><button className="btn sec sm" type="button" onClick={() => { downloadText(`settl-backup-${new Date().toISOString().slice(0, 10)}.json`, exportBackup(), "application/json"); setToast({ text: "Backup downloaded" }); }}><Icon name="download" size={14} />Download backup</button></div>
              <div className="setrow"><div><b>Restore from a backup</b><span className="mut small">Load a backup file you saved earlier. This replaces what's here now.</span></div><button className="btn sec sm" type="button" onClick={() => restoreInput.current?.click()}><Icon name="upload" size={14} />Choose file</button><input ref={restoreInput} type="file" accept=".json,application/json" className="sr-only" aria-label="Backup file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void restore(f); e.target.value = ""; }} /></div>
              {mode === "sample" && <div className="setrow"><div><b>Reset the demo</b><span className="mut small">Undo every match, fix and note, and start the sample month again.</span></div><button className="btn sec sm" type="button" onClick={() => { resetDecisions(); setToast({ text: "Demo reset" }); }}>Reset demo</button></div>}
              <div className="setrow">
                <div><b>Delete all data</b><span className="mut small">Removes statements, matches and notes from this browser. This can't be undone, so download a backup first if you need one.</span></div>
                {!confirmDelete
                  ? <button className="btn danger sm" type="button" onClick={() => setConfirmDelete(true)}>Delete</button>
                  : <div className="flexr" style={{ flexWrap: "nowrap" }}><button className="btn sec sm" type="button" onClick={() => setConfirmDelete(false)}>Cancel</button><button className="btn danger sm" type="button" onClick={() => { startOver(); nav("/start"); }}>Delete everything</button></div>}
              </div>
            </section>

            <section className="card" style={{ padding: "22px 24px", gap: 14 }} aria-labelledby="set-biz">
              <h2 id="set-biz" className="h3">Business</h2>
              <div className="row" style={{ flexWrap: "wrap" }}>
                <div className="field"><label className="label" htmlFor="set-owner">Your name</label><input id="set-owner" className="input" value={owner} onChange={(e) => setOwner(e.target.value)} /></div>
                <div className="field"><label className="label" htmlFor="set-bizname">Business name</label><input id="set-bizname" className="input" value={biz} onChange={(e) => setBiz(e.target.value)} /></div>
              </div>
              <button className="btn pri sm" type="button" style={{ alignSelf: "flex-start" }} disabled={!owner.trim() || (owner === data.business.owner && biz === data.business.name)} onClick={() => { updateProfile(owner.trim(), biz.trim() || "Your business"); setToast({ text: "Saved" }); }}>Save changes</button>
            </section>
          </div>

          <div className="stack" style={{ flex: "2 1 320px", gap: 16 }}>
            <section className="card" style={{ borderColor: "var(--ai-line)", padding: "22px 24px" }} aria-labelledby="set-ai">
              <div className="flexr" style={{ color: "var(--ai)" }}><Icon name="spark" size={18} /><h2 id="set-ai" className="h3" style={{ color: "var(--fg)" }}>Settl AI access</h2></div>
              <span className="mut">{aiScope === "none" ? "Settl AI can't read your transactions. It will ask the next time you ask a question." : <>Settl AI can read your transactions <b style={{ color: "var(--fg)" }}>{aiScope === "always" ? `always, for ${data.business.name}` : "for this session"}</b>.</>}</span>
              {aiScope !== "none" && <button className="btn danger sm" type="button" style={{ alignSelf: "flex-start" }} onClick={() => { revokeAi(); setToast({ text: "Settl AI access revoked" }); }}>Revoke access</button>}
            </section>

            <section className="card" style={{ padding: "22px 24px" }} aria-labelledby="set-look">
              <h2 id="set-look" className="h3">Appearance</h2>
              <div className="seg" role="group" aria-label="Theme">
                {([["dark", "Dark"], ["light", "Light"], ["system", "Match system"]] as [ThemePref, string][]).map(([v, l]) => (
                  <button key={v} type="button" aria-pressed={theme === v} onClick={() => { setTheme(v); setThemePref(v); }}>{l}</button>
                ))}
              </div>
            </section>

            <section className="card" style={{ padding: "22px 24px", gap: 8 }} aria-labelledby="set-src">
              <h2 id="set-src" className="h3">Connected sources</h2>
              {data.sources.map((s) => (
                <div className="between small" key={s.id}><span>{s.name}</span><span className="mut">{s.how === "connected" ? "Syncs daily" : "Uploaded"}</span></div>
              ))}
              <button className="btn ghost sm" type="button" style={{ alignSelf: "flex-start", padding: 0 }} onClick={() => nav("/sources")}>Manage sources</button>
            </section>
          </div>
        </div>
      </main>
      <Toast msg={toast} onClose={closeToast} />
    </>
  );
}
