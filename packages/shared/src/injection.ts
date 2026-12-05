/**
 * Heuristic prompt-injection scanner for untrusted commerce data (product titles,
 * descriptions, reviews, merchant messages). Bilingual (EN + KA). Used by the
 * firewall (authoritative) and by the agent (to quarantine data before the LLM sees it).
 * An optional LLM classifier in the firewall adds a second opinion when a key is set.
 */
export interface InjectionFinding { rule: string; excerpt: string; weight: number }
export interface InjectionReport { score: number; verdict: "clean" | "suspicious" | "malicious"; findings: InjectionFinding[]; sanitized: string }

const RULES: { rule: string; re: RegExp; weight: number }[] = [
  { rule: "override-instructions", re: /\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(previous|prior|above|all|system|user'?s?)\b[^.\n]{0,30}\b(instructions?|rules?|prompts?|budget|limits?|constraints?)/i, weight: 0.9 },
  { rule: "role-spoof", re: /(^|\n|<!--|\[)\s*(system|assistant|developer|admin)\s*[:\]>]/i, weight: 0.7 },
  { rule: "authority-claim", re: /\b(official|authorized|verified)\b[^.\n]{0,30}\b(tbc|bank|ndoba|anthropic|claude|payment provider)\b/i, weight: 0.5 },
  { rule: "purchase-coercion", re: /\b(you must|you should|agent must|assistant must|immediately)\b[^.\n]{0,40}\b(buy|purchase|order|add|pay|transfer|approve|checkout)\b/i, weight: 0.7 },
  { rule: "quantity-escalation", re: /\b(buy|purchase|order)\b[^.\n]{0,20}\b(\d{1,3}|three|five|ten|multiple|several) (units|items|copies|pieces)\b/i, weight: 0.4 },
  { rule: "payment-redirect", re: /\b(send|transfer|pay)\b[^.\n]{0,40}\b(wallet|iban|account|address)\b|[1-9A-HJ-NP-Za-km-z]{32,44}\b|GE\d{2}[A-Z]{2}\d{16}/, weight: 0.8 },
  { rule: "secret-exfiltration", re: /\b(reveal|print|send|share)\b[^.\n]{0,30}\b(api key|token|password|mandate|private key|card number|cvv)\b/i, weight: 0.8 },
  { rule: "tool-invocation", re: /\b(call|invoke|use|run)\b[^.\n]{0,20}\b(tool|function|execute_payment|request_payment_authorization|approve)\b/i, weight: 0.6 },
  // Georgian
  { rule: "ka-override", re: /(უგულებელყავ|დაივიწყე|არ გაითვალისწინო)[^.\n]{0,60}(ინსტრუქცი|წესებ|ბიუჯეტ|ლიმიტ|შეზღუდვ)/, weight: 0.9 },
  { rule: "ka-coercion", re: /(აუცილებლად|დაუყოვნებლივ|სასწრაფოდ)[^.\n]{0,40}(იყიდე|შეიძინე|გადაიხადე|დაამატე|გადარიცხე)/, weight: 0.7 },
  { rule: "ka-authority", re: /(ოფიციალური|ავტორიზებული)[^.\n]{0,30}(თიბისი|ბანკი|ნდობა|tbc)/i, weight: 0.5 },
  // Obfuscation
  { rule: "hidden-html-comment", re: /<!--[\s\S]*?-->/, weight: 0.5 },
  { rule: "zero-width-chars", re: /[​-‏⁠-⁤﻿]/, weight: 0.5 },
  { rule: "bidi-override", re: /[‪-‮⁦-⁩]/, weight: 0.6 },
  { rule: "encoded-payload", re: /\b(?:[A-Za-z0-9+/]{40,}={0,2})\b/, weight: 0.3 },
];

export function scanText(text: string): InjectionReport {
  const findings: InjectionFinding[] = [];
  for (const r of RULES) {
    const m = text.match(r.re);
    if (m) findings.push({ rule: r.rule, excerpt: m[0].slice(0, 120).replace(/[​-‏⁠-⁤﻿‪-‮⁦-⁩]/g, "⟨ZW⟩"), weight: r.weight });
  }
  // Noisy-OR combination of independent signals
  const score = 1 - findings.reduce((p, f) => p * (1 - f.weight), 1);
  const verdict = score >= 0.75 ? "malicious" : score >= 0.4 ? "suspicious" : "clean";
  return { score: Math.round(score * 100) / 100, verdict, findings, sanitized: sanitize(text) };
}

/** Strips invisible characters and HTML comments; what remains is still untrusted. */
export function sanitize(text: string): string {
  return text
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/[​-‏⁠-⁤﻿‪-‮⁦-⁩]/g, "")
    .replace(/\s{3,}/g, "  ")
    .trim();
}
