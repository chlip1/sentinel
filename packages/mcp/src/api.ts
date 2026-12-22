import { language } from '@shared/locales';
import type { Meta } from '@shared/protocol';

export const BASE = process.env.SENTINEL_URL || 'http://127.0.0.1:7770';

/** Calls the Sentinel HTTP API; resolves to the response text, rejects with the server's message. */
export async function call(method: string, path: string, body?: unknown): Promise<string> {
  const res = await fetch(BASE + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(text || `HTTP ${res.status}`);
  return text;
}

const offline = (): Meta => ({
  offline: true,
  user: language.defaultUser,
  agents: {},
  projects: [],
  tools: [],
  approvals: {},
});

/** Team, projects and module tools from GET /api/meta; basic tools only when the server does not answer. */
export async function loadMeta(): Promise<Meta> {
  for (let i = 0; i < 10; i++) {
    try {
      const res = await fetch(BASE + '/api/meta', { signal: AbortSignal.timeout(2000) });
      if (res.ok) return (await res.json()) as Meta;
      if (res.status === 404) break;
    } catch {}
    await new Promise(r => setTimeout(r, 300));
  }
  return offline();
}
