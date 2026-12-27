/** The tools of Claude in Chrome, as Claude Code names them. */
export const CHROME_TOOLS = 'mcp__claude-in-chrome__';

/** Where the brain's browser may not go: Sentinel itself. */
export interface ChromeLimits {
  /** Taken at any host, however it is written. */
  ports: number[];
  hosts: string[];
}

type Input = Record<string, unknown>;

const BATCH = 'browser_batch';
/** Tools that only look. Everything else, also what a later version adds, is refused. */
const LOOKING = new Set([
  'tabs_context_mcp',
  'tabs_create_mcp',
  'tabs_close_mcp',
  'navigate',
  'read_page',
  'get_page_text',
  'find',
  'computer',
  BATCH,
]);
/** The actions of `computer` that press and type nothing. */
const LOOKING_ACTIONS = new Set(['screenshot', 'zoom', 'scroll', 'scroll_to', 'wait']);

const READ_ONLY = 'The browser is read-only here: open, scroll and read pages. Ask the owner to do the rest.';

/** Refused by Claude Code as well, by name, so the brain does not even see most of them. */
export const CHROME_DISALLOWED = [
  ...['javascript_tool', 'browser_repl', 'form_input', 'file_upload', 'upload_image'],
  ...['shortcuts_execute', 'gif_creator', 'read_console_messages', 'read_network_requests'],
  ...['switch_browser', 'select_browser', 'request_user_tab', 'resize_window', 'update_plan'],
  ...['left_click', 'right_click', 'double_click', 'triple_click', 'left_click_drag', 'hover', 'type', 'key'].map(
    action => `computer(action:${action})`
  ),
].map(rule => CHROME_TOOLS + rule);

const isObject = (v: unknown): v is Input => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The page a `navigate` leads to, read the way the browser reads it; `null` when it is not plainly a web address. A colon
 * before the first slash takes `http://` or `https://`, because `javascript:80/…` could otherwise pass for a host.
 */
export function webAddress(url: unknown): URL | null {
  if (typeof url !== 'string') return null;
  const full = /^https?:\/\//i.test(url);
  if (!full && /^[^/?#]*:/.test(url)) return null;
  try {
    const parsed = new URL(full ? url : `https://${url}`);
    return parsed.username || parsed.password ? null : parsed;
  } catch {
    return null;
  }
}

/** The steps of a `browser_batch`, or `null` when they cannot be read. */
export function batchSteps(input: Input): { name: string; input: Input }[] | null {
  const { actions } = input;
  if (!Array.isArray(actions) || !actions.length) return null;
  const steps = actions.map((a: unknown) => {
    if (!isObject(a) || typeof a.name !== 'string' || (a.input !== undefined && !isObject(a.input))) return null;
    return { name: a.name.startsWith(CHROME_TOOLS) ? a.name.slice(CHROME_TOOLS.length) : a.name, input: a.input ?? {} };
  });
  return steps.every(s => s !== null) ? steps : null;
}

/** Why the brain may not make this call of a browser tool (named without the prefix), or `null` when it may. */
export function chromeRefusal(tool: string, input: Input, limits: ChromeLimits): string | null {
  if (!LOOKING.has(tool)) return `${tool} is off. ${READ_ONLY}`;
  if (tool === 'computer' && !LOOKING_ACTIONS.has(String(input.action)))
    return `${String(input.action)} is off. ${READ_ONLY}`;
  if (tool === 'navigate') {
    if (input.url === 'back' || input.url === 'forward') return null;
    const page = webAddress(input.url);
    if (!page) return 'Only a full web address (http:// or https://) can be opened.';
    const host = page.hostname.replace(/\.$/, '');
    if (limits.ports.includes(Number(page.port)) || limits.hosts.includes(host))
      return "This is Sentinel's own address. The brain does not open it.";
  }
  if (tool === BATCH) {
    const steps = batchSteps(input);
    if (!steps) return 'The steps of this batch cannot be read. Make each call on its own.';
    for (const step of steps) {
      const why =
        step.name === BATCH ? 'A batch cannot hold another one.' : chromeRefusal(step.name, step.input, limits);
      if (why) return why;
    }
  }
  return null;
}
