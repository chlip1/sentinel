/**
 * The card of one position in the `portfolio` panel. A module that sets `Portfolio.cards` answers
 * `GET /api/portfolio/card?t=<ticker>` with `PositionCard` and `GET /api/portfolio/chart?t=<ticker>&range=<range>`
 * with `PriceChart`. The window calculates no figures of its own: it shows what a section has, or "no data".
 */

/** Where the figures of a section come from. Times are ISO; without an offset they are shown as written. */
export interface CardSource {
  name: string;
  url?: string;
  /** The day or moment the figures are from. */
  at?: string | null;
  /** The financial report behind them, e.g. "2026/Q3". */
  report?: string | null;
  /** When the module read the source. */
  readAt?: number;
}

/** `data: null` shows "no data"; `failed` adds that the source could not be read. */
export interface CardSection<T> {
  /** Several when the figures combine sources, e.g. the owner's records and the market price. */
  source?: CardSource | CardSource[];
  data: T | null;
  failed?: boolean;
}

export interface CardQuote {
  price: number;
  currency: string;
  dayPct: number | null;
}

export interface CardRange {
  low: number;
  high: number;
  currency: string;
}

export interface CardHolding {
  quantity: number;
  average: number;
  currency: string;
  cost: number;
  value: number | null;
  result: number | null;
  resultPct: number | null;
  dayResult: number | null;
  /** Net dividends a year in the owner's currency, as recorded by the owner. */
  netDividendYear: number | null;
}

/** The window names the keys it knows (`webText.positionCard.figures`) and falls back to `label`. */
export interface CardMetric {
  key: string;
  label: string;
  value: number;
  /** `share` is a fraction shown as a percentage. */
  unit: 'ratio' | 'share' | 'money';
  currency?: string;
}

export interface CardResults {
  period: string;
  currency: string;
  /** `change`: a fraction against the same period a year earlier. */
  rows: { key: string; label: string; value: number; change: number | null }[];
}

export interface CardDividendPayment {
  amount: number | null;
  advance: boolean;
  /** `paid`, or the source's own word. */
  status: string;
  lastDayWithRight: string | null;
  paidOn: string | null;
}

export interface CardDividend {
  /** The year the profit is from. */
  year: string;
  perShare: number;
  currency: string;
  payments: CardDividendPayment[];
}

export interface CardLink {
  at: string;
  title: string;
  url: string | null;
}

/** A section left out is not shown at all. */
export interface PositionCard {
  t: string;
  name: string;
  sector?: string | null;
  quote?: CardSection<CardQuote>;
  range?: CardSection<CardRange>;
  own?: CardSection<CardHolding>;
  metrics?: CardSection<CardMetric[]>;
  results?: CardSection<CardResults>;
  dividends?: CardSection<CardDividend[]>;
  reports?: CardSection<CardLink[]>;
  news?: CardSection<CardLink[]>;
}

/** Points are `[time in ms, price]`, oldest first. */
export interface PriceChart extends CardSection<{ currency: string; points: [number, number][] }> {
  range: string;
}
