import { describe, expect, it } from "vitest"

import krPrices from "@/lib/trend-signal/__fixtures__/prices-20261208.json"
import usPrices from "@/lib/trend-signal/__fixtures__/prices-us-20261207.json"
import { trendSignalConfig } from "@/lib/trend-signal/config"
import { buildTickerView, deriveTrendState, groupByMarket } from "@/lib/trend-signal/view-model"
import type { DailyPrice, StrategyResult, TrendTickerConfig } from "@/lib/types/trend-signal"

const fixtures: Record<string, DailyPrice[]> = { ...krPrices, ...usPrices }
const tickerOf = (code: string): TrendTickerConfig => {
  const ticker = trendSignalConfig.tickers.find((t) => t.code === code)
  if (!ticker) throw new Error(code)
  return ticker
}
// 기존 기준값(요구사항 12장)은 추세 규칙으로 확인한다
const view = (code: string) => buildTickerView(tickerOf(code), fixtures[code], trendSignalConfig, "trend")

describe("buildTickerView", () => {
  it("요약 카드 값이 기준값과 같다 (삼성전자 12/8)", () => {
    const { summary, currency } = view("005930")
    expect(currency).toBe("KRW")
    expect(summary).not.toBeNull()
    expect(summary?.date).toBe("2026-12-08")
    expect(summary?.close).toBe(183800)
    expect(Math.round(summary?.ma5 ?? 0)).toBe(190920)
    expect(Math.round(summary?.ma20 ?? 0)).toBe(190465)
    expect(summary?.trendState).toEqual({ kind: "watching", signalDate: "2026-10-08" })
    expect((summary!.backtest.strategy.totalReturn * 100).toFixed(1)).toBe("64.6")
  })

  it("등락률은 전 거래일 종가 대비", () => {
    const prices = fixtures["005930"]
    const prev = prices[prices.length - 2].close
    expect(view("005930").summary?.changeRate).toBeCloseTo(183800 / prev - 1, 10)
  })

  it("워밍업 구간은 차트·신호 내역에 없다", () => {
    const { points, events } = view("396500")
    expect(points[0].date >= "2026-01-01").toBe(true)
    expect(events.every((event) => event.date >= "2026-01-01")).toBe(true)
  })

  it("신호 내역은 최신순, 신호 횟수가 기준값과 같고 추세 신호를 포함한다", () => {
    const { events, points } = view("396500")
    const dates = events.map((event) => event.date)
    expect([...dates].sort().reverse()).toEqual(dates)
    const count = (kind: string) => events.filter((event) => event.signals.some((s) => s === kind)).length
    expect([count("buy5"), count("up20"), count("break20")]).toEqual([31, 11, 11])
    expect(events.find((event) => event.date === "2026-10-12")?.signals).toContain("trendSell")
    // 신호가 있는 날만 내역에 들어간다
    expect(events.length).toBe(points.filter((point) => point.signals.length > 0).length)
  })

  it("최근 개별 신호에는 추세 신호를 섞지 않는다", () => {
    const latest = view("000660").summary?.latestSignal
    expect(latest).not.toBeNull()
    expect(latest?.signals.every((s) => s !== "trendBuy" && s !== "trendSell")).toBe(true)
  })

  it("미국 종목은 USD", () => {
    const qld = view("QLD")
    expect(qld.currency).toBe("USD")
    expect(qld.summary?.close).toBe(70.08)
  })

  it("시세가 없으면 안내 메시지", () => {
    const empty = buildTickerView(tickerOf("SOXX"), [], trendSignalConfig)
    expect(empty.summary).toBeNull()
    expect(empty.message).toBeTruthy()
  })
})

describe("deriveTrendState", () => {
  const base: StrategyResult = { days: [], signals: [], trades: [], finalPosition: 0 }

  it("신호가 없으면 관망", () => {
    expect(deriveTrendState(base)).toEqual({ kind: "watching", signalDate: null })
  })

  it("마지막 날 신호면 다음 거래일 매매", () => {
    expect(
      deriveTrendState({ ...base, signals: [{ date: "2026-12-08", side: "buy", pendingNextDay: true }] })
    ).toEqual({ kind: "pendingBuy", signalDate: "2026-12-08" })
  })

  it("보유 중이면 매수 신호일", () => {
    expect(
      deriveTrendState({
        ...base,
        finalPosition: 1,
        signals: [{ date: "2026-11-02", side: "buy", pendingNextDay: false }],
      })
    ).toEqual({ kind: "holding", signalDate: "2026-11-02" })
  })
})

describe("groupByMarket", () => {
  it("국내 3 / 미국 6 순서로 묶고 시장별 마지막 거래일을 구한다", () => {
    const views = trendSignalConfig.tickers.map((t) => buildTickerView(t, fixtures[t.code], trendSignalConfig))
    const markets = groupByMarket(views)
    expect(markets.map((m) => [m.market, m.label, m.tickers.length, m.lastDate])).toEqual([
      ["KR", "국내", 3, "2026-12-08"],
      ["US", "미국", 6, "2026-12-07"],
    ])
  })
})
