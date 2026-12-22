import type { Todo, TodoAddRequest } from '@shared/protocol';

import { newId } from '../store/json-store';
import type { JsonStore } from '../store/json-store';

const FILE = 'todos.json';
const DAY_MS = 86_400_000;

/** The local to-do list in data/todos.json; finished items stay visible for a day. */
export class LocalTodos {
  private items: Todo[];

  constructor(
    private readonly store: JsonStore,
    private readonly onChange: (list: Todo[]) => void
  ) {
    this.items = store.load<Todo[]>(FILE, []);
  }

  list(all = false): Todo[] {
    return all ? this.items : this.items.filter(t => !t.done || Date.now() - (t.doneAt ?? 0) < DAY_MS);
  }

  add({ text, project = null, due = null }: TodoAddRequest): Todo {
    const item: Todo = { id: newId(), text, project, due, done: false, created: Date.now() };
    this.items.push(item);
    this.persist();
    return item;
  }

  done(id: string, done = true): Todo | null {
    const item = this.items.find(t => t.id === id);
    if (!item) return null;
    item.done = done;
    item.doneAt = done ? Date.now() : undefined;
    this.persist();
    return item;
  }

  remove(id: string): boolean {
    const before = this.items.length;
    this.items = this.items.filter(t => t.id !== id);
    this.persist();
    return before !== this.items.length;
  }

  private persist() {
    this.store.save(FILE, this.items);
    this.onChange(this.list());
  }
}
