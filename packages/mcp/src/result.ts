import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

import { mcpText } from '@shared/locales';

const ok = (text: string): CallToolResult => ({ content: [{ type: 'text', text }] });
const fail = (e: Error): CallToolResult => ({
  content: [{ type: 'text', text: mcpText.error(e.message) }],
  isError: true,
});

/** Turns an API call into a tool handler: the response text, or the error as a tool error. */
export const wrap =
  <A>(fn: (args: A) => Promise<string>) =>
  async (args: A): Promise<CallToolResult> => {
    try {
      return ok(await fn(args || ({} as A)));
    } catch (e) {
      return fail(e as Error);
    }
  };
