/**
 * Day-by-day results of the AI trader, for the trader page. Pure.
 * Gross P/L comes from fills; net subtracts the assumed slippage each way (as on the scoring page);
 * the LLM cost is the day's model spend, shown beside the trading result.
 */

import { TRADER } from "@/config/trader";
import { grossPl, slippage } from "./scoring";

/**
 * A closed trade whose net P/L is within this many dollars of zero is a breakeven: neither a win
 * nor a loss in the stats (e.g. a stop moved to entry that fills a few cents off). 0.1R.
 */
export const BREAKEVEN_USD = TRADER.riskPerTrade * 0.1;

export type Outcome = "win" | "loss" | "breakeven";
export const outcomeOf = (net: number): Outcome => (net > BREAKEVEN_USD ? "win" : net < -BREAKEVEN_USD ? "loss" : "breakeven");

export interface DailyTrade {
  id: number;
  versionId: number;
  date: string;
  side: "long" | "short";
  qty: number;
  entryPrice: number | null;
  exitPrice: number | null;
  status: string;
  /** Exit time (ISO), used to order the equity curve. */
  exitAt?: string | null;
}

export interface DayResult {
  date: string;
  /** Version ids that traded or made decisions that day, ascending. */
  versionIds: number[];
  /** Trades with an entry fill. */
  filled: number;
  /** Filled trades that have also exited (P/L is counted for these only). */
  closed: number;
  /** Shares across filled trades (for the average size per trade). */
  shares: number;
  wins: number;
  losses: number;
  /** Closed trades within ±BREAKEVEN_USD net: neither wins nor losses. */
  breakevens: number;
  gross: number;
  net: number;
  llmCost: number;
  trades: DailyTrade[];
}

export interface DailyTotals {
  days: number;
  tradingDays: number;
  filled: number;
  closed: number;
  /** Shares across filled trades. */
  shares: number;
  wins: number;
  losses: number;
  breakevens: number;
  /** wins / (wins + losses); breakevens are left out. */
  winRate: number | null;
  gross: number;
  net: number;
  llmCost: number;
  bestDay: { date: string; net: number } | null;
  worstDay: { date: string; net: number } | null;
}

const r2 = (x: number) => Math.round(x * 100) / 100 || 0; // no negative zero

/**
 * One row per date that had a trade or an LLM cost, newest first, plus totals over every row.
 * `costs` is the LLM spend per date (and version, if known).
 */
export function dailyResults(
  trades: DailyTrade[],
  costs: Array<{ date: string; cost: number; versionId?: number }>,
): { days: DayResult[]; totals: DailyTotals } {
  const byDate = new Map<string, DayResult>();
  const day = (date: string) => {
    let d = byDate.get(date);
    if (!d) {
      d = { date, versionIds: [], filled: 0, closed: 0, shares: 0, wins: 0, losses: 0, breakevens: 0, gross: 0, net: 0, llmCost: 0, trades: [] };
      byDate.set(date, d);
    }
    return d;
  };
  const addVersion = (d: DayResult, v: number | undefined) => {
    if (v !== undefined && !d.versionIds.includes(v)) d.versionIds.push(v);
  };

  for (const t of [...trades].sort((a, b) => a.id - b.id)) {
    const d = day(t.date);
    d.trades.push(t);
    addVersion(d, t.versionId);
    if (t.entryPrice === null) continue;
    d.filled++;
    d.shares += t.qty;
    if (t.exitPrice === null) continue;
    d.closed++;
    const g = grossPl({ side: t.side, qty: t.qty, entryPrice: t.entryPrice, exitPrice: t.exitPrice });
    const n = g - slippage(t.qty);
    d.gross += g;
    d.net += n;
    const o = outcomeOf(n);
    if (o === "win") d.wins++;
    else if (o === "loss") d.losses++;
    else d.breakevens++;
  }
  for (const c of costs) {
    if (!(c.cost > 0)) continue;
    const d = day(c.date);
    d.llmCost += c.cost;
    addVersion(d, c.versionId);
  }

  const days = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
  for (const d of days) {
    d.versionIds.sort((a, b) => a - b);
    d.gross = r2(d.gross);
    d.net = r2(d.net);
    d.llmCost = r2(d.llmCost);
  }

  const traded = days.filter((d) => d.closed > 0);
  const sum = (f: (d: DayResult) => number) => days.reduce((a, d) => a + f(d), 0);
  const wins = sum((d) => d.wins);
  const losses = sum((d) => d.losses);
  const breakevens = sum((d) => d.breakevens);
  const closed = sum((d) => d.closed);
  const pick = (better: (a: number, b: number) => boolean) =>
    traded.reduce<{ date: string; net: number } | null>((m, d) => (m === null || better(d.net, m.net) ? { date: d.date, net: d.net } : m), null);

  return {
    days,
    totals: {
      days: days.length,
      tradingDays: traded.length,
      filled: sum((d) => d.filled),
      closed,
      shares: sum((d) => d.shares),
      wins,
      losses,
      breakevens,
      winRate: wins + losses ? wins / (wins + losses) : null,
      gross: r2(sum((d) => d.gross)),
      net: r2(sum((d) => d.net)),
      llmCost: r2(sum((d) => d.llmCost)),
      bestDay: pick((a, b) => a > b),
      worstDay: pick((a, b) => a < b),
    },
  };
}

/** Average shares per filled trade, or null with none. */
export const avgShares = (x: { shares: number; filled: number }) => (x.filled ? x.shares / x.filled : null);

export interface ClosedTrade {
  id: number;
  date: string;
  exitAt: string | null;
  side: "long" | "short";
  net: number;
  outcome: Outcome;
}

export interface TradeStats {
  closed: number;
  wins: number;
  losses: number;
  breakevens: number;
  /** wins / (wins + losses); breakevens are left out. */
  accuracy: number | null;
  /** Net P/L over every closed trade, breakevens included. */
  avgTrade: number | null;
  avgWinner: number | null;
  avgLoser: number | null;
  net: number;
}

export interface EquityPoint {
  id: number;
  date: string;
  exitAt: string | null;
  net: number;
  /** Running net P/L after this trade. */
  equity: number;
}

export interface PeriodPl {
  /** YYYY-MM-DD for days, YYYY-MM for months. */
  key: string;
  net: number;
  trades: number;
}

/** Closed trades, in exit order, with net P/L and outcome. */
export function closedTrades(trades: DailyTrade[]): ClosedTrade[] {
  const out: ClosedTrade[] = [];
  for (const t of trades) {
    if (t.entryPrice === null || t.exitPrice === null) continue;
    const net = grossPl({ side: t.side, qty: t.qty, entryPrice: t.entryPrice, exitPrice: t.exitPrice }) - slippage(t.qty);
    out.push({ id: t.id, date: t.date, exitAt: t.exitAt ?? null, side: t.side, net: r2(net), outcome: outcomeOf(net) });
  }
  const key = (c: ClosedTrade) => c.exitAt ?? `${c.date}T23:59:59Z`;
  return out.sort((a, b) => key(a).localeCompare(key(b)) || a.id - b.id);
}

/** Accuracy and averages over closed trades. Breakevens count toward avgTrade only. */
export function tradeStats(closed: ClosedTrade[]): TradeStats {
  const wins = closed.filter((c) => c.outcome === "win");
  const losses = closed.filter((c) => c.outcome === "loss");
  const avg = (xs: ClosedTrade[]) => (xs.length ? r2(xs.reduce((a, c) => a + c.net, 0) / xs.length) : null);
  return {
    closed: closed.length,
    wins: wins.length,
    losses: losses.length,
    breakevens: closed.length - wins.length - losses.length,
    accuracy: wins.length + losses.length ? wins.length / (wins.length + losses.length) : null,
    avgTrade: avg(closed),
    avgWinner: avg(wins),
    avgLoser: avg(losses),
    net: r2(closed.reduce((a, c) => a + c.net, 0)),
  };
}

/** Running net P/L after each closed trade, so intraday steps show. */
export function equityCurve(closed: ClosedTrade[]): EquityPoint[] {
  let eq = 0;
  return closed.map((c) => {
    eq += c.net;
    return { id: c.id, date: c.date, exitAt: c.exitAt, net: c.net, equity: r2(eq) };
  });
}

/** Net P/L per day (key length 10) or month (key length 7), oldest first; only periods with a closed trade. */
export function plByPeriod(closed: ClosedTrade[], period: "day" | "month"): PeriodPl[] {
  const m = new Map<string, PeriodPl>();
  for (const c of closed) {
    const key = period === "day" ? c.date : c.date.slice(0, 7);
    const p = m.get(key) ?? { key, net: 0, trades: 0 };
    p.net += c.net;
    p.trades++;
    m.set(key, p);
  }
  return [...m.values()].sort((a, b) => a.key.localeCompare(b.key)).map((p) => ({ ...p, net: r2(p.net) }));
}
