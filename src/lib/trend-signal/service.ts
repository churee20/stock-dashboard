import dayjs from "dayjs"

import { fetchYahooQuote } from "@/lib/market-data/yahoo-client"
import { getStockDailyPrices } from "@/lib/supabase/queries"
import { trendSignalConfig } from "@/lib/trend-signal/config"
import { appendIntradayPrice, type IntradayQuote } from "@/lib/trend-signal/intraday"
import { getMarketClock } from "@/lib/trend-signal/market-clock"
import { buildTickerView, groupByMarket } from "@/lib/trend-signal/view-model"
import type {
  DailyPrice,
  MarketCode,
  MarketIntradayStatus,
  StrategyRuleKind,
  TickerView,
  TrendSignalConfig,
  TrendSignalViewData,
  TrendTickerConfig,
} from "@/lib/types/trend-signal"

export interface TrendSignalServiceDeps {
  getStockDailyPrices: (tickers: readonly string[], fromDate: string) => Promise<Map<string, DailyPrice[]>>
  /** 장중 현재가 1건 (타임아웃은 클라이언트에서 10초) */
  fetchQuote: (symbol: string) => Promise<IntradayQuote>
}

export interface GetTrendSignalViewDataOptions {
  /** 장중 가격 포함 (?intraday=1) */
  includeIntraday?: boolean
  /** 매매 규칙 (기본 config.defaultRule = E안+캔들) */
  rule?: StrategyRuleKind
  /** 현재 시각 (테스트에서 주입) */
  now?: Date
  config?: TrendSignalConfig
  deps?: TrendSignalServiceDeps
}

const defaultDeps: TrendSignalServiceDeps = {
  getStockDailyPrices,
  fetchQuote: fetchYahooQuote,
}

function errorView(ticker: TrendTickerConfig, config: TrendSignalConfig): TickerView {
  return {
    code: ticker.code,
    name: ticker.name,
    shortName: ticker.shortName ?? ticker.code,
    kind: ticker.kind,
    market: ticker.market,
    currency: config.markets[ticker.market].currency,
    summary: null,
    message: "계산 중 오류가 발생했습니다.",
    points: [],
    events: [],
  }
}

/**
 * "매수/매도 분석" 화면 데이터를 만든다 (Service 레이어).
 * DB에서 워밍업 구간을 포함한 확정 종가를 조회하고, 종목별 계산은 순수 함수(view-model)에 맡긴다.
 * 장중 옵션이 켜져 있으면 정규장 중인 시장의 종목만 현재가를 잠정 행으로 붙여 계산한다(저장하지 않음).
 * DB 조회 실패는 그대로 throw해서 app/error.tsx가 처리하게 하고,
 * 현재가 조회 실패는 확정 종가만으로 계산하고 안내하며, 종목 하나의 계산 오류는 해당 종목 카드에만 안내를 남긴다.
 */
export async function getTrendSignalViewData(
  options: GetTrendSignalViewDataOptions = {}
): Promise<TrendSignalViewData> {
  const {
    includeIntraday = false,
    now = new Date(),
    config = trendSignalConfig,
    deps = defaultDeps,
  } = options
  const rule = options.rule ?? config.defaultRule

  // 최초 수집과 같은 기준으로 워밍업 구간까지 조회한다
  const fetchFrom = dayjs(config.startDate)
    .subtract(config.warmupCalendarDays, "day")
    .format("YYYY-MM-DD")
  const pricesByTicker = await deps.getStockDailyPrices(
    config.tickers.map((ticker) => ticker.code),
    fetchFrom
  )

  // 시장별 정규장 여부 (스위치 활성 조건)
  const marketCodes = Object.keys(config.markets) as MarketCode[]
  const clocks = new Map(marketCodes.map((code) => [code, getMarketClock(now, config.markets[code])]))
  const intradayByMarket: Partial<Record<MarketCode, MarketIntradayStatus>> = {}
  for (const code of marketCodes) {
    intradayByMarket[code] = {
      available: clocks.get(code)?.isTradingSession ?? false,
      applied: false,
      failedTickers: [],
    }
  }

  // 장중 현재가 조회: 옵션이 켜져 있고 해당 시장이 장중인 종목만, 병렬로
  const intradayTickers = includeIntraday
    ? config.tickers.filter((ticker) => intradayByMarket[ticker.market]?.available)
    : []
  const quoteResults = await Promise.allSettled(
    intradayTickers.map((ticker) => deps.fetchQuote(ticker.symbol))
  )
  const quotes = new Map<string, IntradayQuote>()
  intradayTickers.forEach((ticker, index) => {
    const result = quoteResults[index]
    if (result.status === "fulfilled") {
      quotes.set(ticker.code, result.value)
    } else {
      console.error(`[trend-signal] ${ticker.code} 현재가 조회 실패:`, result.reason)
      intradayByMarket[ticker.market]?.failedTickers.push(ticker.name)
    }
  })

  const tickers: TickerView[] = config.tickers.map((ticker) => {
    try {
      const confirmed = pricesByTicker.get(ticker.code) ?? []
      const quote = quotes.get(ticker.code)
      const clock = clocks.get(ticker.market)
      const prices =
        quote && clock
          ? appendIntradayPrice(confirmed, quote, config.markets[ticker.market], clock.localDate)
          : confirmed
      if (prices.length > confirmed.length) {
        const status = intradayByMarket[ticker.market]
        if (status) status.applied = true
      }
      return buildTickerView(ticker, prices, config, rule)
    } catch (error) {
      console.error(`[trend-signal] ${ticker.code} 계산 실패:`, error)
      return errorView(ticker, config)
    }
  })

  return {
    startDate: config.startDate,
    params: {
      shortMa: config.shortMa,
      longMa: config.longMa,
      slopeLookback: config.slopeLookback,
      sellBuffer: config.sellBuffer,
      feeRate: config.feeRate,
    },
    rule,
    includeIntraday,
    markets: groupByMarket(tickers, intradayByMarket),
  }
}
