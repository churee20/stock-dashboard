import { describe, expect, it } from "vitest"

import tigerPrices from "@/lib/trend-signal/__fixtures__/tiger-ohlcv-20261210.json"
import { trendSignalConfig } from "@/lib/trend-signal/config"
import { signalLabel } from "@/lib/trend-signal/labels"
import { buildTickerView } from "@/lib/trend-signal/view-model"
import type { DailyPrice, TrendTickerConfig } from "@/lib/types/trend-signal"

// 012-13c 화면 데이터: TIGER 반도체TOP10 2025-12-10 ~ 2026-12-10 (DB 확정 종가, OHLCV 포함)
// 지침 8-2 확인값(12/10 확정 종가 기준)이 요약 카드 DTO에 그대로 실리는지 확인한다
const prices = tigerPrices as DailyPrice[]
const ticker = trendSignalConfig.tickers.find((t) => t.code === "396500") as TrendTickerConfig

describe("buildTickerView (E안+캔들 기본)", () => {
  const view = buildTickerView(ticker, prices, trendSignalConfig)
  const summary = view.summary!

  it("설정의 기본 규칙은 E안+캔들", () => {
    expect(trendSignalConfig.defaultRule).toBe("ePlanCandle")
  })

  it("12/10 요약: 음봉·혼조·vr 0.84, MA60", () => {
    expect(summary.date).toBe("2026-12-10")
    expect(summary.candle).toBe("bear")
    expect(summary.arrangement).toBe("mixed")
    expect(summary.volumeRatio).toBeCloseTo(0.84, 2)
    expect(summary.ma60).toBeCloseTo(30484.42, 2)
  })

  it("지지·저항·손절·손익비 (지침 8-2)", () => {
    const { levels } = summary
    expect(levels.supports.map((zone) => Math.round(zone.price))).toEqual([25055, 23720, 22485])
    expect(levels.resistances.map((zone) => Math.round(zone.price))).toEqual([27045, 29050, 29960])
    expect(Math.round(levels.support1 ?? 0)).toBe(25055)
    expect(Math.round(levels.resistance1 ?? 0)).toBe(27045)
    expect(Math.round(levels.stop ?? 0)).toBe(24554)
    expect(levels.rewardRisk).toBeCloseTo(0.27, 2)
  })

  it("상태: 관망(12/07 캔들:하락장악 매도), 매수 보류", () => {
    expect(summary.trendState).toEqual({
      kind: "watching",
      signalDate: "2026-12-07",
      reason: { kind: "candle", pattern: "bearishEngulfing" },
    })
    expect(summary.buyBlocked).toBe(true)
  })

  it("최근 패턴은 최신순, 12/04 하락장악 확인·중을 포함", () => {
    const dates = summary.recentPatterns.map((pattern) => pattern.date)
    expect([...dates].sort().reverse()).toEqual(dates)
    expect(summary.recentPatterns).toContainEqual({
      date: "2026-12-04",
      side: "sell",
      name: "bearishEngulfing",
      status: "confirmed",
      confirmDate: "2026-12-07",
      grade: "medium",
    })
  })

  it("차트 점에 패턴·배열이 붙고, 신호 내역에 사유가 있다", () => {
    const point = view.points.find((p) => p.date === "2026-12-04")
    expect(point?.pattern?.name).toBe("bearishEngulfing")
    const sell = view.events.find((event) => event.date === "2026-12-07")
    expect(sell?.signals).toContain("trendSell")
    expect(sell?.reason).toEqual({ kind: "candle", pattern: "bearishEngulfing" })
    expect(signalLabel("trendSell", "ePlanCandle", sell?.reason)).toBe("매도(캔들:하락장악)")
  })

  it("추세 규칙으로 바꾸면 상태·신호만 달라지고 차트 분석 값은 같다", () => {
    const trend = buildTickerView(ticker, prices, trendSignalConfig, "trend")
    expect(trend.summary?.buyBlocked).toBe(false)
    expect(trend.summary?.trendState.reason).toBeUndefined()
    expect(trend.summary?.levels).toEqual(summary.levels)
    expect(trend.summary?.recentPatterns).toEqual(summary.recentPatterns)
    expect(signalLabel("trendSell", "trend")).toBe("추세 매도")
  })
})
