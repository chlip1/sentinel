/**
 * Run by Claude Code before every call of a browser tool of the brain (a PreToolUse hook, see `chromeArgs`): the call as
 * JSON on the input, the limits in the argument. Exit code 2 refuses the call and tells the brain why. Anything unexpected
 * refuses as well, here and in the command that starts this file.
 */
import { readFileSync } from 'node:fs';

import { CHROME_TOOLS, chromeRefusal } from './chrome-policy';
import type { ChromeLimits } from './chrome-policy';

const REFUSE = 2;

function check(): string | null {
  const limits = JSON.parse(Buffer.from(process.argv[2]!, 'base64url').toString()) as ChromeLimits;
  if (!Array.isArray(limits.ports) || !Array.isArray(limits.hosts)) throw new Error('no limits');
  const call = JSON.parse(readFileSync(0, 'utf8')) as { tool_name: string; tool_input?: Record<string, unknown> };
  if (!call.tool_name.startsWith(CHROME_TOOLS)) throw new Error(`not a browser tool: ${call.tool_name}`);
  return chromeRefusal(call.tool_name.slice(CHROME_TOOLS.length), call.tool_input ?? {}, limits);
}

let why: string | null;
try {
  why = check();
} catch (e) {
  why = `The check of the browser failed: ${(e as Error).message}`;
}
if (why) {
  process.stderr.write(`${why}\n`);
  process.exitCode = REFUSE;
}
