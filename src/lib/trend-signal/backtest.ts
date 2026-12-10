import { computeIndicators, sliceDisplayRange } from "@/lib/trend-signal/indicators"
import { analyzeChart, summarizeLevels, type ChartAnalysis, type LevelSummary } from "@/lib/trend-signal/chart-analysis"
import {
  DEFAULT_E_PLAN_CANDLE_OPTIONS,
  ePlanCandleRule,
  runSignalStrategy,
  trendRule,
  type EPlanCandleOptions,
} from "@/lib/trend-signal/strategy"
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

/** E안+캔들 규칙 계산 결과. chart·levels는 워밍업 포함 전 구간 기준 */
export interface EPlanCandleAnalysis extends TrendAnalysis {
  chart: ChartAnalysis
  /** 마지막 거래일 기준 지지·저항 요약 */
  levels: LevelSummary
  /** 마지막 거래일에 관망 중이고, 이평 매수 조건은 맞지만 캔들 매도 확인 때문에 매수를 보류했는지 */
  buyBlocked: boolean
}

/**
 * 한 종목의 E안+캔들 규칙 계산 (차트·캔들 지침 4장).
 * 지표·패턴·지지저항은 워밍업 포함 전 구간으로 계산하고, 상태 머신과 백테스트는 표시 기간(startDate 이후)에서 관망으로 출발한다.
 */
export function analyzeEPlanCandle(
  prices: readonly DailyPrice[],
  params: TrendSignalParams,
  startDate: string,
  options: EPlanCandleOptions = DEFAULT_E_PLAN_CANDLE_OPTIONS
): EPlanCandleAnalysis {
  const chart = analyzeChart(prices)
  const allPoints = computeIndicators(prices, params)
  const { display, baseClose } = sliceDisplayRange(allPoints, startDate)
  const rule = ePlanCandleRule(
    chart,
    prices.map((price) => price.date),
    options
  )
  const strategy = runSignalStrategy(display, rule, params)

  // 참조 구현은 신호일에 바로 상태를 바꾸므로, 마지막 날 신호가 있으면 그 신호 기준 상태로 본다
  const lastPoint = display[display.length - 1]
  const lastSignal = strategy.signals[strategy.signals.length - 1]
  const stateAfterLastDay =
    lastPoint && lastSignal?.date === lastPoint.date ? (lastSignal.side === "buy" ? 1 : 0) : strategy.finalPosition

  return {
    points: display,
    strategy,
    backtest: computeBacktest(strategy, baseClose),
    chart,
    levels: prices.length > 0 ? summarizeLevels(prices, chart) : emptyLevels(),
    buyBlocked: !!lastPoint && stateAfterLastDay === 0 && rule.isBuyBlocked(lastPoint),
  }
}

function emptyLevels(): LevelSummary {
  return {
    supports: [],
    resistances: [],
    support1: null,
    resistance1: null,
    stop: null,
    rewardRisk: null,
    breakouts: [],
    breakdowns: [],
    buyZone: null,
    sellZone: null,
  }
}
