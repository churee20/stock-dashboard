import { describe, expect, it } from "vitest"

import tigerPrices from "@/lib/trend-signal/__fixtures__/tiger-ohlcv-20261210.json"
import { analyzeEPlanCandle } from "@/lib/trend-signal/backtest"
import { computeIndicators } from "@/lib/trend-signal/indicators"
import { runSignalStrategy } from "@/lib/trend-signal/strategy"
import type { DailyPrice, SignalReason, StrategySignal, TrendSignalParams } from "@/lib/types/trend-signal"

// 지침 8-2 실데이터 확인값: TIGER 반도체TOP10, 2025-12-10 ~ 2026-12-10 (DB 확정 종가, OHLCV 포함)
// 지침 표의 12/10 값은 장중 가격이라, 12/10은 같은 데이터로 참조 구현(지침 7장)을 돌린 값과 비교한다
const prices = tigerPrices as DailyPrice[]

const params: TrendSignalParams = { shortMa: 5, longMa: 20, slopeLookback: 5, sellBuffer: 0, feeRate: 0 }
// 참조 구현은 데이터 시작에서 max(60, 20+5)번째 거래일부터 관망으로 출발한다
const START_INDEX = 60
const startDate = prices[START_INDEX].date

const PATTERN_LABELS: Record<string, string> = {
  morningStar: "샛별",
  eveningStar: "석별",
  bullishEngulfing: "상승장악",
  bearishEngulfing: "하락장악",
  hammer: "망치",
  shootingStar: "유성",
}

function reasonLabel(reason: SignalReason | undefined): string {
  if (!reason) return ""
  if (reason.kind === "ma") return "이평"
  if (reason.kind === "ma20Break") return "20일선 이탈"
  return `캔들:${PATTERN_LABELS[reason.pattern]}`
}

const describeSignal = (signal: StrategySignal) =>
  `${signal.date} ${signal.side === "buy" ? "매수" : "매도"}(${reasonLabel(signal.reason)})`

describe("E안+캔들 규칙 실데이터 확인값 (지침 8-2)", () => {
  const result = analyzeEPlanCandle(prices, params, startDate)

  it("최근 신호 3개: 10/12 매도(20일선 이탈) → 11/30 매수(이평) → 12/07 매도(캔들:하락장악)", () => {
    expect(result.strategy.signals.slice(-3).map(describeSignal)).toEqual([
      "2026-10-12 매도(20일선 이탈)",
      "2026-11-30 매수(이평)",
      "2026-12-07 매도(캔들:하락장악)",
    ])
  })

  it("12/10 상태: 관망, 캔들 매도 후 매수 보류", () => {
    expect(result.strategy.finalPosition).toBe(0)
    expect(result.buyBlocked).toBe(true)
  })

  it("캔들 패턴: 11/27 상승장악 확인·약, 12/04 하락장악 확인(12/07)·중", () => {
    const recent = result.chart.patterns
      .filter((event) => event.date >= "2026-11-25")
      .map((event) => [event.date, event.name, event.status, event.confirmDate, event.grade])
    expect(recent).toEqual([
      ["2026-11-27", "bullishEngulfing", "confirmed", "2026-11-30", "weak"],
      ["2026-12-04", "bearishEngulfing", "confirmed", "2026-12-07", "medium"],
    ])
  })

  it("12/10 MA·캔들·배열·vr", () => {
    const last = prices.length - 1
    const { series } = result.chart
    expect(series.ma5[last]).toBeCloseTo(26352, 6)
    expect(series.ma20[last]).toBeCloseTo(25698.5, 6)
    expect(series.ma60[last]).toBeCloseTo(30484.42, 2)
    expect(series.candles[last]).toBe("bear")
    expect(series.arrangement[last]).toBe("mixed")
    expect(series.volumeRatio[last]).toBeCloseTo(0.84, 2)
  })

  it("지지·저항: 지지 25,055 / 23,720 / 22,485, 저항 27,045 / 29,050 / 29,960 (강도 각 1)", () => {
    const { levels } = result
    expect(levels.supports.map((zone) => [Math.round(zone.price), zone.strength])).toEqual([
      [25055, 1],
      [23720, 1],
      [22485, 1],
    ])
    expect(levels.resistances.map((zone) => [Math.round(zone.price), zone.strength])).toEqual([
      [27045, 1],
      [29050, 1],
      [29960, 1],
    ])
  })

  it("손절 24,554, 손익비 0.27 (확정 종가 26,510 기준. 장중 26,475면 0.30)", () => {
    expect(Math.round(result.levels.stop ?? 0)).toBe(24554)
    expect(result.levels.rewardRisk).toBeCloseTo(0.27, 2)
    expect(result.levels.breakouts).toEqual([])
    expect(result.levels.breakdowns).toEqual([])
  })
})

describe("E안+캔들 규칙 회귀 (지침 8-3)", () => {
  it("캔들 규칙을 끄면 순수 E안(C > MA5 & C > MA20 매수, C < MA20 매도)과 같다", () => {
    const off = analyzeEPlanCandle(prices, params, startDate, {
      candleRule: false,
      candleMinScore: 2,
      candleBlockDays: 5,
    })
    const display = computeIndicators(prices, params).filter((point) => point.date >= startDate)
    const pure = runSignalStrategy(
      display,
      {
        shouldBuy: (p) => p.ma5 !== null && p.ma20 !== null && p.close > p.ma5 && p.close > p.ma20,
        shouldSell: (p) => p.ma20 !== null && p.close < p.ma20,
      },
      params
    )
    const strip = (signals: StrategySignal[]) => signals.map(({ date, side, pendingNextDay }) => ({ date, side, pendingNextDay }))
    expect(strip(off.strategy.signals)).toEqual(strip(pure.signals))
    expect(off.strategy.days).toEqual(pure.days)
    expect(off.buyBlocked).toBe(false)
  })

  it("캔들 규칙을 켜면 12/07 매도는 캔들 신호, 끄면 그 매도가 없다", () => {
    const off = analyzeEPlanCandle(prices, params, startDate, {
      candleRule: false,
      candleMinScore: 2,
      candleBlockDays: 5,
    })
    expect(off.strategy.signals.some((signal) => signal.date === "2026-12-07")).toBe(false)
  })
})
