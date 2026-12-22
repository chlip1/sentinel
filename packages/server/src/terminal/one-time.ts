import { createHash, randomBytes, randomInt } from 'node:crypto';

export const randomToken = (): string => randomBytes(32).toString('base64url');

/** Six digits to compare or retype by hand. */
export const randomCode = (): string => String(randomInt(1_000_000)).padStart(6, '0');

const digest = (token: string) => createHash('sha256').update(token).digest('base64url');

/** Values that wait for a short time under a random token, kept as its hash. The oldest go when there are too many. */
export class OneTime<T> {
  private readonly items = new Map<string, { value: T; expires: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly max = 20
  ) {}

  add(value: T, token = randomToken()): string {
    for (const [key, item] of this.items) if (item.expires <= Date.now()) this.items.delete(key);
    while (this.items.size >= this.max) this.items.delete(this.items.keys().next().value!);
    this.items.set(digest(token), { value, expires: Date.now() + this.ttlMs });
    return token;
  }

  peek(token: unknown): T | null {
    if (typeof token !== 'string') return null;
    const item = this.items.get(digest(token));
    return item && item.expires > Date.now() ? item.value : null;
  }

  clear(): void {
    this.items.clear();
  }

  /** The value, only once. */
  take(token: unknown): T | null {
    const value = this.peek(token);
    if (value !== null) this.items.delete(digest(token as string));
    return value;
  }
}
