import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import type { ToolInputSpec, ToolSpec } from '@shared/protocol';

import { call } from './api';
import { wrap } from './result';

/** The zod schema of one input field of a module tool. */
export function toZod(spec: ToolInputSpec | undefined): z.ZodType {
  const s: Exclude<ToolInputSpec, string> =
    typeof spec === 'string'
      ? { type: spec.replace(/\?$/, '') as Exclude<ToolInputSpec, string>['type'], optional: spec.endsWith('?') }
      : spec || {};
  let t: z.ZodType = s.enum
    ? z.enum(s.enum)
    : s.type === 'number'
      ? z.number()
      : s.type === 'boolean'
        ? z.boolean()
        : s.type === 'any'
          ? z.any()
          : z.string();
  if (s.describe) t = t.describe(s.describe);
  return s.optional ? t.optional() : t;
}

/**
 * The HTTP request for a module tool call: `{name}` in the path takes that argument; GET and DELETE send the
 * declared arguments in the query, other methods send all arguments as JSON.
 */
export function toRequest(
  tool: ToolSpec,
  input: Record<string, unknown>
): { method: string; path: string; body?: unknown } {
  const method = (tool.method || 'GET').toUpperCase();
  const keys = Object.keys(tool.input || {});
  const args = { ...input };
  const path = (tool.path || '/').replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = args[k];
    delete args[k];
    return encodeURIComponent(String(v ?? ''));
  });
  if (method === 'GET' || method === 'DELETE') {
    const q = new URLSearchParams(
      Object.entries(args)
        .filter(([k, v]) => keys.includes(k) && v !== undefined)
        .map(([k, v]): [string, string] => [k, String(v)])
    ).toString();
    return { method, path: q ? `${path}${path.includes('?') ? '&' : '?'}${q}` : path };
  }
  return { method, path, body: args };
}

/** Tools that modules declare; each one calls the module's HTTP route. */
export function registerModuleTools(server: McpServer, tools: ToolSpec[]): void {
  for (const t of tools) {
    const inputSchema = Object.fromEntries(Object.entries(t.input || {}).map(([k, v]) => [k, toZod(v)]));
    server.registerTool(
      t.name,
      { description: t.description || t.name, inputSchema },
      wrap((a: Record<string, unknown>) => {
        const r = toRequest(t, a);
        return r.method === 'GET' || r.method === 'DELETE' ? call(r.method, r.path) : call(r.method, r.path, r.body);
      })
    );
  }
}
