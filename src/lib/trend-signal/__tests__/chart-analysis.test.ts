import dayjs from "dayjs"
import { describe, expect, it } from "vitest"

import { analyzeChart, computeChartSeries, summarizeLevels } from "@/lib/trend-signal/chart-analysis"
import { clusterSwingPrices, computeLevels, splitZones } from "@/lib/trend-signal/levels"
import type { DailyPrice } from "@/lib/types/trend-signal"

// 지침 8-1 합성 데이터: 앞에 일정한 추세(몸통 4)의 캔들 75개를 붙여 평균 몸통 4·사전 추세 조건을 만든다
type Ohlc = [open: number, high: number, low: number, close: number]

const PREFIX_LENGTH = 75

function dateAt(index: number): string {
  return dayjs("2026-01-01").add(index, "day").format("YYYY-MM-DD")
}

/** 하락이면 음봉(O = C + 4)으로 종가가 1씩 내려가 endClose에서 끝나고, 상승이면 양봉으로 올라간다 */
function trendPrefix(direction: "down" | "up", endClose: number): DailyPrice[] {
  return Array.from({ length: PREFIX_LENGTH }, (_, index) => {
    const distance = PREFIX_LENGTH - 1 - index
    const close = direction === "down" ? endClose + distance : endClose - distance
    const open = direction === "down" ? close + 4 : close - 4
    return {
      date: dateAt(index),
      open,
      high: Math.max(open, close) + 0.5,
      low: Math.min(open, close) - 0.5,
      close,
      volume: 1000,
    }
  })
}

function build(direction: "down" | "up", endClose: number, candles: readonly Ohlc[]): DailyPrice[] {
  const prefix = trendPrefix(direction, endClose)
  const tail = candles.map(([open, high, low, close], index) => ({
    date: dateAt(PREFIX_LENGTH + index),
    open,
    high,
    low,
    close,
    volume: 1000,
  }))
  return [...prefix, ...tail]
}

/** 패턴일(index)의 판정 결과 */
function patternAt(prices: DailyPrice[], index: number) {
  return analyzeChart(prices).patterns.find((event) => event.index === index)
}

describe("캔들 패턴 6종 (지침 8-1)", () => {
  it("망치: 사전 하락, 아래꼬리 길고 위꼬리 짧음", () => {
    const prices = build("down", 101, [[100, 101, 92, 100.5]])
    expect(patternAt(prices, PREFIX_LENGTH)).toMatchObject({ name: "hammer", side: "buy", status: "pending" })
  })

  it("유성: 사전 상승, 위꼬리 길고 아래꼬리 짧음", () => {
    const prices = build("up", 99, [[100, 108, 99.5, 99.8]])
    expect(patternAt(prices, PREFIX_LENGTH)).toMatchObject({ name: "shootingStar", side: "sell" })
  })

  it("상승장악", () => {
    const prices = build("down", 106, [
      [105, 106, 99, 100],
      [99.5, 107, 99, 106],
    ])
    expect(patternAt(prices, PREFIX_LENGTH + 1)).toMatchObject({ name: "bullishEngulfing", side: "buy", size: 2 })
  })

  it("하락장악", () => {
    const prices = build("up", 99, [
      [100, 106, 99, 105],
      [105.5, 106, 98, 99],
    ])
    expect(patternAt(prices, PREFIX_LENGTH + 1)).toMatchObject({ name: "bearishEngulfing", side: "sell", size: 2 })
  })

  it("샛별", () => {
    const prices = build("down", 111, [
      [110, 110.5, 99.5, 100],
      [99.8, 100.5, 98, 99.2],
      [99.5, 107, 99, 106.5],
    ])
    expect(patternAt(prices, PREFIX_LENGTH + 2)).toMatchObject({ name: "morningStar", side: "buy", size: 3 })
  })

  it("석별", () => {
    const prices = build("up", 99, [
      [100, 110.5, 99.5, 110],
      [110.2, 112, 109.5, 110.8],
      [110.5, 111, 103, 103.5],
    ])
    expect(patternAt(prices, PREFIX_LENGTH + 2)).toMatchObject({ name: "eveningStar", side: "sell", size: 3 })
  })

  it("사전 추세가 맞지 않으면 패턴이 아니다 (상승 뒤 망치 모양)", () => {
    const prices = build("up", 99, [[100, 101, 92, 100.5]])
    expect(patternAt(prices, PREFIX_LENGTH)).toBeUndefined()
  })
})

describe("패턴 확인·무효 (지침 3-2, 8-1)", () => {
  it("확인: 망치 다음 날 C(t+1) = 101.5 > max(O, C) → 확인일(t+1)에 확인된 매수 패턴", () => {
    const prices = build("down", 101, [
      [100, 101, 92, 100.5],
      [100.5, 102, 100, 101.5],
    ])
    const analysis = analyzeChart(prices)
    const event = analysis.patterns.find((item) => item.index === PREFIX_LENGTH)
    expect(event).toMatchObject({ status: "confirmed", confirmIndex: PREFIX_LENGTH + 1 })
    expect(event?.grade).toBeDefined()
    expect(analysis.confirmedByIndex[PREFIX_LENGTH + 1]?.name).toBe("hammer")
  })

  it("무효: 망치 다음 날 C(t+1) = 91 < 패턴 최저가 → 무효, 확인 신호 없음", () => {
    const prices = build("down", 101, [
      [100, 101, 92, 100.5],
      [100, 100.5, 90.5, 91],
    ])
    const analysis = analyzeChart(prices)
    expect(analysis.patterns.find((item) => item.index === PREFIX_LENGTH)?.status).toBe("invalid")
    expect(analysis.confirmedByIndex[PREFIX_LENGTH + 1]).toBeNull()
  })

  it("미확인: 확인도 무효도 아니면 미확인", () => {
    const prices = build("down", 101, [
      [100, 101, 92, 100.5],
      [100.5, 101, 99, 100],
    ])
    expect(patternAt(prices, PREFIX_LENGTH)?.status).toBe("unconfirmed")
  })
})

describe("지지·저항 (지침 2-4, 8-1)", () => {
  it("지지선 묶기: 스윙 저점 100, 101, 100.8, 종가 105 → 지지 100.6, 강도 3", () => {
    const { supports, resistances } = splitZones(clusterSwingPrices([100, 101, 100.8]), 105)
    expect(supports).toHaveLength(1)
    expect(supports[0].price).toBeCloseTo(100.6, 6)
    expect(supports[0].strength).toBe(3)
    expect(resistances).toEqual([])
  })

  it("묶기는 그룹 첫 원소 대비 1.5% 이내만 같은 그룹이다", () => {
    // 100 → 101.5 는 1.5%로 같은 그룹, 101.6 은 1.6%라 새 그룹
    const zones = clusterSwingPrices([100, 101.5, 101.6])
    expect(zones.map((zone) => zone.strength)).toEqual([2, 1])
  })

  it("스윙은 t−5 이전 것만 쓰고, 종가 아래는 가까운 순 지지·위는 저항", () => {
    // 50일 동안 종가 100 ↔ 110을 10일 주기로 오가는 시세 (저가 99, 고가 111이 스윙)
    const prices: DailyPrice[] = Array.from({ length: 50 }, (_, index) => {
      const phase = index % 10
      const close = phase < 5 ? 100 + phase * 2 : 110 - (phase - 5) * 2
      return { date: dateAt(index), open: close, high: close + 1, low: close - 1, close, volume: 1000 }
    })
    const levels = computeLevels(prices, 49, 105)
    expect(levels.supports.map((zone) => zone.price)).toEqual([99])
    expect(levels.resistances.map((zone) => zone.price)).toEqual([111])
    expect(levels.supports[0].strength).toBeGreaterThan(1)
  })
})

describe("이평 배열·거래량 비율 (지침 2-2, 2-3)", () => {
  it("꾸준한 상승은 정배열, 하락은 역배열, MA60이 없으면 확인불가", () => {
    const up = computeChartSeries(trendPrefix("up", 200))
    expect(up.arrangement[PREFIX_LENGTH - 1]).toBe("bullish")
    expect(up.arrangement[58]).toBe("unknown")
    const down = computeChartSeries(trendPrefix("down", 100))
    expect(down.arrangement[PREFIX_LENGTH - 1]).toBe("bearish")
  })

  it("vr(t) = V(t) / VMA20(t−1), 거래량 0인 날은 평균에서 뺀다", () => {
    const prices = trendPrefix("up", 200).slice(0, 25)
    prices[22] = { ...prices[22], volume: 0 }
    prices[24] = { ...prices[24], volume: 2000 }
    const { volumeRatio } = computeChartSeries(prices)
    expect(volumeRatio[0]).toBeNull()
    expect(volumeRatio[24]).toBeCloseTo(2, 6)
  })
})

describe("손절·손익비 (지침 2-4 7)", () => {
  it("S1·R1이 있으면 손절 = S1 × 0.98, 손익비 = (R1 − C) / (C − 손절)", () => {
    const prices: DailyPrice[] = Array.from({ length: 50 }, (_, index) => {
      const phase = index % 10
      const close = phase < 5 ? 100 + phase * 2 : 110 - (phase - 5) * 2
      return { date: dateAt(index), open: close, high: close + 1, low: close - 1, close, volume: 1000 }
    })
    prices[49] = { ...prices[49], open: 105, high: 106, low: 104, close: 105 }
    const summary = summarizeLevels(prices, analyzeChart(prices))
    expect(summary.support1).toBe(99)
    expect(summary.resistance1).toBe(111)
    expect(summary.stop).toBeCloseTo(97.02, 6)
    expect(summary.rewardRisk).toBeCloseTo((111 - 105) / (105 - 97.02), 6)
    expect(summary.buyZone?.[1]).toBeCloseTo(100.98, 6)
  })
})
