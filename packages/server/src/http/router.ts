import type { IncomingMessage, ServerResponse } from 'node:http';

export interface RouteContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  /** Capture groups of the route pattern. */
  params: string[];
  send(code: number, data: unknown): void;
  body<T = Record<string, unknown>>(): Promise<T>;
}

export interface Route {
  /** Any method when omitted. */
  method?: string;
  path: string | RegExp;
  handle(ctx: RouteContext): unknown;
}

/** Finds the first route matching the method and path, with its captured parameters. */
export function match(
  routes: Route[],
  method: string | undefined,
  path: string
): { route: Route; params: string[] } | null {
  for (const route of routes) {
    if (route.method && route.method !== method) continue;
    if (typeof route.path === 'string') {
      if (route.path === path) return { route, params: [] };
      continue;
    }
    const m = path.match(route.path);
    if (m) return { route, params: m.slice(1) };
  }
  return null;
}
