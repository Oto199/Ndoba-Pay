import { deepseekChat, env, type DSMessage, type DSTool } from "@ndoba/shared";
import { TOOLS, executeTool } from "./tools.ts";
import { SYSTEM_PROMPT, summarize } from "./brain-claude.ts";
import type { AgentEvent, Session } from "./session.ts";

/** The same 11 tools as the Claude brain, in the OpenAI function-calling shape DeepSeek expects. */
const DS_TOOLS: DSTool[] = TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));

const MAX_STEPS = 24;

/**
 * DeepSeek tool loop. History holds whole assistant messages (content + reasoning_content + tool_calls):
 * DeepSeek requires reasoning_content to be sent back in every later request of a tool loop.
 */
export async function runDeepSeek(s: Session, emit: (e: AgentEvent) => void) {
  const history = s.messages as DSMessage[];
  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await deepseekChat({
      model: env.deepseek.agentModel,
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...history],
      tools: DS_TOOLS,
      reasoning_effort: env.deepseek.agentEffort as any,
      max_tokens: 16000,
    });
    const choice = res.choices[0];
    if (!choice) { emit({ type: "error", text: "მოდელმა ცარიელი პასუხი დააბრუნა." }); return; }
    const msg = choice.message;

    // A filtered/empty turn is not kept: it would poison the next request. The user can rephrase.
    if (choice.finish_reason === "content_filter") { emit({ type: "error", text: "მოდელმა ამ მოთხოვნაზე უარი თქვა — სცადეთ სხვაგვარად ჩამოყალიბება." }); return; }
    if (choice.finish_reason === "insufficient_system_resource") { emit({ type: "error", text: "DeepSeek ახლა გადატვირთულია — სცადეთ ცოტა ხანში." }); return; }

    const calls = msg.tool_calls ?? [];
    if (msg.content?.trim() || calls.length) {
      history.push({ role: "assistant", content: msg.content ?? "", reasoning_content: msg.reasoning_content ?? null, ...(calls.length ? { tool_calls: calls } : {}) });
    }
    if (msg.reasoning_content?.trim()) emit({ type: "thinking", text: msg.reasoning_content });
    if (msg.content?.trim()) emit({ type: "assistant", text: msg.content });
    if (choice.finish_reason === "length") { emit({ type: "error", text: "პასუხი ზედმეტად გრძელი გამოვიდა და შეწყდა." }); return; }
    if (!calls.length) return;

    // Sequential on purpose: payment tools (authorize → pay → complete) must never race each other.
    for (const c of calls) {
      let input: unknown;
      try { input = c.function.arguments ? JSON.parse(c.function.arguments) : {}; }
      catch {
        const err = "tool arguments were not valid JSON";
        emit({ type: "tool_result", id: c.id, tool: c.function.name, ok: false, summary: err });
        history.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify({ error: err }) });
        continue;
      }
      emit({ type: "tool_call", id: c.id, tool: c.function.name, input });
      try {
        const out = await executeTool(s, c.function.name, input, emit);
        emit({ type: "tool_result", id: c.id, tool: c.function.name, ok: true, summary: summarize(c.function.name, out), data: out });
        history.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(out) });
      } catch (e: any) {
        emit({ type: "tool_result", id: c.id, tool: c.function.name, ok: false, summary: e.message });
        history.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify({ error: e.message }) });
      }
    }
  }
  emit({ type: "error", text: "ნაბიჯების ლიმიტი ამოიწურა — დავალება შეჩერებულია უსაფრთხოებისთვის." });
}
