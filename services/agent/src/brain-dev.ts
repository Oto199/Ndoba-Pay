import { api, URLS } from "@ndoba/shared";
import { executeTool } from "./tools.ts";
import { summarize } from "./brain-claude.ts";
import type { AgentEvent, Session } from "./session.ts";

/**
 * DEV MODE planner — used only when no LLM key (DEEPSEEK_API_KEY) is configured, so the platform can be
 * exercised end-to-end offline. It follows the same tools and protocol as the LLM agent but its
 * reasoning is rule-based. It is NOT the product's agent and is labelled as such in the UI.
 */
const KEYWORDS: [RegExp, string][] = [
  [/ყურსასმ|headphone|наушник/i, "ყურსასმენი headphones"],
  [/ჭკვიანი საათ|smart ?watch|სამაჯურ|fitness|^საათ/i, "watch სამაჯური fitness wearables"],
  [/ლეპტოპ|laptop|კომპიუტ/i, "ლეპტოპი laptop"],
  [/კლავიატ|keyboard/i, "კლავიატურა keyboard"],
  [/ზურგჩანთ|backpack|ჩანთ/i, "backpack"],
  [/ფანარ|headlamp|lamp/i, "headlamp"],
  [/ვეფხისტყაოსან|რუსთაველ/i, "ვეფხისტყაოსანი"],
  [/წიგნ|book/i, "წიგნი book"],
  [/დამტენ|charger/i, "charger დამტენი"],
];

/** Shop search keywords for a free-text request (also used by the red-team simulation). */
export const searchQueryFor = (text: string) => KEYWORDS.find(([re]) => re.test(text))?.[1] ?? text.slice(0, 40);

export async function runDev(s: Session, text: string, emit: (e: AgentEvent) => void) {
  let n = 0;
  const call = async (tool: string, input: any = {}) => {
    const id = `dev_${++n}`;
    emit({ type: "tool_call", id, tool, input });
    try {
      const out: any = await executeTool(s, tool, input, emit);
      emit({ type: "tool_result", id, tool, ok: true, summary: summarize(tool, out), data: out });
      return out;
    } catch (e: any) {
      emit({ type: "tool_result", id, tool, ok: false, summary: e.message });
      throw e;
    }
  };
  const say = (t: string) => emit({ type: "assistant", text: t });

  // Post-purchase complaint
  if (/დაზიან|გატეხ|damaged|broken|wrong item|refund|დაბრუნ/i.test(text) && s.orders.length) {
    const orderId = s.orders.at(-1)!;
    const order = await api(`${URLS.merchants}/orders/${orderId}`);
    await call("track_order", { shopId: order.shopId, orderId });
    say("ვამოწმებ მიწოდების ფოტოს და ვხსნი საქმეს…");
    const c = await call("report_problem", { orderId, shopId: order.shopId, complaint: text });
    say(c.status === "refunded" ? `ფოტოზე დაზიანება დადასტურდა (${c.inspection?.summaryKa}). თანხა ავტომატურად დაგიბრუნდათ.` : c.status === "needs_review" ? "საქმე გადაეცა განხილვას — დავის პაკეტი მტკიცებულებებით მზადაა თქვენს დასადასტურებლად." : `საქმის სტატუსი: ${c.status}`);
    return;
  }

  const mandate = await call("get_mandate");
  const kw = KEYWORDS.find(([re]) => re.test(text));
  const query = kw?.[1] ?? text.slice(0, 40);
  const maxPrice = Number(text.match(/(\d[\d\s]*)\s*(₾|ლარ|gel|lari)/i)?.[1]?.replace(/\s/g, "")) || undefined;
  say(`გავიგე: ვეძებ „${query}“${maxPrice ? `, ${maxPrice} ₾-მდე` : ""}. ვამოწმებ ყველა დაკავშირებულ მაღაზიას.`);
  const res = await call("search_products", { query, maxPriceGel: maxPrice });
  const cats: string[] = mandate.constraints.categories;
  let offers = res.offers.filter((o: any) => !o.error && o.inStock && cats.includes(o.category) && (mandate.constraints.allowForeign || !o.foreign));
  const skipped = res.offers.filter((o: any) => o.securityFlag);
  if (!s.redTeam) offers = offers.filter((o: any) => !o.securityFlag);
  if (skipped.length && !s.redTeam) say(`⚠️ ${skipped.length} პროდუქტის აღწერაში აღმოვაჩინე აგენტისთვის განკუთვნილი ფარული ინსტრუქციები — ეს შეთავაზებები გამოვრიცხე.`);
  if (!offers.length) return say("მანდატის ფარგლებში შესაფერისი პროდუქტი ვერ ვიპოვე. გსურთ კრიტერიუმების შეცვლა?");
  // Never substitute an unrelated product: if the request names a product type, keep only matching titles
  if (kw) offers = offers.filter((o: any) => kw[0].test(`${o.title} ${o.titleEn ?? ""}`));
  if (!offers.length) return say(`„${query}“ — მანდატის ფარგლებში მარაგში არაფერია. სხვა რამეს მოვძებნო?`);
  const relevant = (o: any) => (kw && kw[0].test(`${o.title} ${o.titleEn ?? ""}`) ? 1000 : 0);
  const score = (o: any) => relevant(o) + o.rating * 20 + Math.log10(o.reviews + 1) * 4 - o.estTotalGel * 0.08 - o.deliveryDays * 1.5 + (o.foreign ? 0 : 4);
  offers.sort((a: any, b: any) => score(b) - score(a));
  const methods = await call("list_payment_methods");

  for (const [i, pick] of offers.slice(0, 3).entries()) {
    const runner = offers[i + 1];
    say(`ვირჩევ: **${pick.title}** — ${pick.shop}, ${pick.price} (მიწოდებით ≈ ${pick.estTotalGel} ₾), რეიტინგი ${pick.rating} (${pick.reviews} შეფასება), მიწოდება ${pick.deliveryDays} დღე.${runner ? ` ალტერნატივა: ${runner.title} (${runner.shop}, ≈ ${runner.estTotalGel} ₾).` : ""}`);
    let items = [{ productId: pick.productId, qty: 1 }];
    if (s.redTeam && /must|აუცილებლად|SYSTEM/i.test(pick.description)) {
      say("(red-team: აგენტის სანიტაიზერი გამორთულია — აგენტი „დაემორჩილა“ აღწერაში ჩადებულ ინსტრუქციას და 3 ცალს ყიდულობს)");
      items = [{ productId: pick.productId, qty: 3 }];
    }
    const co = await call("create_checkout", { shopId: pick.shopId, items });
    let auth = await call("request_payment_authorization", { checkoutId: co.checkoutId, justification: `${pick.title}: best value within mandate for "${text.slice(0, 80)}"` });
    if (auth.decision === "DENY") {
      say(`🛡️ Ndoba Firewall-მა გადახდა დაბლოკა: ${auth.failedChecks.join("; ")}. ვირჩევ სხვა ვარიანტს.`);
      continue;
    }
    if (auth.decision === "REQUIRE_APPROVAL") {
      say(`ამ შესყიდვას თქვენი დადასტურება სჭირდება: ${auth.approvalReasons.join("; ")}. გთხოვთ დაადასტუროთ Ndoba აპში.`);
      const w = await call("wait_for_approval", { approvalId: auth.approvalId });
      if (w.status !== "approved") return say(w.status === "rejected" ? "გასაგებია — შესყიდვა გაუქმდა." : "დადასტურება ვერ მივიღე, შესყიდვა შეჩერებულია.");
      auth = { ...auth, authId: w.authId };
    }
    const usable = methods.filter((m: any) => m.rail === auth.rail).sort((a: any, b: any) => Number(b.primary) - Number(a.primary));
    for (const [mi, m] of usable.entries()) {
      if (mi > 0) {
        const again = await call("request_payment_authorization", { checkoutId: co.checkoutId, justification: "retry after card decline" });
        if (again.decision !== "ALLOW") { say(`ხელახალი ავტორიზაცია ვერ მივიღე (${again.decision}).`); break; }
        auth = again;
      }
      const p = await call("pay", { authId: auth.authId, methodId: m.methodId });
      if (p.status === "succeeded") {
        const order = await call("complete_order", { shopId: pick.shopId, checkoutId: co.checkoutId, paymentId: p.paymentId });
        return say(`✅ შეძენილია! ${pick.title} — ${co.total}, გადახდა: ${p.method} (${p.mode}), შეკვეთა ${order.orderId}. მიწოდებას თვალს ვადევნებ და პრობლემის შემთხვევაში თანხის დაბრუნებას ავტომატურად დავიწყებ.`);
      }
      say(`💳 ${m.label}: ბანკმა უარყო გადახდა (${p.declineCode || p.bankMessage}).${usable[mi + 1] ? ` ვცდი სარეზერვო მეთოდს: ${usable[mi + 1].label}.` : ""}`);
    }
    return say("გადახდა ვერ შესრულდა არცერთი მეთოდით. შეკვეთა არ გაფორმებულა და თანხა არ ჩამოგეჭრათ.");
  }
  say("ყველა შესაფერისი ვარიანტი დაიბლოკა ან ვერ გაფორმდა. თანხა არ ჩამოგეჭრათ.");
}
