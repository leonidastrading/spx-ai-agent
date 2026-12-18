import { describe, expect, it } from "vitest";
import { avgShares, BREAKEVEN_USD, closedTrades, dailyResults, equityCurve, outcomeOf, plByPeriod, tradeStats, type DailyTrade } from "@/lib/trader/daily";

const t = (p: Partial<DailyTrade> & Pick<DailyTrade, "id" | "date">): DailyTrade => ({
  versionId: 3, side: "long", qty: 15, entryPrice: 600, exitPrice: 601, status: "closed", ...p,
});

describe("trader daily results", () => {
  const { days, totals } = dailyResults(
    [
      // Today's screenshot: short 15 at 628.06, stopped at 628.87 → −$12.15 gross.
      t({ id: 9, date: "2026-11-20", side: "short", entryPrice: 628.06, exitPrice: 628.87 }),
      t({ id: 7, date: "2026-11-19", side: "long", entryPrice: 620, exitPrice: 622 }), // +30
      t({ id: 8, date: "2026-11-19", side: "short", entryPrice: 621, exitPrice: 622 }), // −15
      t({ id: 6, date: "2026-11-18", entryPrice: null, exitPrice: null, status: "failed" }),
      t({ id: 5, date: "2026-11-18", versionId: 2, entryPrice: 610, exitPrice: null, status: "open" }),
    ],
    [
      { date: "2026-11-20", cost: 1.57, versionId: 3 },
      { date: "2026-11-19", cost: 1.2, versionId: 3 },
      { date: "2026-11-17", cost: 0.9, versionId: 2 }, // a day with decisions but no trades
      { date: "2026-11-16", cost: 0 }, // nothing at all: no row
    ],
  );

  it("one row per day with a trade or LLM cost, newest first", () => {
    expect(days.map((d) => d.date)).toEqual(["2026-11-20", "2026-11-19", "2026-11-18", "2026-11-17"]);
  });

  it("gross from fills, net after $0.01/share slippage each way", () => {
    expect(days[0]).toMatchObject({ closed: 1, wins: 0, losses: 1, gross: -12.15, net: -12.45, llmCost: 1.57, versionIds: [3] });
    expect(days[1]).toMatchObject({ filled: 2, closed: 2, wins: 1, losses: 1, gross: 15, net: 14.4 });
    expect(days[1].trades.map((x) => x.id)).toEqual([7, 8]);
  });

  it("counts unfilled and still-open trades but no P/L for them", () => {
    expect(days[2]).toMatchObject({ filled: 1, closed: 0, gross: 0, net: 0, versionIds: [2, 3] });
    expect(days[3]).toMatchObject({ filled: 0, closed: 0, llmCost: 0.9, versionIds: [2] });
  });

  it("totals over every day", () => {
    expect(totals).toMatchObject({
      days: 4, tradingDays: 2, filled: 4, closed: 3, shares: 60, wins: 1, losses: 2, breakevens: 0,
      gross: 2.85, net: 1.95, llmCost: 3.67,
      bestDay: { date: "2026-11-19", net: 14.4 }, worstDay: { date: "2026-11-20", net: -12.45 },
    });
    expect(totals.winRate).toBeCloseTo(1 / 3, 6);
  });

  it("average shares per filled trade", () => {
    expect(avgShares(totals)).toBe(15);
    expect(days[1].shares).toBe(30);
    expect(avgShares(days[3])).toBeNull();
  });

  it("is empty without data", () => {
    expect(dailyResults([], [])).toEqual({
      days: [],
      totals: { days: 0, tradingDays: 0, filled: 0, closed: 0, shares: 0, wins: 0, losses: 0, breakevens: 0, winRate: null, gross: 0, net: 0, llmCost: 0, bestDay: null, worstDay: null },
    });
  });

  it("a stop near entry that fills a few cents off is a breakeven, not a loss", () => {
    // short 15 at 628.06, out at 628.20 → −$2.10 gross, −$2.40 net
    const r = dailyResults([t({ id: 1, date: "2026-12-11", side: "short", entryPrice: 628.06, exitPrice: 628.2 })], []);
    expect(r.days[0]).toMatchObject({ wins: 0, losses: 0, breakevens: 1, net: -2.4 });
    expect(r.totals.winRate).toBeNull();
  });
});

describe("trade stats, equity curve and period P/L", () => {
  const trades: DailyTrade[] = [
    t({ id: 4, date: "2026-12-01", qty: 10, entryPrice: 600, exitPrice: 605, exitAt: "2026-12-01T15:10:00Z" }), // +50 − 0.2 = 49.8 win
    t({ id: 3, date: "2026-11-28", qty: 10, entryPrice: 600, exitPrice: 597, exitAt: "2026-11-28T16:00:00Z" }), // −30.2 loss
    t({ id: 2, date: "2026-11-28", qty: 10, entryPrice: 600, exitPrice: 600.3, exitAt: "2026-11-28T14:45:00Z" }), // +2.8 breakeven
    t({ id: 5, date: "2026-12-01", qty: 10, side: "short", entryPrice: 606, exitPrice: 604, exitAt: "2026-12-01T17:30:00Z" }), // +19.8 win
    t({ id: 6, date: "2026-12-02", entryPrice: 600, exitPrice: null, status: "open" }), // open: ignored
  ];
  const closed = closedTrades(trades);

  it("orders closed trades by exit time and classifies them", () => {
    expect(closed.map((c) => [c.id, c.net, c.outcome])).toEqual([[2, 2.8, "breakeven"], [3, -30.2, "loss"], [4, 49.8, "win"], [5, 19.8, "win"]]);
  });

  it("breakevens are neither wins nor losses, but count in the average trade", () => {
    expect(tradeStats(closed)).toEqual({
      closed: 4, wins: 2, losses: 1, breakevens: 1,
      accuracy: 2 / 3, avgTrade: 10.55, avgWinner: 34.8, avgLoser: -30.2, net: 42.2,
    });
    expect(tradeStats([])).toMatchObject({ closed: 0, accuracy: null, avgTrade: null, avgWinner: null, avgLoser: null, net: 0 });
  });

  it("threshold is 0.1R either side of zero", () => {
    expect(BREAKEVEN_USD).toBe(5);
    expect([outcomeOf(5), outcomeOf(-5), outcomeOf(5.01), outcomeOf(-5.01)]).toEqual(["breakeven", "breakeven", "win", "loss"]);
  });

  it("equity steps after every trade", () => {
    expect(equityCurve(closed).map((p) => p.equity)).toEqual([2.8, -27.4, 22.4, 42.2]);
  });

  it("sums by day and by month, oldest first", () => {
    expect(plByPeriod(closed, "day")).toEqual([{ key: "2026-11-28", net: -27.4, trades: 2 }, { key: "2026-12-01", net: 69.6, trades: 2 }]);
    expect(plByPeriod(closed, "month")).toEqual([{ key: "2026-11", net: -27.4, trades: 2 }, { key: "2026-12", net: 69.6, trades: 2 }]);
  });
});
