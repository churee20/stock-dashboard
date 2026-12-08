import dayjs from "dayjs"

import { fetchYahooDailyCloses } from "@/lib/market-data/yahoo-client"
import { parseYahooDailyCloses } from "@/lib/market-data/yahoo-parser"
import { upsertStockDailyPrices } from "@/lib/supabase/collect"
import { getLatestTradeDates } from "@/lib/supabase/queries"
import { trendSignalConfig } from "@/lib/trend-signal/config"
import { getLastConfirmableDate } from "@/lib/trend-signal/market-clock"
import { mapDailyPriceToStockDailyPriceInsert } from "@/lib/types/mappers"
import type { DailyPrice, MarketCode, TrendSignalConfig } from "@/lib/types/trend-signal"

export interface TickerCollectResult {
  ticker: string
  market: MarketCode
  /** 요청 범위. 이미 최신이면 null */
  requestedFrom: string | null
  requestedTo: string
  fetched: number
  upserted: number
  firstDate?: string
  lastDate?: string
  error?: string
}

export interface TrendPriceCollectResult {
  dryRun: boolean
  perTicker: TickerCollectResult[]
}

// 외부 의존(DB·Yahoo)을 주입할 수 있게 해서 수집 흐름을 단위 테스트한다
export interface CollectPriceDeps {
  getLatestTradeDates: (tickers: readonly string[]) => Promise<Map<string, string>>
  fetchDailyCloses: (
    symbol: string,
    fromDate: string,
    toDate: string,
    market: TrendSignalConfig["markets"][MarketCode]
  ) => Promise<DailyPrice[]>
  upsertPrices: typeof upsertStockDailyPrices
}

const defaultDeps: CollectPriceDeps = {
  getLatestTradeDates,
  fetchDailyCloses: async (symbol, fromDate, toDate, market) => {
    const result = await fetchYahooDailyCloses(symbol, fromDate, toDate)
    return parseYahooDailyCloses(result, { market, fromDate, toDate })
  },
  upsertPrices: upsertStockDailyPrices,
}

/**
 * 증분 수집 범위를 정한다.
 * - 저장 이력이 없으면 시작일 − 워밍업 달력 일수부터
 * - 있으면 마지막 저장일 다음 날부터
 * - 끝은 확정 종가로 저장 가능한 마지막 현지 날짜. 시작이 끝보다 늦으면 받을 것이 없다(null)
 */
export function planFetchRange(input: {
  latestDate: string | undefined
  startDate: string
  warmupCalendarDays: number
  lastConfirmableDate: string
}): { from: string; to: string } | null {
  const from = input.latestDate
    ? dayjs(input.latestDate).add(1, "day").format("YYYY-MM-DD")
    : dayjs(input.startDate).subtract(input.warmupCalendarDays, "day").format("YYYY-MM-DD")
  const to = input.lastConfirmableDate
  return from <= to ? { from, to } : null
}

/**
 * 설정된 전 종목의 확정 종가를 Yahoo에서 증분 수집해 stock_daily_prices에 저장한다.
 * 종목별로 실패를 격리하므로 한 종목이 실패해도 나머지는 저장된다. dryRun이면 조회만 하고 저장하지 않는다.
 * 마지막 저장일 조회 자체가 실패하면(DB 장애) throw하며, 호출부(cron)가 이를 다른 수집과 분리해 처리한다.
 */
export async function collectTrendPrices(options: {
  now: Date
  dryRun: boolean
  config?: TrendSignalConfig
  deps?: CollectPriceDeps
}): Promise<TrendPriceCollectResult> {
  const { now, dryRun, config = trendSignalConfig, deps = defaultDeps } = options
  const collectedAt = now.toISOString()
  const latestDates = await deps.getLatestTradeDates(config.tickers.map((t) => t.code))

  const settled = await Promise.allSettled(
    config.tickers.map(async (ticker): Promise<TickerCollectResult> => {
      const market = config.markets[ticker.market]
      const lastConfirmableDate = getLastConfirmableDate(now, market)
      const range = planFetchRange({
        latestDate: latestDates.get(ticker.code),
        startDate: config.startDate,
        warmupCalendarDays: config.warmupCalendarDays,
        lastConfirmableDate,
      })
      const base = {
        ticker: ticker.code,
        market: ticker.market,
        requestedFrom: range?.from ?? null,
        requestedTo: range?.to ?? lastConfirmableDate,
      }
      if (!range) return { ...base, fetched: 0, upserted: 0 }

      // 파서가 범위를 자르지만, 주입된 조회 함수에 대비해 미확정 날짜를 한 번 더 걸러낸다
      const prices = (await deps.fetchDailyCloses(ticker.symbol, range.from, range.to, market)).filter(
        (price) => price.date >= range.from && price.date <= range.to
      )
      const rows = prices.map((price) =>
        mapDailyPriceToStockDailyPriceInsert(price, ticker.code, ticker.market, collectedAt)
      )
      const { upserted } = dryRun ? { upserted: 0 } : await deps.upsertPrices(rows)

      return {
        ...base,
        fetched: prices.length,
        upserted,
        ...(prices.length > 0
          ? { firstDate: prices[0].date, lastDate: prices[prices.length - 1].date }
          : {}),
      }
    })
  )

  return {
    dryRun,
    perTicker: settled.map((result, index) => {
      if (result.status === "fulfilled") return result.value
      const ticker = config.tickers[index]
      console.error(`[trend-prices] ${ticker.code} 수집 실패:`, result.reason)
      return {
        ticker: ticker.code,
        market: ticker.market,
        requestedFrom: null,
        requestedTo: getLastConfirmableDate(now, config.markets[ticker.market]),
        fetched: 0,
        upserted: 0,
        error: String(result.reason),
      }
    }),
  }
}
