import { Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Logo } from "./Logo";
import { Icon } from "./Icon";
import { useStore } from "../state/store";
import { useAsk } from "./Ask";

const NAV = [
  { to: "/overview", label: "Overview", icon: "home" },
  { to: "/transactions", label: "Transactions", icon: "list" },
  { to: "/reconcile", label: "Reconcile", icon: "swap", quiet: true },
  { to: "/exceptions", label: "Exceptions", icon: "alert" },
  { to: "/sources", label: "Sources", icon: "db" },
  { to: "/reports", label: "Reports", icon: "file" },
];

// Sidebar can collapse to an icon rail. Expanded by default; the choice is remembered.
// Below NARROW px it starts collapsed (and opening it there lasts only for this visit).
const SIDE_KEY = "settl:sidebar";
const NARROW = 1200;
const readPref = () => { try { return localStorage.getItem(SIDE_KEY) === "mini"; } catch { return false; } };

function useSidebar() {
  const [pref, setPref] = useState(readPref);
  const [narrow, setNarrow] = useState(() => window.innerWidth < NARROW);
  const [openNarrow, setOpenNarrow] = useState(false);
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < NARROW);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const mini = narrow ? !openNarrow : pref;
  const toggle = useCallback(() => {
    if (narrow) { setOpenNarrow((o) => !o); return; }
    setPref((p) => { try { localStorage.setItem(SIDE_KEY, p ? "full" : "mini"); } catch { /* private mode: not remembered */ } return !p; });
  }, [narrow]);
  // "[" toggles the sidebar from anywhere, unless the user is typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "[" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
  return { mini, toggle };
}

export function AppLayout() {
  const { data, result, mode, saveError } = useStore();
  const { mini, toggle } = useSidebar();
  const page = useLocation().pathname.split("/")[1] || "overview"; // lets a screen get its own background
  if (mode === "none") return <Navigate to="/start" replace />;
  const counts: Record<string, number> = { "/reconcile": result.suggestions.length, "/exceptions": result.exceptions.length };
  return (
    <div className="stack app-frame" style={{ height: "100%" }}>
      <div className="demo-banner">Settl is a concept project for a product design portfolio. {mode === "sample" ? "Sample data, not affiliated with any company." : "Your files stay in this browser."}</div>
      {saveError && <div className="demo-banner" role="alert" style={{ color: "var(--pending)" }}>{saveError}</div>}
      <div className="shell" style={{ flex: 1 }}>
        <aside className={"side" + (mini ? " mini" : "")} id="sidebar">
          <button type="button" className="side-toggle" onClick={toggle} aria-controls="sidebar" aria-expanded={!mini}
            aria-label={mini ? "Expand sidebar" : "Collapse sidebar"} title={`${mini ? "Expand" : "Collapse"} sidebar  [`}>
            <Icon name={mini ? "right" : "left"} size={14} />
          </button>
          <NavLink to="/overview" className="brand" aria-label="Settl home"><Logo /><b>settl</b></NavLink>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} data-tip={n.label} className={({ isActive }) => "nav" + (isActive ? " active" : "")}>
              <Icon name={n.icon} size={20} />
              <span className="nav-label">{n.label}</span>
              {counts[n.to] > 0 && <span className={"count" + (n.quiet ? " q" : "")}>{counts[n.to]}</span>}
            </NavLink>
          ))}
          <div className="spacer" />
          <NavLink to="/settings" data-tip="Settings" className={({ isActive }) => "nav" + (isActive ? " active" : "")}>
            <Icon name="sliders" size={20} /><span className="nav-label">Settings</span>
          </NavLink>
          <div className="biz" data-tip={data.business.name}>
            <span className="av">{data.business.name.charAt(0)}</span>
            <div><b>{data.business.name}</b><small>Data stays in this browser</small></div>
          </div>
        </aside>
        <div className="col" data-page={page}><Outlet /></div>
      </div>
    </div>
  );
}

export function TopBar({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  const { data } = useStore();
  const { openAsk } = useAsk();
  const nav = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");

  // "/" jumps to search from anywhere, unless the user is already typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="top">
      <div><h1>{title}</h1>{subtitle && <small>{subtitle}</small>}</div>
      <form className="top-search" role="search" onSubmit={(e) => { e.preventDefault(); if (term.trim()) { nav("/transactions", { state: { q: term.trim() } }); setTerm(""); searchRef.current?.blur(); } }}>
        <Icon name="search" size={16} />
        <label htmlFor="top-search" className="sr-only">Search transactions</label>
        <input id="top-search" ref={searchRef} type="search" placeholder="Search a name, amount or UTR…" value={term} onChange={(e) => setTerm(e.target.value)} autoComplete="off" />
        <kbd aria-hidden="true">/</kbd>
      </form>
      <div className="tools">
        {children ?? (
          <>
            <span className="ctl">{data.period.label}</span>
            <button className="btn ai-solid" type="button" onClick={() => openAsk()}><Icon name="spark" size={16} />Settl AI</button>
          </>
        )}
      </div>
    </header>
  );
}
