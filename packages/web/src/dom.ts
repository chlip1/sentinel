/** An element from index.html that is always there. */
export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** An element that may be missing (created later, or only in one layout). */
export const $maybe = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

export const qs = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T =>
  root.querySelector(selector) as T;

export const qsa = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T[] => [
  ...root.querySelectorAll<T>(selector),
];

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Escapes text for HTML (content and double-quoted attributes). */
export const esc = (s: unknown = ''): string => String(s).replace(/[&<>"]/g, c => ENTITIES[c]!);

/** Sets the text only when it changed, so frequent re-renders do not touch the DOM. */
export function setText(el: Element, v: string): void {
  if (el.textContent !== v) el.textContent = v;
}

/** Replaces the inner HTML only when it changed; the last HTML is kept in `data-k`. */
export function setHtml(el: HTMLElement, html: string): void {
  if (el.dataset.k === html) return;
  el.dataset.k = html;
  el.innerHTML = html;
}
