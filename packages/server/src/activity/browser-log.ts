import { serverText } from '@shared/locales';

import { batchSteps, CHROME_TOOLS, chromeRefusal, webAddress } from '../brain/chrome-policy';
import type { ChromeLimits } from '../brain/chrome-policy';
import { short } from '../util/text';
import type { ToolInput } from './describe-tool';

const MAX_STEPS = 8;
const MAX_NAME = 40;
const MAX_HOST = 80;
const MAX_TABS = 200;

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * What the brain does in the browser, for the work log: the action and the site, never what is typed or the rest of an
 * address. A call names only a tab, so the log remembers which site was opened in it.
 */
export class BrowserLog {
  private readonly sites = new Map<unknown, string>();

  constructor(private readonly limits: ChromeLimits) {}

  /** `null` for a tool that is not of the browser. */
  describe(name: string, input: ToolInput = {}): string | null {
    if (!name.startsWith(CHROME_TOOLS)) return null;
    const text = serverText.tools;
    const tool = name.slice(CHROME_TOOLS.length);
    const refused = chromeRefusal(tool, input, this.limits) !== null;
    const steps = tool === 'browser_batch' ? batchSteps(input) : null;
    const lines = (steps ?? [{ name: tool, input }]).map(s => this.step(s.name, s.input, refused));
    const more = lines.length - MAX_STEPS;
    const what = lines.slice(0, MAX_STEPS).join(', ') + (more > 0 ? `, +${more}` : '');
    return refused ? text.browserRefused(what) : text.browser(what);
  }

  private step(tool: string, input: ToolInput, refused: boolean): string {
    const text = serverText.tools;
    const action = short(tool === 'computer' ? str(input.action) || tool : tool.replace(/_mcp$/, ''), MAX_NAME);
    if (tool.startsWith('tabs_')) return action;
    if (tool !== 'navigate') return text.browserAt(action, this.sites.get(input.tabId) ?? null);
    const back = ['back', 'forward'].includes(str(input.url));
    const site = back ? undefined : webAddress(input.url)?.host;
    if (!refused) this.opened(input.tabId, site);
    return back ? str(input.url) : text.browserAt(action, site ? short(site, MAX_HOST) : null);
  }

  private opened(tab: unknown, site: string | undefined) {
    this.sites.delete(tab);
    if (site) this.sites.set(tab, short(site, MAX_HOST));
    if (this.sites.size > MAX_TABS) this.sites.delete(this.sites.keys().next().value);
  }
}
