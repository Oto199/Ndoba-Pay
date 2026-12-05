import { AnimatePresence, motion } from "framer-motion";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CheckCircle2, ShieldAlert, Info } from "lucide-react";

type Toast = { id: number; tone: "ok" | "err" | "info"; title: string; body?: string };
const Ctx = createContext<(t: Omit<Toast, "id">) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { ...t, id }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4500);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed top-4 right-4 z-[60] flex w-80 flex-col gap-2">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div
              key={t.id} layout
              initial={{ opacity: 0, x: 40, scale: 0.95 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 40, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              className="pointer-events-auto card flex gap-3 bg-raised/95 p-3.5 backdrop-blur"
            >
              <div className={t.tone === "ok" ? "text-vine-400" : t.tone === "err" ? "text-danger" : "text-gold-400"}>
                {t.tone === "ok" ? <CheckCircle2 size={18} /> : t.tone === "err" ? <ShieldAlert size={18} /> : <Info size={18} />}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium">{t.title}</div>
                {t.body && <div className="mt-0.5 text-xs break-words text-muted">{t.body}</div>}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}
