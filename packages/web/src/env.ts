/** Query flags: `?mobile` / `?desktop` force a layout, `?preview` skips the gate, `?terminal` also opens the terminal, `?hud`, `?continuous`, `?autostart`, `?debug`. */
export const params = new URLSearchParams(location.search);

/** Phone: narrow layout, the hold-to-talk button and no 3D scene (battery). */
export const MOBILE =
  params.has('mobile') ||
  (!params.has('desktop') && matchMedia('(max-width: 700px), (pointer: coarse) and (max-height: 500px)').matches);

export const IOS =
  /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
