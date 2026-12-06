import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Bot, FileSignature, Fingerprint, Gavel, Receipt, ShieldCheck, Store, BellRing } from "lucide-react";
import { SVC, usePoll } from "./lib/api.ts";
import { deviceKey, fingerprint } from "./lib/keys.ts";
import { Badge, Borjgali, OrnamentBand, spring } from "./components/ui.tsx";
import { ApprovalSheet } from "./components/ApprovalSheet.tsx";
import AgentPage from "./pages/AgentPage.tsx";
import MandatesPage from "./pages/MandatesPage.tsx";
import ApprovalsPage from "./pages/ApprovalsPage.tsx";
import FirewallPage from "./pages/FirewallPage.tsx";
import OrdersPage from "./pages/OrdersPage.tsx";
import CasesPage from "./pages/CasesPage.tsx";
import ShopsPage from "./pages/ShopsPage.tsx";

export type Page = "agent" | "mandates" | "approvals" | "firewall" | "orders" | "cases" | "shops";
const PAGES: Page[] = ["agent", "mandates", "approvals", "firewall", "orders", "cases", "shops"];
const fromHash = (): Page => { const h = location.hash.replace(/^#\/?/, "") as Page; return PAGES.includes(h) ? h : "agent"; };

interface AppState {
  page: Page; go: (p: Page) => void;
  mandateId: string | null; setMandateId: (id: string | null) => void;
  mandates: any[]; refreshMandates: () => void;
  pending: any[]; refreshApprovals: () => void;
  info?: { brain: "deepseek" | "claude" | "dev"; model: string | null };
}
const Ctx = createContext<AppState>(null!);
export const useApp = () => useContext(Ctx);

const NAV: { id: Page; ka: string; en: string; icon: typeof Bot }[] = [
  { id: "agent", ka: "აგენტი", en: "Agent", icon: Bot },
  { id: "mandates", ka: "მანდატები", en: "Mandates", icon: FileSignature },
  { id: "approvals", ka: "დადასტურება", en: "Approvals", icon: BellRing },
  { id: "firewall", ka: "Firewall & აუდიტი", en: "Firewall", icon: ShieldCheck },
  { id: "orders", ka: "გადახდები", en: "Payments", icon: Receipt },
  { id: "cases", ka: "დავები", en: "Disputes", icon: Gavel },
  { id: "shops", ka: "მაღაზიები", en: "Merchants (MCP)", icon: Store },
];

export default function App() {
  const [page, setPage] = useState<Page>(fromHash);
  const [mandateId, setMandateIdState] = useState<string | null>(() => localStorage.getItem("ndoba.mandate"));
  const [fp, setFp] = useState("");
  const mandates = usePoll<any[]>(`${SVC.firewall}/mandates`, 4000, []);
  const approvals = usePoll<any[]>(`${SVC.firewall}/approvals?status=pending`, 1200, []);
  const info = usePoll<any>(`${SVC.agent}/info`, 15000);
  const rails = usePoll<any>(`${SVC.payments}/rails`, 15000);
  const stats = usePoll<any>(`${SVC.firewall}/stats`, 3000);

  const [myX, setMyX] = useState("");
  useEffect(() => { fingerprint().then(setFp); deviceKey().then((k) => setMyX(k.pub.x!)); }, []);
  useEffect(() => { location.hash = page; }, [page]);
  useEffect(() => { const on = () => setPage(fromHash()); addEventListener("hashchange", on); return () => removeEventListener("hashchange", on); }, []);
  const setMandateId = (id: string | null) => { setMandateIdState(id); id ? localStorage.setItem("ndoba.mandate", id) : localStorage.removeItem("ndoba.mandate"); };
  // Fall back to the newest active mandate
  useEffect(() => {
    const ms = mandates.data ?? [];
    if (!myX) return;
    const usable = (m: any) => m.status === "active" && !m.expired && m.publicKeyJwk?.x === myX;
    const cur = ms.find((m) => m.id === mandateId);
    if (!cur || !usable(cur)) {
      const a = ms.find(usable);
      setMandateId(a ? a.id : null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mandates.data, myX]);

  // Only approvals this device can sign (mandates created by scripts use other keys)
  const mine = new Set((mandates.data ?? []).filter((m) => m.publicKeyJwk?.x === myX).map((m) => m.id));
  const pending = (approvals.data ?? []).filter((a) => mine.has(a.mandateId));
  const value = useMemo<AppState>(() => ({
    page, go: setPage, mandateId, setMandateId,
    mandates: mandates.data ?? [], refreshMandates: mandates.refresh,
    pending, refreshApprovals: approvals.refresh, info: info.data,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [page, mandateId, mandates.data, pending, info.data]);
  const offline = mandates.error && !mandates.data?.length;

  return (
    <Ctx.Provider value={value}>
      <div className="app-bg grain flex h-full">
        {/* Sidebar */}
        <aside className="relative flex w-[76px] shrink-0 flex-col lg:w-64 border-r border-line bg-night/60 backdrop-blur-xl">
          <div className="flex items-center gap-3 px-5 pt-6 pb-5">
            <div className="grid size-11 place-items-center rounded-2xl bg-gradient-to-br from-wine-500 to-wine-900 text-gold-200 shadow-[0_10px_30px_-10px_var(--color-wine-500)]">
              <Borjgali size={26} busy={false} />
            </div>
            <div className="hidden lg:block">
              <div className="ka-serif text-xl leading-none font-bold"><span className="gold-text">ნდობა</span></div>
              <div className="mt-1 text-[11px] tracking-[0.18em] text-muted uppercase">Ndoba Pay</div>
            </div>
          </div>
          <OrnamentBand className="text-gold-500/25" />
          <LayoutGroup>
            <nav className="mt-3 flex flex-col gap-1 px-3">
              {NAV.map((n) => {
                const active = page === n.id;
                const Icon = n.icon;
                return (
                  <button key={n.id} onClick={() => setPage(n.id)} className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${active ? "text-cream" : "text-muted hover:text-cream"}`}>
                    {active && <motion.span layoutId="nav-pill" transition={spring} className="absolute inset-0 rounded-xl bg-gradient-to-r from-wine-500/25 to-wine-500/5 ring-1 ring-wine-400/25 ring-inset" />}
                    {active && <motion.span layoutId="nav-bar" transition={spring} className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-gold-400" />}
                    <Icon size={17} className="relative" />
                    <span className="relative hidden flex-1 lg:block">
                      <span className="block leading-tight">{n.ka}</span>
                      <span className="block text-[10px] tracking-wide text-faint">{n.en}</span>
                    </span>
                    {n.id === "approvals" && pending.length > 0 && (
                      <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="relative grid size-5 place-items-center rounded-full bg-gold-500 text-[11px] font-bold text-ink">{pending.length}</motion.span>
                    )}
                  </button>
                );
              })}
            </nav>
          </LayoutGroup>

          <div className="mt-auto space-y-3 p-4">
            <div className="card hidden p-3.5 lg:block">
              <div className="mb-2 text-[10px] font-semibold tracking-[0.18em] text-faint uppercase">სისტემა · System</div>
              <div className="flex flex-col gap-1.5 text-xs">
                <Row label="აგენტი">{info.data?.brain === "deepseek" ? <Badge tone="vine">DeepSeek · {info.data.model}</Badge> : info.data?.brain === "claude" ? <Badge tone="vine">Claude · {info.data.model}</Badge> : <Badge tone="clay">DEV MODE</Badge>}</Row>
                <Row label="TBC">{rails.data?.tbc?.real ? <Badge tone="vine">Sandbox</Badge> : <Badge tone="muted">Mock TPay</Badge>}</Row>
                <Row label="Solana">{rails.data?.solana?.real ? <Badge tone="vine">Devnet</Badge> : <Badge tone="muted">Simulated</Badge>}</Row>
                <Row label="აუდიტი">{stats.data?.audit ? (stats.data.audit.valid ? <Badge tone="vine">✓ {stats.data.audit.length}</Badge> : <Badge tone="danger" pulse>ჯაჭვი გაწყდა</Badge>) : <Badge>…</Badge>}</Row>
              </div>
            </div>
            <div className="hidden items-center gap-2 px-1 text-[11px] text-faint lg:flex" title="Device key fingerprint (ECDSA P-256). Signs your mandates and approvals.">
              <Fingerprint size={14} className="text-gold-500/70" /> <span className="num">{fp || "…"}</span>
            </div>
          </div>
        </aside>

        {/* Main */}
        <main className="relative min-w-0 flex-1 overflow-y-auto">
          {offline && (
            <div className="sticky top-0 z-30 bg-danger/15 px-6 py-2 text-xs text-danger backdrop-blur">
              სერვისები მიუწვდომელია — გაუშვით <code className="font-mono">npm run dev</code>
            </div>
          )}
          <AnimatePresence mode="wait">
            <motion.div
              key={page}
              initial={{ opacity: 0, y: 14, scale: 0.995 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="mx-auto max-w-[1400px] px-4 py-6 md:px-8 md:py-8"
            >
              {page === "agent" && <AgentPage />}
              {page === "mandates" && <MandatesPage />}
              {page === "approvals" && <ApprovalsPage />}
              {page === "firewall" && <FirewallPage />}
              {page === "orders" && <OrdersPage />}
              {page === "cases" && <CasesPage />}
              {page === "shops" && <ShopsPage />}
            </motion.div>
          </AnimatePresence>
        </main>
        {page !== "approvals" && <ApprovalSheet />}
      </div>
    </Ctx.Provider>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-2"><span className="text-muted">{label}</span>{children}</div>;
}
