import { describe, expect, it } from 'vitest';

import { match } from '../../src/http/router';
import type { Route } from '../../src/http/router';

const routes: Route[] = [
  { method: 'GET', path: '/api/todos', handle: () => 'list' },
  { path: /^\/api\/todos\/([\w-]+)\/done$/, handle: () => 'done' },
  { method: 'DELETE', path: /^\/api\/todos\/([\w-]+)$/, handle: () => 'delete' },
];

describe('match', () => {
  it('matches method and path, capturing parameters', () => {
    expect(match(routes, 'GET', '/api/todos')?.route.handle({} as never)).toBe('list');
    expect(match(routes, 'POST', '/api/todos/ab-1/done')?.params).toEqual(['ab-1']);
    expect(match(routes, 'DELETE', '/api/todos/x')?.route.handle({} as never)).toBe('delete');
  });

  it('falls through on another method or path', () => {
    expect(match(routes, 'POST', '/api/todos')).toBeNull();
    expect(match(routes, 'GET', '/api/todos/x')).toBeNull();
  });
});
