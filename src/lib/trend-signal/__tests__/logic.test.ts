import { describe, expect, it } from "vitest"

import { computeBuyAndHold, computeStrategyMetrics, maxDrawdown } from "@/lib/trend-signal/backtest"
import {
  computeIndicators,
  simpleMovingAverage,
  sliceDisplayRange,
} from "@/lib/trend-signal/indicators"
import { layoutSignalLabels } from "@/lib/trend-signal/label-layout"
import { runSignalStrategy, trendRule } from "@/lib/trend-signal/strategy"
import type { DailyPrice, IndicatorPoint, StrategyRule } from "@/lib/types/trend-signal"

// 2026-01-01부터 하루씩 증가하는 날짜로 시세를 만든다
function toPrices(closes: number[]): DailyPrice[] {
  return closes.map((close, index) => ({
    date: `2026-01-${String(index + 1).padStart(2, "0")}`,
    close,
  }))
}

// 전략 엔진 테스트용: 조건을 날짜로 직접 지정하는 규칙
function scriptedRule(buyDates: string[], sellDates: string[]): StrategyRule {
  return {
    shouldBuy: (point) => buyDates.includes(point.date),
    shouldSell: (point) => sellDates.includes(point.date),
  }
}

function point(date: string, close: number): IndicatorPoint {
  return {
    date,
    close,
    ma5: null,
    ma20: null,
    trendUp: false,
    cross5up: false,
    buy5: false,
    break5: false,
    up20: false,
    break20: false,
  }
}

describe("simpleMovingAverage", () => {
  it("기간보다 데이터가 적으면 null, 이후는 t 포함 단순평균", () => {
    expect(simpleMovingAverage([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4])
  })

  it("기간이 잘못되면 에러", () => {
    expect(() => simpleMovingAverage([1, 2], 0)).toThrow()
  })
})

describe("computeIndicators", () => {
  const params = { shortMa: 2, longMa: 3, slopeLookback: 1 }

  it("MA를 계산할 수 없는 구간에는 신호가 없다", () => {
    const points = computeIndicators(toPrices([10, 5, 20]), params)
    // 1·2일차는 장기선이 없어 20일선 신호 불가, 1일차는 전날이 없어 모든 신호 불가
    expect(points[0]).toMatchObject({ cross5up: false, up20: false, break20: false, trendUp: false })
    expect(points[1]).toMatchObject({ up20: false, break20: false })
  })

  it("5일선 매수는 돌파한 당일에 난다", () => {
    // 단기선(2일): [-, 7.5, 7.5, 15] / 종가 [10, 5, 10, 20]
    const points = computeIndicators(toPrices([10, 5, 10, 20]), params)
    expect(points[2].cross5up).toBe(true) // 5 ≤ 7.5 → 10 > 7.5
    expect(points[2].buy5).toBe(true) // 돌파 당일
    expect(points[3].buy5).toBe(false) // 다음 거래일에는 다시 내지 않음
  })

  it("돌파 다음 날 5일선 아래로 떨어지면 그날은 5일선 이탈만 난다 (12/11 TIGER 사례)", () => {
    // 단기선(2일): [-, 7.5, 7.5, 7] / 종가 [10, 5, 10, 4] → 3일차 돌파, 4일차 4 < 7
    const points = computeIndicators(toPrices([10, 5, 10, 4]), params)
    expect(points[2].buy5).toBe(true)
    expect(points[3]).toMatchObject({ buy5: false, break5: true })
  })

  it("trendUp은 장기선이 slopeLookback 전보다 높을 때만 참", () => {
    const points = computeIndicators(toPrices([1, 2, 3, 4, 4, 4, 4]), params)
    expect(points[3].trendUp).toBe(true) // 3 > 2
    expect(points[6].trendUp).toBe(false) // 4 = 4
  })

  it("날짜가 오름차순이 아니면 에러", () => {
    const prices = [
      { date: "2026-01-02", close: 1 },
      { date: "2026-01-01", close: 1 },
    ]
    expect(() => computeIndicators(prices, params)).toThrow()
  })

  it("잠정(provisional) 표시를 유지한다", () => {
    const prices = [...toPrices([1, 2]), { date: "2026-01-03", close: 3, provisional: true }]
    expect(computeIndicators(prices, params)[2].provisional).toBe(true)
  })
})

describe("sliceDisplayRange", () => {
  it("시작일 이후만 남기고 직전 종가를 비교 기준으로 돌려준다", () => {
    const points = computeIndicators(toPrices([1, 2, 3, 4]), { shortMa: 1, longMa: 1, slopeLookback: 1 })
    const { display, baseClose } = sliceDisplayRange(points, "2026-01-03")
    expect(display.map((p) => p.date)).toEqual(["2026-01-03", "2026-01-04"])
    expect(baseClose).toBe(2)
  })

  it("시작일 전 데이터가 없으면 비교 기준 없음", () => {
    const points = computeIndicators(toPrices([1, 2]), { shortMa: 1, longMa: 1, slopeLookback: 1 })
    expect(sliceDisplayRange(points, "2025-12-01").baseClose).toBeNull()
  })
})

describe("runSignalStrategy", () => {
  const points = [
    point("2026-01-01", 100),
    point("2026-01-02", 110),
    point("2026-01-03", 121),
    point("2026-01-04", 99),
  ]

  it("신호 다음 거래일 종가에 체결하고 평가금액을 계산한다", () => {
    const result = runSignalStrategy(points, scriptedRule(["2026-01-01"], ["2026-01-02"]), { feeRate: 0 })
    // 1/2 종가 110에 매수, 1/3 종가 121에 매도 → +10%
    expect(result.trades).toEqual([
      { entryDate: "2026-01-02", entryPrice: 110, exitDate: "2026-01-03", exitPrice: 121, returnRate: expect.closeTo(0.1, 10), open: false },
    ])
    expect(result.days.map((d) => d.position)).toEqual([0, 1, 0, 0])
    expect(result.days[3].equity).toBeCloseTo(1.1, 10)
    expect(result.finalPosition).toBe(0)
  })

  it("첫날은 관망으로 시작한다 (워밍업 신호는 예약하지 않음)", () => {
    const result = runSignalStrategy(points, scriptedRule([], []), { feeRate: 0 })
    expect(result.days[0].position).toBe(0)
    expect(result.trades).toEqual([])
  })

  it("같은 날 매수·매도 조건이 모두 참이면 매수가 우선한다", () => {
    const both = ["2026-01-02"]
    const result = runSignalStrategy(points, scriptedRule(["2026-01-01", ...both], both), { feeRate: 0 })
    // 보유 중인 1/2에 두 조건이 겹치면 매도하지 않는다
    expect(result.signals).toEqual([{ date: "2026-01-01", side: "buy", pendingNextDay: false }])
    expect(result.finalPosition).toBe(1)
  })

  it("마지막 날 신호는 다음 거래일 매매 예정으로 표시한다", () => {
    const result = runSignalStrategy(points, scriptedRule(["2026-01-04"], []), { feeRate: 0 })
    expect(result.signals).toEqual([{ date: "2026-01-04", side: "buy", pendingNextDay: true }])
    expect(result.finalPosition).toBe(0)
  })

  it("기간 끝에 보유 중이면 마지막 종가로 평가한 미청산 거래를 남긴다", () => {
    const result = runSignalStrategy(points, scriptedRule(["2026-01-01"], []), { feeRate: 0 })
    expect(result.trades).toHaveLength(1)
    expect(result.trades[0]).toMatchObject({ open: true, exitDate: null })
    expect(result.trades[0].returnRate).toBeCloseTo(99 / 110 - 1, 10)
    expect(result.days[3].equity).toBeCloseTo(99 / 110, 10)
  })

  it("수수료는 매수·매도 때마다 차감한다", () => {
    const result = runSignalStrategy(points, scriptedRule(["2026-01-01"], ["2026-01-02"]), { feeRate: 0.01 })
    expect(result.trades[0].returnRate).toBeCloseTo((121 * 0.99) / (110 * 1.01) - 1, 10)
  })

  it("trendRule: 매수는 trendUp && close > MA5 > MA20, 매도는 close < MA20 × (1 − buffer)", () => {
    const rule = trendRule({ sellBuffer: 0.03 })
    const base = point("2026-01-01", 100)
    expect(rule.shouldBuy({ ...base, trendUp: true, ma5: 99, ma20: 98 })).toBe(true)
    expect(rule.shouldBuy({ ...base, trendUp: false, ma5: 99, ma20: 98 })).toBe(false)
    expect(rule.shouldBuy({ ...base, trendUp: true, ma5: 97, ma20: 98 })).toBe(false)
    expect(rule.shouldSell({ ...base, ma20: 103 })).toBe(false) // 100 ≥ 103 × 0.97
    expect(rule.shouldSell({ ...base, ma20: 104 })).toBe(true) // 100 < 104 × 0.97
    expect(rule.shouldSell(base)).toBe(false) // MA20 없음
  })
})

describe("백테스트 지표", () => {
  it("MDD는 시작값을 포함한 고점 대비 최대 하락률", () => {
    expect(maxDrawdown([1.2, 0.9, 1.5, 1.2])).toBeCloseTo(-0.25, 10)
    expect(maxDrawdown([0.8])).toBeCloseTo(-0.2, 10)
  })

  it("매매 횟수·승률·보유 비중", () => {
    const points = [
      point("2026-01-01", 100),
      point("2026-01-02", 110),
      point("2026-01-03", 121),
      point("2026-01-04", 99),
      point("2026-01-05", 90),
    ]
    // 1/2 매수 → 1/3 매도(이익), 1/4 매수 → 보유 중(1/5 기준 손실)
    const result = runSignalStrategy(points, scriptedRule(["2026-01-01", "2026-01-03"], ["2026-01-02"]), { feeRate: 0 })
    const metrics = computeStrategyMetrics(result)
    expect(metrics.tradeCount).toBe(2)
    expect(metrics.winRate).toBe(0.5)
    expect(metrics.exposure).toBeCloseTo(3 / 5, 10)
  })

  it("거래가 없으면 승률은 null", () => {
    const result = runSignalStrategy([point("2026-01-01", 1)], scriptedRule([], []), { feeRate: 0 })
    expect(computeStrategyMetrics(result).winRate).toBeNull()
  })

  it("Buy&Hold는 시작일 직전 종가 기준", () => {
    const result = computeBuyAndHold([110, 90, 120], 100)
    expect(result?.totalReturn).toBeCloseTo(0.2, 10)
    expect(result?.maxDrawdown).toBeCloseTo(90 / 110 - 1, 10)
    expect(computeBuyAndHold([110], null)).toBeNull()
  })
})

describe("layoutSignalLabels", () => {
  const options = { labelWidth: 30, maxRows: 2 }

  it("간격이 충분하면 모두 첫 줄", () => {
    expect(layoutSignalLabels([0, 40, 80], options)).toEqual([0, 0, 0])
  })

  it("겹치면 두 번째 줄로 내린다", () => {
    expect(layoutSignalLabels([0, 10, 40], options)).toEqual([0, 1, 0])
  })

  it("두 줄 모두 겹치면 null (점선만)", () => {
    expect(layoutSignalLabels([0, 10, 20, 35], options)).toEqual([0, 1, null, 0])
  })

  it("빈 입력", () => {
    expect(layoutSignalLabels([], options)).toEqual([])
  })
})
