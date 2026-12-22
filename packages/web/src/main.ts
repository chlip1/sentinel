import { language, webText } from '@shared/locales';
import { isActiveStatus } from '@shared/protocol';

import { tick } from './audio/levels';
import { initMic } from './audio/mic';
import { audio, onAudio } from './audio/playback';
import { initTalking } from './audio/talking';
import { initDesktop } from './desktop';
import { $ } from './dom';
import { MOBILE, params } from './env';
import { initKeyboard } from './keyboard';
import { setupMobile } from './mobile/setup';
import { clientLog, connect, send } from './net/socket';
import { holdWhileShown, initReactor } from './reactor/reactor';
import { S } from './state';
import { initAgentModal } from './ui/agent-modal';
import { initAttachments, placeAttachments } from './ui/attachments';
import { bootStep } from './ui/boot';
import { initControls } from './ui/controls';
import { initHistory } from './ui/conversation';
import { initDeck } from './ui/deck';
import { initGate } from './ui/gate';
import { renderState, setChip } from './ui/header';
import { initHud } from './ui/hud';
import { onMessage } from './ui/messages';
import { initPalette } from './ui/palette';
import { initPortfolio } from './ui/portfolio';
import { initQueue } from './ui/queue';
import { initSidePanels } from './ui/side-panels';
import { initTabs } from './ui/tabs';
import { initTerminal } from './ui/terminal';
import { renderTasks } from './ui/team';
import { initTodos } from './ui/todos';

document.body.classList.toggle('mobile', MOBILE);
await initReactor($<HTMLCanvasElement>('scene'), $('labels'));
holdWhileShown($('modal'));

addEventListener('error', e => clientLog('error: ' + e.message));
addEventListener('unhandledrejection', e => clientLog('rejection: ' + ((e.reason as Error)?.message || e.reason)));

initHud();
initPortfolio();
initDeck();
initAgentModal();
initTabs();
initTodos();
initQueue();
initControls();
initPalette();
initTerminal();
initHistory();
initMic();
tick();
initKeyboard();
initGate();
initDesktop();

setInterval(() => {
  $('clock').textContent = new Date().toLocaleString(language.tag, {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  if (S.tasks.own.some(t => isActiveStatus(t.status)) || !$('agentDeck').hidden || S.tab === 'queue') renderTasks();
}, 1000);

if (params.has('preview') || params.has('terminal')) {
  $('gate').hidden = true;
  document.body.classList.add('awake');
}
if (params.has('continuous')) S.continuous = true;
if (params.has('autostart')) setTimeout(() => $('wake').click(), 800);

connect({
  onMessage,
  onAudio: buf => void onAudio(buf),
  onOpen: () => {
    S.online = true;
    bootStep('link');
    send({ type: 'audioOut', on: audio.ready && !(MOBILE && document.hidden) });
  },
  onClose: () => {
    S.online = false;
    bootStep('link', false);
    renderState();
    setChip('speechChip', '', webText.state.reconnecting);
  },
});

initAttachments();
initSidePanels();
initTalking();
placeAttachments();
if (MOBILE) setupMobile();
