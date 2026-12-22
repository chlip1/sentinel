import { webText } from '@shared/locales';

import { qsa } from '../dom';

/** Each side panel gets "full screen" and "hide" buttons; a hidden panel leaves a tab to bring it back. */
export function initSidePanels(): void {
  qsa('.side').forEach(side => {
    const name = side.classList.contains('left') ? 'left' : 'right';
    const bar = document.createElement('div');
    bar.className = 'sidebtns';
    bar.innerHTML = `<button data-act="full" title="${webText.panels.fullScreen}">⤢</button><button data-act="hide" title="${webText.panels.hide}">${name === 'left' ? '‹' : '›'}</button>`;
    side.prepend(bar);
    const back = document.createElement('button');
    back.className = `sideback ${name}`;
    back.textContent = name === 'left' ? '›' : '‹';
    back.title = webText.panels.show;
    back.hidden = true;
    document.body.appendChild(back);
    const hide = (on: boolean) => {
      side.classList.toggle('gone', on);
      side.classList.remove('full');
      back.hidden = !on;
      localStorage.setItem('hide-' + name, on ? '1' : '');
    };
    bar.onclick = e => {
      const target = e.target as HTMLElement;
      const act = target.dataset.act;
      if (act === 'hide') hide(true);
      if (act === 'full') {
        side.classList.toggle('full');
        dispatchEvent(new Event('resize'));
      }
      target.blur();
    };
    back.onclick = () => hide(false);
    if (localStorage.getItem('hide-' + name)) hide(true);
  });
}
