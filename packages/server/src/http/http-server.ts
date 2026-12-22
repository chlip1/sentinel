import http from 'node:http';

import type { Services } from '../app/services';
import { readJson, send } from './respond';
import { match } from './router';
import type { Route } from './router';
import { serveStatic } from './static-files';
import type { StaticMounts } from './static-files';

const stamp = () => new Date().toISOString();

/**
 * Every request passes the guard first (strict for the API and anything but GET). Then the core routes, the
 * modules' routes, static files and 404. An exception answers 400 with its message.
 */
export function createHttpServer(s: Services, routes: Route[], mounts: StaticMounts): http.Server {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://x');
    const path = url.pathname;
    const denied = s.guard(req.headers, { strict: path.startsWith('/api/') || req.method !== 'GET' });
    if (denied) {
      console.warn(stamp(), `[guard] refused ${req.method} ${path}: ${denied}`);
      return send(res, 403, 'forbidden');
    }
    try {
      const body = <T>() => readJson<T>(req);
      const reply = (code: number, data: unknown) => send(res, code, data);
      const hit = match(routes, req.method, path);
      if (hit) {
        await hit.route.handle({ req, res, url, params: hit.params, send: reply, body });
        return;
      }
      for (const mod of s.modules)
        if (mod.routes && (await mod.routes(req, res, { url, path, method: req.method, body, send: reply }))) return;

      if (await serveStatic(mounts, res, path)) return;
      send(res, 404, 'not found');
    } catch (e) {
      send(res, 400, (e as Error).message);
    }
  });
}
