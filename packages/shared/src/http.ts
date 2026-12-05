import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";

export function createApp(name: string) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "15mb" }));
  app.get("/health", (_req, res) => res.json({ ok: true, service: name }));
  return app;
}
/** Wrap async handlers; errors become JSON with status. */
export const h = (fn: (req: Request, res: Response) => Promise<any>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req, res).catch(next);
export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) { super(message); }
}
export function finish(app: express.Express, port: number, name: string) {
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error(`[${name}]`, err);
    res.status(status).json({ error: err.message, details: err.details });
  });
  app.listen(port, () => console.log(`[${name}] listening on :${port}`));
}
export async function api<T = any>(url: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const res = await fetch(url, {
    method: init.method || (init.body ? "POST" : "GET"),
    headers: { "content-type": "application/json", ...(init.headers || {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new HttpError(res.status, data?.error || `HTTP ${res.status} from ${url}`, data?.details);
  return data as T;
}
