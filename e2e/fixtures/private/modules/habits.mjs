// e2e fixture module: habits for today with a short history, toggled in memory.
import text from '../../locales/index.mjs';

const DAY = 86_400_000;
const iso = t => new Date(t).toISOString().slice(0, 10);

function history(seed) {
  return Array.from({ length: 14 }, (_, i) => {
    const date = iso(Date.now() - (13 - i) * DAY);
    const due = (i + seed) % 7 !== 6;
    return { date, due, done: due && (i * 3 + seed) % 4 !== 0, na: i < seed };
  });
}

export default function setup(ctx) {
  const habits = [
    {
      id: 'h1',
      ...text.habits.meditation,
      due: true,
      done: true,
      streak: 6,
      consistency30: 87,
      history: history(0),
    },
    {
      id: 'h2',
      ...text.habits.reading,
      due: true,
      done: false,
      streak: 2,
      consistency30: 64,
      history: history(1),
    },
    {
      id: 'h3',
      ...text.habits.swimming,
      due: false,
      done: false,
      streak: 0,
      consistency30: null,
      history: history(2),
    },
  ];
  const data = () => {
    const due = habits.filter(h => h.due);
    return { connected: true, habits, due: due.length, done: due.filter(h => h.done).length, perfectDays: 3 };
  };
  return {
    name: 'habits',
    hello: () => ({ habits: data() }),
    onMessage(msg) {
      if (msg.type !== 'habit') return false;
      if (msg.op === 'check') {
        const h = habits.find(x => x.id === msg.id);
        if (h) h.done = !!msg.done;
      }
      ctx.broadcast({ type: 'habits', data: data() });
      return true;
    },
  };
}
