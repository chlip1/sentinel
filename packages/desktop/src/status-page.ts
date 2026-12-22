import { desktopText, language } from '@shared/locales';

const escaped = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

/** A static page without scripts, shown until the server answers or when it does not. */
export function statusPage(title: string, details: string[] = []): string {
  const html = `<!doctype html><html lang="${language.code}"><meta charset="utf-8"><title>${escaped(desktopText.tray.ready)}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  body { margin: 0; height: 100vh; display: grid; place-content: center; text-align: center; background: #04030b; color: #d8faff; font: 15px/1.5 system-ui }
  h1 { font-size: 20px; font-weight: 500 }
  p { margin: 4px auto; max-width: 60ch; color: #8f9bb8 }
</style>
<main><h1>${escaped(title)}</h1>${details.map(d => `<p>${escaped(d)}</p>`).join('')}</main>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
