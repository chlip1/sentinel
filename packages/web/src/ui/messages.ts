import { webText } from '@shared/locales';
import type { ServerMessage } from '@shared/protocol';

import { $ } from '../dom';
import { params } from '../env';
import { reactor } from '../reactor/reactor';
import { S } from '../state';
import { addActivity } from './activity';
import { addApprovalOutput, followApproval, showApproval } from './approval';
import { bootStep } from './boot';
import { followBuild } from './build';
import { BLOCK, renderHistory, renderReply, showQuestion } from './conversation';
import { selfDone, selfStep } from './deck';
import { renderBrain, renderVoice, renderVoiceOptions, setChip, updateState } from './header';
import { applyHello, showPullRequests } from './hello';
import { renderHabits } from './habits';
import { showHud } from './hud';
import { followLanguage } from './language';
import { renderLimits } from './limits';
import { renderPlayer } from './player';
import { renderPortfolio } from './portfolio';
import { renderPullRequests } from './pull-requests';
import { renderFunnel } from './projects';
import { renderReminders } from './reminders';
import { renderTasks } from './team';
import { toast } from './toasts';
import { renderTodos } from './todos';

/** Applies a message from the server to the window. */
export function onMessage(m: ServerMessage): void {
  switch (m.type) {
    case 'hello':
      S.agents = m.agents;
      reactor.setAgents(m.agents);
      if (followLanguage(m.settings.language) || followBuild(m.build)) return;
      S.settings = m.settings;
      applyHello(m);
      renderBrain(m.brain);
      renderTasks(m.tasks);
      renderTodos(m.todos);
      renderPlayer(m.player);
      $('worklog').textContent = '';
      (m.feed || []).forEach(addActivity);
      if (m.hud) showHud(m.hud, params.has('hud'));
      if (m.portfolio) renderPortfolio(m.portfolio);
      if (m.funnel) renderFunnel(m.funnel);
      renderVoiceOptions(m.voices);
      renderVoice();
      renderReminders(m.reminders || []);
      S.habits = m.habits;
      renderHabits();
      renderLimits(m.limits);
      followApproval(m.approval);
      renderPullRequests(m.pullRequests);
      break;
    case 'brain':
      renderBrain(m.status);
      break;
    case 'speech':
      bootStep('speech');
      setChip('speechChip', 'on', webText.settings.speech(m.stt === 'whisper' ? 'Whisper' : 'Parakeet'));
      break;
    case 'player':
      renderPlayer(m.data);
      break;
    case 'user':
      showQuestion(m.text);
      S.reply = '';
      renderReply(true);
      S.thinking = true;
      S.hearing = false;
      updateState();
      break;
    case 'hearing':
      S.hearing = true;
      updateState();
      break;
    case 'stt':
      S.hearing = false;
      if (!m.text) updateState();
      break;
    case 'reply':
      S.reply += m.delta === '\n\n' ? BLOCK : m.delta;
      renderReply(true);
      break;
    case 'replyEnd':
      selfDone();
      S.thinking = false;
      renderReply(false);
      updateState();
      break;
    case 'activity':
      addActivity(m.item);
      if (m.item.kind === 'tool') {
        reactor.spark();
        selfStep(m.item.text);
      }
      break;
    case 'tasks':
      renderTasks(m.list);
      break;
    case 'pullRequests':
      showPullRequests(!!m.data);
      renderPullRequests(m.data);
      break;
    case 'todos':
      renderTodos(m.list);
      break;
    case 'hud':
      if (m.hud) showHud(m.hud, true);
      else $('hud').hidden = true;
      break;
    case 'portfolio':
      renderPortfolio(m.data);
      break;
    case 'funnel':
      renderFunnel(m.data);
      break;
    case 'settings':
      if (followLanguage(m.settings.language)) return;
      S.settings = m.settings;
      renderVoice();
      break;
    case 'habits':
      S.habits = m.data;
      renderHabits();
      break;
    case 'toast':
      toast(m);
      break;
    case 'reminders':
      renderReminders(m.list);
      break;
    case 'limits':
      renderLimits(m.limits);
      break;
    case 'approval':
      showApproval(m.approval);
      break;
    case 'approvalOutput':
      addApprovalOutput(m.id, m.text);
      break;
    case 'history':
      renderHistory(m.list);
      break;
  }
}
