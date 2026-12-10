import { analyzeTrend } from "@/lib/trend-signal/backtest"
import { candleTypesByDate } from "@/lib/trend-signal/candles"
import { MARKET_LABELS } from "@/lib/trend-signal/labels"
import type {
  DailyPrice,
  IndicatorPoint,
  MarketCode,
  MarketIntradayStatus,
  MarketView,
  SignalEvent,
  SignalKind,
  StrategyResult,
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

// 날짜별 추세 신호(추세 매수/매도)
function trendSignalsByDate(strategy: StrategyResult): Map<string, SignalKind> {
  return new Map(
    strategy.signals.map((signal) => [
      signal.date,
      signal.side === "buy" ? ("trendBuy" as const) : ("trendSell" as const),
    ])
  )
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
    }
  }
  return {
    kind: strategy.finalPosition === 1 ? "holding" : "watching",
    signalDate: lastSignal?.date ?? null,
  }
}

/**
 * 한 종목의 시세(워밍업 포함)로 화면 데이터를 만든다. 순수 함수.
 * 표시 기간 데이터가 없으면 summary=null과 안내 메시지를 돌려준다.
 */
export function buildTickerView(
  ticker: TrendTickerConfig,
  prices: readonly DailyPrice[],
  config: TrendSignalConfig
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

  const analysis = analyzeTrend(prices, config, config.startDate)
  const { points, strategy, backtest } = analysis
  if (points.length === 0) {
    return { ...base, summary: null, message: "수집된 시세가 없습니다.", points: [], events: [] }
  }

  const trendByDate = trendSignalsByDate(strategy)
  // 평균 몸통에 직전 10거래일이 필요하므로 워밍업을 포함한 전체 시세로 계산한 뒤 날짜로 붙인다
  const candleByDate = candleTypesByDate(prices)
  const chartPoints: TrendChartPoint[] = points.map((point, index) => {
    const trendSignal = trendByDate.get(point.date)
    return {
      date: point.date,
      close: point.close,
      ma5: point.ma5,
      ma20: point.ma20,
      trendUp: point.trendUp,
      position: strategy.days[index].position,
      ...(point.provisional ? { provisional: true } : {}),
      signals: [...individualSignals(point), ...(trendSignal ? [trendSignal] : [])],
      candle: candleByDate.get(point.date) ?? "excluded",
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
      latestSignal: latestIndividual ?? null,
      trendState: deriveTrendState(strategy),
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
