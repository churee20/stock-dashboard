import { describe, expect, it } from "vitest"

import krPrices from "@/lib/trend-signal/__fixtures__/prices-20261208.json"
import usPrices from "@/lib/trend-signal/__fixtures__/prices-us-20261207.json"
import { analyzeTrend } from "@/lib/trend-signal/backtest"
import type { DailyPrice, TrendAnalysis, TrendSignalParams } from "@/lib/types/trend-signal"

// 요구사항 10절 기준값 조건: 기본 파라미터, 수수료 0, sell_buffer 0
const params: TrendSignalParams = {
  shortMa: 5,
  longMa: 20,
  slopeLookback: 5,
  sellBuffer: 0,
  feeRate: 0,
}
const START_DATE = "2026-01-01"

const fixtures: Record<string, DailyPrice[]> = { ...krPrices, ...usPrices }

function analyze(ticker: string): TrendAnalysis {
  const prices = fixtures[ticker]
  if (!prices) throw new Error(`fixture에 없는 종목: ${ticker}`)
  return analyzeTrend(prices, params, START_DATE)
}

// 기준값 표기(소수 1자리 %)와 같은 방식으로 비교한다
const percent1 = (ratio: number) => (ratio * 100).toFixed(1)

function summarize(result: TrendAnalysis) {
  const { points, strategy, backtest } = result
  const count = (key: "buy5" | "up20" | "break20") => points.filter((point) => point[key]).length
  const lastSignal = strategy.signals[strategy.signals.length - 1]

  return {
    signalCounts: [count("buy5"), count("up20"), count("break20")],
    totalReturn: percent1(backtest.strategy.totalReturn),
    maxDrawdown: percent1(backtest.strategy.maxDrawdown),
    state: strategy.finalPosition === 1 ? "보유" : "관망",
    lastSignal: lastSignal ? `${lastSignal.side === "buy" ? "매수" : "매도"} ${lastSignal.date}` : null,
  }
}

describe("요구사항 10절 기준값 (국내, 2026-01-02 ~ 2026-12-08)", () => {
  it.each([
    ["396500", 27057, 25850],
    ["005930", 190920, 190465],
    ["000660", 1270200, 1184450],
  ])("%s 12/8 MA5·MA20", (ticker, expectedMa5, expectedMa20) => {
    const last = analyze(ticker).points.at(-1)
    expect(last?.date).toBe("2026-12-08")
    expect(Math.round(last?.ma5 ?? 0)).toBe(expectedMa5)
    expect(Math.round(last?.ma20 ?? 0)).toBe(expectedMa20)
  })

  it.each([
    ["396500", [31, 11, 11], "57.3", "-31.1", "매도 2026-10-12"],
    ["005930", [28, 13, 14], "64.6", "-27.9", "매도 2026-10-08"],
    ["000660", [31, 14, 14], "200.5", "-27.2", "매도 2026-10-06"],
  ])("%s 신호 횟수와 추세 백테스트", (ticker, signalCounts, totalReturn, maxDrawdown, lastSignal) => {
    expect(summarize(analyze(ticker))).toEqual({
      signalCounts,
      totalReturn,
      maxDrawdown,
      state: "관망",
      lastSignal,
    })
  })

  it("워밍업 구간은 결과에 포함되지 않는다", () => {
    const result = analyze("005930")
    expect(result.points[0].date).toBe("2026-01-02")
    expect(result.strategy.days[0].date).toBe("2026-01-02")
    expect(result.backtest.buyAndHold).not.toBeNull()
  })
})

describe("미국 종목 회귀 기준 (012-1 계산값, 2026-01-02 ~ 2026-12-07 ET)", () => {
  it.each([
    ["QLD", [29, 18, 18], "9.2", "-20.4", "매도 2026-10-14"],
    ["USD", [30, 13, 13], "-1.8", "-36.4", "매도 2026-10-12"],
    ["SOXL", [27, 14, 14], "95.0", "-53.5", "매도 2026-10-09"],
    ["SOXX", [31, 13, 13], "38.3", "-21.7", "매도 2026-10-12"],
    ["QQQM", [29, 17, 17], "3.9", "-11.0", "매도 2026-10-14"],
    ["SPYM", [32, 19, 19], "-0.0", "-6.7", "매도 2026-10-14"],
  ])("%s", (ticker, signalCounts, totalReturn, maxDrawdown, lastSignal) => {
    expect(summarize(analyze(ticker))).toEqual({
      signalCounts,
      totalReturn,
      maxDrawdown,
      state: "관망",
      lastSignal,
    })
  })
})
