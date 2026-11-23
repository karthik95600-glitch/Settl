import { TopBar } from "../components/Layout";
import { Icon } from "../components/Icon";
import { useStore } from "../state/store";
import { daysBetween, shortDate } from "../lib/format";

// Shows each source and which days of the period it covers. A dashed amber block is a gap.
export function Sources() {
  const { data } = useStore();
  const span = daysBetween(data.period.from, data.period.to) + 1;

  const sources = data.sources.map((s) => {
    let dates: string[] = [];
    let count = 0, unit = "";
    if (s.kind === "bank") { dates = data.bank.filter((b) => b.sourceId === s.id).map((b) => b.date); count = dates.length; unit = "transactions"; }
    if (s.kind === "records") { dates = data.records.map((r) => r.date); count = dates.length; unit = "entries"; }
    if (s.kind === "gateway") { const ps = data.payouts.filter((p) => p.sourceId === s.id); dates = ps.map((p) => p.date); count = ps.length; unit = "payouts"; }
    dates.sort();
    const first = data.period.from;
    const last = dates[dates.length - 1] ?? first;
    const coveredTo = Math.min(span, daysBetween(first, last) + 1);
    const gapDays = span - coveredTo;
    return { s, count, unit, last, coveredPct: (coveredTo / span) * 100, gapDays };
  });

  return (
    <>
      <TopBar title="Sources" subtitle={`${data.sources.length} sources · ${data.period.label}`}>
        {/* Shown at full strength for the design; adding a source isn't built in this concept yet. */}
        <button className="btn ink" type="button"><Icon name="plus" size={16} />Add source</button>
      </TopBar>
      <main className="c">
        <span className="mut">Each bar shows which days of {data.period.label} a source covers. A dashed amber end means days are missing.</span>
        {/* A grid, not a wrapping row, so a card left alone on the last line keeps the same width. */}
        <div className="src-grid">
          {sources.map(({ s, count, unit, last, coveredPct, gapDays }) => (
            <div className="src" key={s.id}>
              <div className="flexr" style={{ flexWrap: "nowrap", gap: 12 }}>
                <span className="bl">{s.short}</span>
                <div className="stack"><b className="small">{s.name}</b><span className="mut small">{s.kind === "bank" ? "Bank" : s.kind === "gateway" ? "Gateway" : "Your records"} · {s.how === "connected" ? "connected, syncs daily" : "uploaded"}</span></div>
              </div>
              <div className="cover" aria-label={`Covers ${Math.round(coveredPct)}% of the period`}>
                <span style={{ left: 0, width: `${coveredPct}%` }} />
                {gapDays > 0 && <span className="gap" style={{ left: `${coveredPct}%`, right: 0 }} />}
              </div>
              <div className="between small"><span className="mut">{shortDate(data.period.from)}</span><span className="mut">{shortDate(data.period.to)}</span></div>
              <div className="between small">
                <span style={{ fontWeight: 600, color: gapDays > 0 ? "var(--matched)" : "var(--muted)" }}>{gapDays > 0 ? `Ends ${shortDate(last)} · ${gapDays} day${gapDays === 1 ? "" : "s"} missing` : "Covers the whole period"}</span>
                <span className="mut">{count} {unit}</span>
              </div>
              <button className={"btn sm " + (gapDays > 0 ? "src-cta" : "sec")} type="button" style={{ alignSelf: "flex-start" }} disabled={s.how === "uploaded" && gapDays === 0}>
                {s.how === "connected" ? "Manage connection" : gapDays > 0 ? "Upload newer report" : "Up to date"}
              </button>
            </div>
          ))}
        </div>
        <div className="card" style={{ padding: "4px 8px" }}>
          <table className="t">
            <thead><tr><th>Activity</th><th>Source</th><th className="r">Rows</th><th className="r">New</th><th className="r">Already in Settl</th><th className="r">When</th></tr></thead>
            <tbody>
              <tr><td>Daily sync</td><td>HDFC ••4821</td><td className="r">14</td><td className="r">14</td><td className="r">0</td><td className="r mut">Today, 9:12</td></tr>
              <tr><td>Sales ledger Oct.xlsx</td><td>Your records</td><td className="r">{data.records.length}</td><td className="r">{data.records.length}</td><td className="r">0</td><td className="r mut">Today, 9:13</td></tr>
              <tr><td>settlements_oct.csv</td><td>Razorpay</td><td className="r">{data.payouts.filter((p) => p.gateway === "Razorpay").length}</td><td className="r">{data.payouts.filter((p) => p.gateway === "Razorpay").length}</td><td className="r">0</td><td className="r mut">Today, 9:14</td></tr>
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}
