import { describe, expect, it, vi } from 'vitest';

import { LocalTodos } from '../../src/todos/local-todos';
import { TodoService } from '../../src/todos/todo-service';
import type { TodoBackend } from '../../src/modules/types';
import { memoryStore } from '../helpers';

describe('LocalTodos', () => {
  it('adds, finishes and removes, saving and reporting every change', () => {
    const store = memoryStore();
    const onChange = vi.fn();
    const todos = new LocalTodos(store, onChange);
    const t = todos.add({ text: 'Buy milk' });
    expect(t).toMatchObject({ text: 'Buy milk', project: null, due: null, done: false });
    expect(todos.done(t.id)!.done).toBe(true);
    expect(todos.list()).toHaveLength(1);
    expect(todos.done('nope')).toBeNull();
    expect(todos.remove(t.id)).toBe(true);
    expect(store.files['todos.json']).toEqual([]);
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('hides items finished more than a day ago unless asked for all', () => {
    const old = { id: 'a', text: 'old', project: null, due: null, done: true, doneAt: Date.now() - 2 * 86_400_000 };
    const todos = new LocalTodos(memoryStore({ 'todos.json': [old] }), () => {});
    expect(todos.list()).toEqual([]);
    expect(todos.list(true)).toHaveLength(1);
  });
});

describe('TodoService', () => {
  it('uses a connected module backend instead of the local list', async () => {
    const local = new LocalTodos(memoryStore(), () => {});
    const backend = {
      connected: false,
      cached: () => [],
      list: vi.fn(() => []),
      add: vi.fn(),
      done: vi.fn(),
      remove: vi.fn(),
    };
    const service = new TodoService(local, () => [undefined, backend as unknown as TodoBackend]);
    await service.add({ text: 'local' });
    expect(service.snapshot().map(t => t.text)).toEqual(['local']);
    backend.connected = true;
    await service.list();
    expect(backend.list).toHaveBeenCalled();
    expect(service.snapshot()).toEqual([]);
  });
});
