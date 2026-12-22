import { describe, expect, it } from 'vitest';

import { toRequest, toZod } from '../src/module-tools';

describe('toZod', () => {
  it('reads the short and the full input specs', () => {
    expect(toZod('string').safeParse('a').success).toBe(true);
    expect(toZod('string').safeParse(undefined).success).toBe(false);
    expect(toZod('number?').safeParse(undefined).success).toBe(true);
    expect(toZod('boolean?').safeParse('x').success).toBe(false);
    const e = toZod({ type: 'string', enum: ['play', 'pause'], describe: 'action' });
    expect(e.safeParse('play').success).toBe(true);
    expect(e.safeParse('stop').success).toBe(false);
    expect(e.description).toBe('action');
  });
});

describe('toRequest', () => {
  const tool = { name: 't', method: 'get', path: '/api/x/{id}?compact=1', input: { id: 'string', q: 'string?' } };

  it('puts path arguments in the path and declared arguments in the query for GET', () => {
    expect(toRequest(tool, { id: 'a b', q: 'ü', extra: 1 })).toEqual({
      method: 'GET',
      path: '/api/x/a%20b?compact=1&q=%C3%BC',
    });
    expect(toRequest({ name: 'u', path: '/api/y', input: {} }, {})).toEqual({ method: 'GET', path: '/api/y' });
  });

  it('sends the remaining arguments as JSON for other methods', () => {
    expect(toRequest({ ...tool, method: 'POST' }, { id: '1', q: 'z' })).toEqual({
      method: 'POST',
      path: '/api/x/1?compact=1',
      body: { q: 'z' },
    });
  });
});
