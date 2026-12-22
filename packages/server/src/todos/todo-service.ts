import type { Todo, TodoAddRequest } from '@shared/protocol';

import type { TodoBackend } from '../modules/types';
import type { LocalTodos } from './local-todos';

/**
 * The to-do list the brain and the window talk to: a module's backend (e.g. an external app) while it is
 * connected, otherwise the local list.
 */
export class TodoService {
  constructor(
    private readonly local: LocalTodos,
    private readonly backends: () => (TodoBackend | undefined)[]
  ) {}

  private backend(): TodoBackend | null {
    return this.backends().find(b => b?.connected) ?? null;
  }

  async list(all?: boolean): Promise<Todo[]> {
    const b = this.backend();
    return b ? b.list(all) : this.local.list(all);
  }

  async add({ text, project, due }: TodoAddRequest): Promise<Todo> {
    const b = this.backend();
    return b ? b.add({ text, project, due }) : this.local.add({ text, project, due });
  }

  async done(id: string, done: boolean): Promise<Todo | null> {
    const b = this.backend();
    return b ? b.done(id, done) : this.local.done(id, done);
  }

  async remove(id: string): Promise<boolean> {
    const b = this.backend();
    return b ? b.remove(id) : this.local.remove(id);
  }

  /** What the window gets on connect, without waiting for the backend. */
  snapshot(): Todo[] {
    const b = this.backend();
    return b ? b.cached() || [] : this.local.list();
  }
}
