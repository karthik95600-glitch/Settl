import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./components/Layout";
import { Overview } from "./pages/Overview";
import { StoreProvider, useStore } from "./state/store";
import { Reconcile } from "./pages/Reconcile";
import { Exceptions } from "./pages/Exceptions";
import { Transactions } from "./pages/Transactions";
import { Sources } from "./pages/Sources";
import { Close } from "./pages/Close";
import { Onboarding } from "./pages/Onboarding";
import { Settings } from "./pages/Settings";
import { AskProvider } from "./components/Ask";

function Home() {
  const { mode } = useStore();
  return <Navigate to={mode === "none" ? "/start" : "/overview"} replace />;
}

// Hash routing (#/overview) works on any free static host without server setup.
export function App() {
  return (
    <StoreProvider>
      <HashRouter>
        <AskProvider>
        <Routes>
          <Route path="/start" element={<Onboarding />} />
          <Route element={<AppLayout />}>
            <Route path="/overview" element={<Overview />} />
            <Route path="/transactions" element={<Transactions />} />
            <Route path="/reconcile" element={<Reconcile />} />
            <Route path="/exceptions" element={<Exceptions />} />
            <Route path="/sources" element={<Sources />} />
            <Route path="/reports" element={<Close />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Home />} />
        </Routes>
        </AskProvider>
      </HashRouter>
    </StoreProvider>
  );
}
