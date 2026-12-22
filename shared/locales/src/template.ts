const PLACEHOLDER = /\{\{\s*([\w.]+)\s*\}\}/g;

/**
 * Replaces `{{section.key}}` in a static file (index.html, stylesheets) with the text under that key. An unknown
 * key throws, so a typo fails the build instead of reaching the screen.
 */
export function fillTemplate(source: string, texts: object): string {
  return source.replace(PLACEHOLDER, (_, path: string) => {
    const value = path
      .split('.')
      .reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], texts);
    if (typeof value !== 'string') throw new Error(`Unknown text key in a template: ${path}`);
    return value;
  });
}
