export interface Money { amount: number; currency: "GEL" | "NUSD" }

export const fmtMoney = (m?: Money | null) =>
  !m ? "—" : m.currency === "GEL" ? `${(m.amount / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₾` : `$${(m.amount / 100).toFixed(2)} nUSD`;
export const gel = (tetri: number) => `${(tetri / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })} ₾`;

export const timeAgo = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return `${Math.floor(s)} წმ წინ`;
  if (s < 3600) return `${Math.floor(s / 60)} წთ წინ`;
  if (s < 86400) return `${Math.floor(s / 3600)} სთ წინ`;
  return new Date(iso).toLocaleDateString("ka-GE");
};
export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const short = (h?: string, n = 8) => (h ? `${h.slice(0, n)}…` : "—");

export const CATEGORIES: Record<string, { ka: string; emoji: string }> = {
  audio: { ka: "აუდიო", emoji: "🎧" },
  wearables: { ka: "ჭკვიანი საათები", emoji: "⌚" },
  electronics: { ka: "ელექტრონიკა", emoji: "💻" },
  books: { ka: "წიგნები", emoji: "📚" },
  stationery: { ka: "საკანცელარიო", emoji: "📓" },
  outdoor: { ka: "ლაშქრობა", emoji: "🏔️" },
  gift_cards: { ka: "სასაჩუქრე ბარათები", emoji: "🎁" },
};

export const ORDER_STEPS = [
  { id: "paid", ka: "გადახდილი" },
  { id: "shipped", ka: "გაგზავნილი" },
  { id: "out_for_delivery", ka: "კურიერთან" },
  { id: "delivered", ka: "მიწოდებული" },
];
