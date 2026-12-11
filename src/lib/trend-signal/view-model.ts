import { analyzeEPlanCandle, analyzeTrend } from "@/lib/trend-signal/backtest"
import {
  analyzeChart,
  summarizeLevels,
  type ChartAnalysis,
  type LevelSummary,
  type PatternEvent,
} from "@/lib/trend-signal/chart-analysis"
import { MARKET_LABELS } from "@/lib/trend-signal/labels"
import type {
  DailyPrice,
  IndicatorPoint,
  LevelView,
  MarketCode,
  MarketIntradayStatus,
  MarketView,
  PatternView,
  SignalEvent,
  SignalKind,
  SignalReason,
  StrategyResult,
  StrategyRuleKind,
  TickerView,
  TrendChartPoint,
  TrendSignalConfig,
  TrendState,
  TrendTickerConfig,
} from "@/lib/types/trend-signal"

/** 개별 신호(5일선·20일선) 표시 순서 */
const INDIVIDUAL_SIGNALS = ["buy5", "break5", "up20", "break20"] as const satisfies readonly SignalKind[]

function individualSignals(point: IndicatorPoint): SignalKind[] {
  return INDIVIDUAL_SIGNALS.filter((kind) => point[kind])
}

/** 요약 카드에 보여 줄 최근 패턴 범위 (참조 구현과 같이 최근 10거래일) */
const RECENT_PATTERN_DAYS = 10

// 날짜별 매매 규칙 신호(매수/매도)와 사유
function trendSignalsByDate(strategy: StrategyResult): Map<string, { kind: SignalKind; reason?: SignalReason }> {
  return new Map(
    strategy.signals.map((signal) => [
      signal.date,
      {
        kind: signal.side === "buy" ? ("trendBuy" as const) : ("trendSell" as const),
        ...(signal.reason ? { reason: signal.reason } : {}),
      },
    ])
  )
}

function toPatternView(event: PatternEvent): PatternView {
  return {
    date: event.date,
    side: event.side,
    name: event.name,
    status: event.status,
    confirmDate: event.confirmDate,
    ...(event.grade ? { grade: event.grade } : {}),
  }
}

function toLevelView(levels: LevelSummary): LevelView {
  return {
    supports: levels.supports,
    resistances: levels.resistances,
    support1: levels.support1,
    resistance1: levels.resistance1,
    stop: levels.stop,
    rewardRisk: levels.rewardRisk,
    breakouts: levels.breakouts.map((zone) => zone.price),
    breakdowns: levels.breakdowns.map((zone) => zone.price),
  }
}

/** 선택한 규칙으로 전략을 계산하고, 규칙과 무관한 차트 분석(배열·패턴·지지저항)도 함께 돌려준다 */
function analyzeByRule(prices: readonly DailyPrice[], config: TrendSignalConfig, rule: StrategyRuleKind) {
  if (rule === "ePlanCandle") {
    return analyzeEPlanCandle(prices, config, config.startDate)
  }
  const analysis = analyzeTrend(prices, config, config.startDate)
  const chart: ChartAnalysis = analyzeChart(prices)
  return {
    ...analysis,
    chart,
    levels: prices.length > 0 ? summarizeLevels(prices, chart) : null,
    buyBlocked: false,
  }
}

/**
 * 추세 규칙 상태 (요구사항 8-1):
 * 마지막 거래일에 신호가 났으면 "다음 거래일 매수·매도", 아니면 보유 중(매수 신호일) / 관망(매도 신호일)
 */
export function deriveTrendState(strategy: StrategyResult): TrendState {
  const lastSignal = strategy.signals[strategy.signals.length - 1] ?? null
  if (lastSignal?.pendingNextDay) {
    return {
      kind: lastSignal.side === "buy" ? "pendingBuy" : "pendingSell",
      signalDate: lastSignal.date,
      ...(lastSignal.reason ? { reason: lastSignal.reason } : {}),
    }
  }
  return {
    kind: strategy.finalPosition === 1 ? "holding" : "watching",
    signalDate: lastSignal?.date ?? null,
    ...(lastSignal?.reason ? { reason: lastSignal.reason } : {}),
  }
}

/**
 * 한 종목의 시세(워밍업 포함)로 화면 데이터를 만든다. 순수 함수.
 * 표시 기간 데이터가 없으면 summary=null과 안내 메시지를 돌려준다.
 * 매매 상태·신호·백테스트는 rule로 계산하고, 캔들·배열·패턴·지지저항은 규칙과 관계없이 같다.
 */
export function buildTickerView(
  ticker: TrendTickerConfig,
  prices: readonly DailyPrice[],
  config: TrendSignalConfig,
  rule: StrategyRuleKind = config.defaultRule
): TickerView {
  const currency = config.markets[ticker.market].currency
  const base = {
    code: ticker.code,
    name: ticker.name,
    shortName: ticker.shortName ?? ticker.code,
    kind: ticker.kind,
    market: ticker.market,
    currency,
  }

  const analysis = analyzeByRule(prices, config, rule)
  const { points, strategy, backtest, chart, levels } = analysis
  if (points.length === 0 || !levels) {
    return { ...base, summary: null, message: "수집된 시세가 없습니다.", points: [], events: [] }
  }

  const trendByDate = trendSignalsByDate(strategy)
  // 캔들·MA60·배열·vr·패턴은 워밍업을 포함한 전체 시세로 계산돼 있으므로 날짜로 인덱스를 찾아 붙인다
  const indexByDate = new Map(prices.map((price, index) => [price.date, index]))
  const patternByIndex = new Map(chart.patterns.map((event) => [event.index, event]))
  const { series } = chart
  const chartPoints: TrendChartPoint[] = points.map((point, index) => {
    const trendSignal = trendByDate.get(point.date)
    const i = indexByDate.get(point.date) ?? -1
    const pattern = patternByIndex.get(i)
    return {
      date: point.date,
      close: point.close,
      ma5: point.ma5,
      ma20: point.ma20,
      trendUp: point.trendUp,
      position: strategy.days[index].position,
      ...(point.provisional ? { provisional: true } : {}),
      signals: [...individualSignals(point), ...(trendSignal ? [trendSignal.kind] : [])],
      ...(trendSignal?.reason ? { reason: trendSignal.reason } : {}),
      candle: series.candles[i] ?? "excluded",
      ma60: series.ma60[i] ?? null,
      arrangement: series.arrangement[i] ?? "unknown",
      volumeRatio: series.volumeRatio[i] ?? null,
      ...(pattern ? { pattern: toPatternView(pattern) } : {}),
    }
  })

  const events: SignalEvent[] = chartPoints
    .filter((point) => point.signals.length > 0)
    .map((point) => ({
      date: point.date,
      ticker: ticker.code,
      tickerName: ticker.name,
      currency,
      signals: point.signals,
      ...(point.reason ? { reason: point.reason } : {}),
      candle: point.candle,
      close: point.close,
      ma5: point.ma5,
      ma20: point.ma20,
      ...(point.provisional ? { provisional: true } : {}),
    }))
    .reverse()

  const latestIndividual = events
    .map((event) => ({
      date: event.date,
      signals: event.signals.filter((kind) => kind !== "trendBuy" && kind !== "trendSell"),
    }))
    .find((event) => event.signals.length > 0)

  const last = points[points.length - 1]
  const lastChartPoint = chartPoints[chartPoints.length - 1]
  const previous = points.length > 1 ? points[points.length - 2] : null
  const lastIndex = prices.length - 1
  const recentPatterns = chart.patterns
    .filter((event) => event.index >= lastIndex - RECENT_PATTERN_DAYS)
    .map(toPatternView)
    .reverse()

  return {
    ...base,
    summary: {
      date: last.date,
      close: last.close,
      changeRate: previous ? last.close / previous.close - 1 : null,
      ma5: last.ma5,
      ma20: last.ma20,
      ...(last.provisional ? { provisional: true } : {}),
      candle: lastChartPoint.candle,
      ma60: lastChartPoint.ma60,
      arrangement: lastChartPoint.arrangement,
      volumeRatio: lastChartPoint.volumeRatio,
      levels: toLevelView(levels),
      recentPatterns,
      latestSignal: latestIndividual ?? null,
      trendState: deriveTrendState(strategy),
      buyBlocked: analysis.buyBlocked,
      backtest,
    },
    points: chartPoints,
    events,
  }
}

/** 종목별 화면 데이터를 시장(국내/미국) 단위로 묶는다. 설정에 있는 시장 순서를 따른다 */
const NO_INTRADAY: MarketIntradayStatus = { available: false, applied: false, failedTickers: [] }

export function groupByMarket(
  tickers: readonly TickerView[],
  intradayByMarket: Partial<Record<MarketCode, MarketIntradayStatus>> = {}
): MarketView[] {
  const markets: MarketCode[] = []
  for (const ticker of tickers) {
    if (!markets.includes(ticker.market)) markets.push(ticker.market)
  }

  return markets.map((market) => {
    const marketTickers = tickers.filter((ticker) => ticker.market === market)
    const lastDates = marketTickers
      .map((ticker) => ticker.summary?.date)
      .filter((date): date is string => date !== undefined)
      .sort()
    return {
      market,
      label: MARKET_LABELS[market],
      lastDate: lastDates[lastDates.length - 1] ?? null,
      tickers: marketTickers,
      intraday: intradayByMarket[market] ?? NO_INTRADAY,
    }
  })
}
