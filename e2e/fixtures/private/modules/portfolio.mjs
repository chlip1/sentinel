// e2e fixture module: a static, invented portfolio for the left panel.
import text from '../../locales/index.mjs';

const DAY = 86_400_000;

function portfolio() {
  const year = new Date().getFullYear();
  const history = [
    { d: `${year - 1}-11-30`, v: 182000 },
    { d: `${year}-01-31`, v: 190500 },
    { d: `${year}-03-31`, v: 187200 },
    { d: `${year}-05-31`, v: 198400 },
    { d: `${year}-07-31`, v: 204100 },
    { d: `${year}-09-30`, v: 211800 },
  ];
  const stocks = [
    {
      t: 'AAA',
      name: 'Alfa Energia',
      shares: 120,
      avg: 41.5,
      price: 48.2,
      value: 5784,
      dayPct: 0.012,
      dayPln: 68.6,
      pnlPct: 0.161,
      pnlPln: 804,
      divN: 310,
    },
    {
      t: 'BBB',
      name: 'Beta Bank',
      shares: 300,
      avg: 62.1,
      price: 59.8,
      value: 17940,
      dayPct: -0.004,
      dayPln: -72,
      pnlPct: -0.037,
      pnlPln: -690,
      divN: 1220,
    },
    {
      t: 'CCC',
      name: 'Gamma Software',
      shares: 40,
      avg: 210,
      price: 265.5,
      value: 10620,
      dayPct: 0.021,
      dayPln: 218,
      pnlPct: 0.264,
      pnlPln: 2220,
      divN: 0,
    },
  ];
  const etps = [
    {
      t: 'BTCE',
      name: 'Bitcoin ETP',
      short: 'Bitcoin ETP',
      qty: 12.5,
      price: 61.2,
      avgEur: 48.0,
      value: 3381,
      dayPct: 0.031,
      dayPln: 101,
      pnlPct: 0.275,
      pnlPln: 729,
      estimated: true,
    },
    {
      t: 'WRLD',
      name: 'iShares MSCI World (Acc)',
      qty: 80,
      price: 101.4,
      avgEur: 92.0,
      value: 35860,
      dayPct: 0.003,
      dayPln: 107,
      pnlPct: 0.102,
      pnlPln: 3324,
      estimated: false,
    },
  ];
  const total = 214600;
  return {
    at: Date.parse(`${year}-12-20T10:30:00`),
    total,
    dayPln: 422.6,
    dayPct: 0.00197,
    lastSnapshot: history.at(-1),
    sinceSnapshot: total - history.at(-1).v,
    peak: 216000,
    history,
    allocation: [
      { key: 'stocks', label: text.portfolio.stocks, value: 34344, share: 0.16 },
      { key: 'btc', label: 'Bitcoin', value: 12000, share: 0.056 },
      { key: 'wrld', label: text.portfolio.world, value: 35860, share: 0.167 },
      { key: 'deposit', label: text.portfolio.deposit, value: 132396, share: 0.617 },
    ],
    summary: {
      costGpw: 32010,
      pnlGpw: 2334,
      pnlPctGpw: 0.073,
      pnlEtp: 4053,
      divNet: 1530,
      divYieldGpw: 0.0445,
      cash: 132396,
    },
    stocks,
    etps,
    statics: [{ n: text.portfolio.deposit, v: 132396 }],
    fx: { EURPLN: 4.25, USDPLN: 3.98 },
    btc: {
      price: 87250,
      dayPct: 0.024,
      exposure: 12000,
      levels: [
        { price: 70000, label: text.portfolio.levels[0] },
        { price: 60000, label: text.portfolio.levels[1] },
      ],
    },
    expires: Date.now() + DAY,
    cards: { ranges: ['1mo', '1y'] },
  };
}

const SOURCE = { name: 'Example Exchange', url: 'https://example.com/quotes', at: '2026-12-18T17:00' };

/** An invented card: the first stock has every section, one of them unreadable; the other positions have no data. */
function card(p, position) {
  const quantity = position.shares ?? position.qty;
  const average = position.avg ?? position.avgEur;
  const currency = position.shares ? 'PLN' : 'EUR';
  const value = quantity * position.price;
  const cost = quantity * average;
  const full = position === p.stocks[0];
  const section = data => ({ source: SOURCE, data: full ? data : null });
  return {
    t: position.t,
    name: position.name,
    sector: full ? 'Energy' : null,
    quote: { source: SOURCE, data: { price: position.price, currency, dayPct: position.dayPct } },
    range: { source: SOURCE, data: { low: position.price * 0.7, high: position.price * 1.2, currency } },
    own: {
      source: { name: 'positions.json', at: '2026-12-01' },
      data: {
        quantity,
        average,
        currency,
        cost,
        value,
        result: value - cost,
        resultPct: value / cost - 1,
        dayResult: null,
        netDividendYear: position.divN || null,
      },
    },
    metrics: section([
      { key: 'pe', label: 'P/E', value: 11.2, unit: 'ratio' },
      { key: 'roe', label: 'ROE', value: 0.143, unit: 'share' },
      { key: 'marketCap', label: 'Market cap', value: 1_250_000_000, unit: 'money', currency: 'PLN' },
      { key: 'custom', label: 'A ratio the window does not know', value: 3, unit: 'ratio' },
    ]),
    results: section({
      period: '2026/Q3',
      currency: 'PLN',
      rows: [{ key: 'revenue', label: 'Revenue', value: 312_000_000, change: 0.081 }],
    }),
    dividends: section([
      {
        year: '2025',
        perShare: 2.58,
        currency: 'PLN',
        payments: [
          { amount: 1.58, advance: false, status: 'paid', lastDayWithRight: '2026-06-10', paidOn: '2026-06-24' },
          { amount: 1, advance: true, status: 'paid', lastDayWithRight: '2025-11-10', paidOn: '2025-11-24' },
        ],
      },
    ]),
    reports: section([{ at: '2026-11-14T08:05', title: 'Results for Q3 2026', url: 'https://example.com/report' }]),
    news: { source: SOURCE, data: null, failed: true },
  };
}

function chart(position, range) {
  const count = range === '1mo' ? 21 : 250;
  const end = Date.parse('2026-12-18T17:00:00Z');
  const points = Array.from({ length: count }, (_, i) => {
    const left = count - 1 - i;
    return [end - left * DAY, position.price * (1 - left * 0.001 + Math.sin(left / 9) * 0.04)];
  });
  return { range, source: SOURCE, data: { currency: position.shares ? 'PLN' : 'EUR', points } };
}

export default function setup(ctx) {
  const last = portfolio();
  return {
    name: 'portfolio',
    persona: [text.portfolio.persona],
    briefing: ['portfolio'],
    describe: { portfolio: text.portfolio.step },
    tools: [{ name: 'portfolio', description: text.portfolio.tool, method: 'GET', path: '/api/portfolio', input: {} }],
    hello: () => ({ portfolio: last }),
    refresh: () => ctx.broadcast({ type: 'portfolio', data: last }),
    routes(req, res, { path, url, send }) {
      if (path === '/api/portfolio/card' || path === '/api/portfolio/chart') {
        const position = [...last.stocks, ...last.etps].find(x => x.t === url.searchParams.get('t'));
        if (!position) send(404, 'no such position');
        else send(200, path.endsWith('card') ? card(last, position) : chart(position, url.searchParams.get('range')));
        return true;
      }
      if (path !== '/api/portfolio') return false;
      send(200, last);
      return true;
    },
  };
}
