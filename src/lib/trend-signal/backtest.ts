import { computeIndicators, sliceDisplayRange } from "@/lib/trend-signal/indicators"
import { runSignalStrategy, trendRule } from "@/lib/trend-signal/strategy"
import type {
  BacktestMetrics,
  BacktestResult,
  DailyPrice,
  DrawdownMetrics,
  StrategyResult,
  TrendAnalysis,
  TrendSignalParams,
} from "@/lib/types/trend-signal"

// 평가금액 곡선의 고점 대비 최대 하락률. 시작값(1)도 고점 후보에 포함한다.
export function maxDrawdown(equityCurve: readonly number[], initialPeak = 1): number {
  let peak = initialPeak
  let worst = 0
  for (const equity of equityCurve) {
    peak = Math.max(peak, equity)
    worst = Math.min(worst, equity / peak - 1)
  }
  return worst
}

// 전략 결과로 성과 지표를 계산한다 (요구사항 7절)
export function computeStrategyMetrics(result: StrategyResult): BacktestMetrics {
  const { days, trades } = result
  const lastEquity = days.length > 0 ? days[days.length - 1].equity : 1
  const wins = trades.filter((trade) => trade.returnRate > 0).length
  const heldDays = days.filter((day) => day.position === 1).length

  return {
    totalReturn: lastEquity - 1,
    maxDrawdown: maxDrawdown(days.map((day) => day.equity)),
    // trades에는 청산 거래 + (보유 중이면) 미청산 거래 1건이 들어 있다
    tradeCount: trades.length,
    winRate: trades.length > 0 ? wins / trades.length : null,
    exposure: days.length > 0 ? heldDays / days.length : 0,
  }
}

// 시작일 직전 종가(baseClose)에 사서 끝까지 보유했을 때의 수익률과 MDD
export function computeBuyAndHold(
  closes: readonly number[],
  baseClose: number | null
): DrawdownMetrics | null {
  if (baseClose === null || baseClose <= 0 || closes.length === 0) return null

  const equityCurve = closes.map((close) => close / baseClose)
  return {
    totalReturn: equityCurve[equityCurve.length - 1] - 1,
    maxDrawdown: maxDrawdown(equityCurve),
  }
}

export function computeBacktest(
  result: StrategyResult,
  baseClose: number | null
): BacktestResult {
  return {
    strategy: computeStrategyMetrics(result),
    buyAndHold: computeBuyAndHold(
      result.days.map((day) => day.close),
      baseClose
    ),
  }
}

/**
 * 한 종목의 전체 계산: 지표(워밍업 포함 전 구간) → 표시 기간 자르기 → 추세 규칙 → 백테스트.
 * DB·네트워크·현재 시각에 의존하지 않는 순수 함수다.
 */
export function analyzeTrend(
  prices: readonly DailyPrice[],
  params: TrendSignalParams,
  startDate: string
): TrendAnalysis {
  const allPoints = computeIndicators(prices, params)
  const { display, baseClose } = sliceDisplayRange(allPoints, startDate)
  const strategy = runSignalStrategy(display, trendRule(params), params)

  return {
    points: display,
    strategy,
    backtest: computeBacktest(strategy, baseClose),
  }
}
