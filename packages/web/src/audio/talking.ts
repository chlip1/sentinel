import { send } from '../net/socket';
import { S } from '../state';

const POLL_MS = 150;
const RELEASE_MS = 1500;

/** Tells the server while someone talks (the user or Sentinel), e.g. so a music module can turn the volume down. */
export function initTalking(): void {
  let talking = false;
  let talkOff: ReturnType<typeof setTimeout> | null = null;
  setInterval(() => {
    const now = !!(S.ptt || S.speaking);
    if (now) {
      if (talkOff) clearTimeout(talkOff);
      talkOff = null;
      if (!talking) send({ type: 'talking', on: (talking = true) });
    } else if (talking && !talkOff) {
      talkOff = setTimeout(() => {
        talkOff = null;
        send({ type: 'talking', on: (talking = false) });
      }, RELEASE_MS);
    }
  }, POLL_MS);
}
