export interface BuildCheck {
  /** Hash of the open page, empty when it was not built by scripts/build.mjs. */
  page: string;
  server: string | null | undefined;
  /** The build this window has already reloaded for. */
  asked: string | null;
  busy: boolean;
}

/**
 * Whether the open page is out of date and may be reloaded now. Once per build: a page that still comes old is
 * better than a reload loop.
 */
export const shouldReload = ({ page, server, asked, busy }: BuildCheck): boolean =>
  !!page && !!server && page !== server && asked !== server && !busy;
