/**
 * Data contracts for the panels a module can switch on. A module returns one of these from `hello` and
 * broadcasts updates under the same name; the window renders whatever satisfies the shape.
 */

export interface PortfolioPoint {
  d: string;
  v: number;
}

export interface PortfolioStock {
  t: string;
  name: string;
  shares: number;
  avg: number;
  price: number | null;
  value: number;
  dayPct: number;
  dayPln: number;
  pnlPct: number;
  pnlPln: number;
  divN: number;
  cost?: number;
}

export interface PortfolioEtp {
  t: string;
  name: string;
  short?: string;
  qty: number;
  price: number;
  avgEur: number;
  value: number;
  dayPct: number;
  dayPln: number;
  pnlPct: number;
  pnlPln: number;
  estimated: boolean;
}

export interface PortfolioAllocation {
  key: string;
  label: string;
  value: number;
  share: number;
}

export interface PortfolioSummary {
  costGpw: number;
  pnlGpw: number;
  pnlPctGpw: number;
  pnlEtp?: number;
  divNet: number;
  divYieldGpw: number;
  cash: number;
}

export interface BtcLevel {
  price: number;
  label: string;
}

export interface PortfolioBtc {
  price: number;
  dayPct: number;
  levels: BtcLevel[];
  exposure: number;
}

/** `portfolio` panel: the left column with net worth, positions, allocation and the Bitcoin gauge. */
export interface Portfolio {
  at: number;
  total: number;
  dayPln: number;
  dayPct: number;
  lastSnapshot: PortfolioPoint;
  sinceSnapshot: number;
  peak: number;
  history: PortfolioPoint[];
  allocation: PortfolioAllocation[];
  summary?: PortfolioSummary;
  stocks: PortfolioStock[];
  etps: PortfolioEtp[];
  btc?: PortfolioBtc | null;
  /** Tapping a position opens its card (`position-card.ts`) with these chart ranges, e.g. `["1mo", "1y"]`. */
  cards?: { ranges: string[] };
  [key: string]: unknown;
}

export interface HabitDay {
  date: string;
  due: boolean;
  done: boolean;
  na: boolean;
}

export interface Habit {
  id: string;
  name: string;
  days: string;
  due: boolean;
  done: boolean;
  streak: number;
  consistency30: number | null;
  history: HabitDay[];
}

/** `habits` panel: the habits tab. `connected: false` shows the connect hint from `ui.habits`. */
export interface HabitsState {
  connected: boolean;
  error?: string;
  habits?: Habit[];
  due?: number;
  done?: number;
  perfectDays?: number;
}

export interface FunnelLead {
  name: string;
  last: string;
}

/** `funnel` panel: the sales funnel inside the project named by `ui.funnelProject`. */
export interface Funnel {
  firms: number;
  contacted: number;
  replied: number;
  interested: number;
  clients: number;
  contactedLast7: number;
  stages: Record<string, number>;
  hot: FunnelLead[];
}

/** `player` panel: the music widget in the header; `null` hides it. */
export interface Player {
  playing: boolean;
  track: string;
  artist: string;
}

export interface Panels {
  portfolio?: Portfolio | null;
  habits?: HabitsState | null;
  funnel?: Funnel | null;
  player?: Player | null;
}
