import { TopBar } from "../components/Layout";

// Temporary screen for pages that haven't been built yet.
export function Placeholder({ title }: { title: string }) {
  return (
    <>
      <TopBar title={title} />
      <main className="c">
        <div className="card" style={{ alignItems: "center", padding: 48 }}>
          <h2 className="h3">{title} is coming next</h2>
          <span className="mut">This screen will be built from the approved design.</span>
        </div>
      </main>
    </>
  );
}
