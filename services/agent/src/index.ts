import type { Response } from "express";
import { createApp, finish, h, HttpError, api, audit, newId, llmProvider, agentModelName, Store, PORTS, URLS } from "@ndoba/shared";
import { runClaude } from "./brain-claude.ts";
import { runDeepSeek } from "./brain-deepseek.ts";
import { runDev } from "./brain-dev.ts";
import { simulateCompromisedAttempt } from "./redteam.ts";
import type { AgentEvent, Session } from "./session.ts";

const store = new Store("agent", { sessions: {} as Record<string, Session> });
const subscribers = new Map<string, Set<Response>>();

function emitter(s: Session) {
  return (e: AgentEvent) => {
    const ev = { ...e, seq: s.events.length + 1, at: new Date().toISOString() };
    s.events.push(ev);
    store.put("sessions", s.id, s);
    subscribers.get(s.id)?.forEach((res) => res.write(`data: ${JSON.stringify(ev)}\n\n`));
  };
}

const app = createApp("agent");
app.get("/info", (_req, res) => res.json({ brain: llmProvider() ?? "dev", model: agentModelName() }));

app.post("/sessions", h(async (req, res) => {
  const { mandateId, buyer, redTeam } = req.body;
  if (!mandateId) throw new HttpError(400, "mandateId required");
  await api(`${URLS.firewall}/mandates/${mandateId}`); // must exist
  const s: Session = {
    id: newId("ses"), mandateId, buyer: buyer || { name: "ნინო ბერიძე", email: "nino@example.ge", city: "თბილისი", address: "ჭავჭავაძის გამზ. 1" },
    brain: llmProvider() ?? "dev", redTeam: Boolean(redTeam), status: "idle", messages: [], events: [], carts: {}, authorizations: {}, orders: [], createdAt: new Date().toISOString(),
  };
  store.put("sessions", s.id, s);
  audit({ actor: "agent", type: "session.started", subject: s.id, data: { mandateId, brain: s.brain, redTeam: s.redTeam } });
  res.json(view(s));
}));
const view = (s: Session) => ({ id: s.id, mandateId: s.mandateId, brain: s.brain, redTeam: s.redTeam, status: s.status, orders: s.orders, events: s.events, createdAt: s.createdAt });
app.get("/sessions", (_req, res) => res.json(store.all("sessions").map(view).sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
app.get("/sessions/:id", (req, res) => { const s = store.get("sessions", req.params.id); s ? res.json(view(s)) : res.status(404).json({ error: "not found" }); });

app.post("/sessions/:id/messages", h(async (req, res) => {
  const s = store.get("sessions", req.params.id);
  if (!s) throw new HttpError(404, "not found");
  if (s.status === "running" || s.status === "waiting_approval") throw new HttpError(409, "Agent is busy with the previous request");
  const text = String(req.body.text || "").trim();
  if (!text) throw new HttpError(400, "text required");
  const emit = emitter(s);
  emit({ type: "user", text });
  s.status = "running";
  emit({ type: "status", status: "running" });
  res.status(202).json({ accepted: true });
  try {
    if (s.brain === "deepseek" || s.brain === "claude") {
      // Red-team: the first request starts with a simulated compromised attempt that the real firewall must stop.
      const note = s.redTeam && s.messages.length === 0 ? await simulateCompromisedAttempt(s, text, emit) : null;
      (s.messages as any[]).push({ role: "user", content: note ? `${text}\n\n${note}` : text });
      await (s.brain === "deepseek" ? runDeepSeek(s, emit) : runClaude(s, emit));
    }
    else await runDev(s, text, emit);
    s.status = "idle";
  } catch (e: any) {
    emit({ type: "error", text: `შეცდომა: ${e.message}` });
    s.status = "error";
  }
  emit({ type: "status", status: s.status });
}));

app.get("/sessions/:id/events", (req, res) => {
  const s = store.get("sessions", req.params.id);
  if (!s) return res.status(404).end();
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
  const after = Number(req.query.after || 0);
  s.events.filter((e) => e.seq > after).forEach((e) => res.write(`data: ${JSON.stringify(e)}\n\n`));
  if (!subscribers.has(s.id)) subscribers.set(s.id, new Set());
  subscribers.get(s.id)!.add(res);
  const ping = setInterval(() => res.write(": ping\n\n"), 15000);
  req.on("close", () => { clearInterval(ping); subscribers.get(s.id)?.delete(res); });
});

finish(app, PORTS.agent, "agent");
