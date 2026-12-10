import { describe, expect, it, vi } from "vitest"

import type { YahooChartResult } from "@/lib/market-data/yahoo-client"
import { parseYahooDailyCloses, roundPrice } from "@/lib/market-data/yahoo-parser"
import { collectTrendPrices, planFetchRange, type CollectPriceDeps } from "@/lib/trend-signal/collect-prices"
import { trendSignalConfig } from "@/lib/trend-signal/config"
import { getLastConfirmableDate, getMarketClock } from "@/lib/trend-signal/market-clock"
import type { TrendSignalConfig } from "@/lib/types/trend-signal"

const KR = trendSignalConfig.markets.KR
const US = trendSignalConfig.markets.US
const unix = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)
// 시가·고가·저가·거래량이 응답에 없을 때의 값
const NO_OHLCV = { open: null, high: null, low: null, volume: null }

function chart(
  timezone: string,
  rows: Array<[string, number | null]>
): YahooChartResult {
  return {
    meta: { symbol: "TEST", exchangeTimezoneName: timezone },
    timestamp: rows.map(([iso]) => unix(iso)),
    indicators: { quote: [{ close: rows.map(([, close]) => close) }] },
  }
}

describe("parseYahooDailyCloses", () => {
  it("KR: 타임스탬프를 서울 날짜로 바꾸고 원 단위 정수로 반올림, null 종가 제거", () => {
    const result = chart("Asia/Seoul", [
      ["2026-12-03T00:00:00Z", 28700.000001],
      ["2026-12-04T00:00:00Z", null],
      ["2026-12-07T00:00:00Z", 26639.6],
    ])
    expect(parseYahooDailyCloses(result, { market: KR, fromDate: "2026-12-01", toDate: "2026-12-31" })).toEqual([
      { date: "2026-12-03", close: 28700, ...NO_OHLCV },
      { date: "2026-12-07", close: 26640, ...NO_OHLCV },
    ])
  })

  it("US: 뉴욕 날짜(09:30 ET 타임스탬프)와 소수 4자리", () => {
    // 2026-12-07 09:30 ET = 14:30 UTC, 2026-07-01 09:30 EDT = 13:30 UTC
    const result = chart("America/New_York", [
      ["2026-07-01T13:30:00Z", 70.0800018],
      ["2026-12-07T14:30:00Z", 131.86001],
    ])
    expect(parseYahooDailyCloses(result, { market: US, fromDate: "2026-01-01", toDate: "2026-12-31" })).toEqual([
      { date: "2026-07-01", close: 70.08, ...NO_OHLCV },
      { date: "2026-12-07", close: 131.86, ...NO_OHLCV },
    ])
  })

  it("요청 범위 밖 날짜는 버리고, 같은 날짜는 마지막 값을 쓴다", () => {
    const result = chart("Asia/Seoul", [
      ["2026-12-01T00:00:00Z", 1],
      ["2026-12-02T00:00:00Z", 2],
      ["2026-12-02T06:00:00Z", 3],
      ["2026-12-03T00:00:00Z", 4],
    ])
    expect(parseYahooDailyCloses(result, { market: KR, fromDate: "2026-12-02", toDate: "2026-12-02" })).toEqual([
      { date: "2026-12-02", close: 3, ...NO_OHLCV },
    ])
  })

  it("시가·고가·저가는 시장 소수 자리로 반올림, 거래량은 정수. 0 이하·null은 null", () => {
    const result: YahooChartResult = {
      meta: { symbol: "TEST", exchangeTimezoneName: "Asia/Seoul" },
      timestamp: [unix("2026-12-03T00:00:00Z"), unix("2026-12-04T00:00:00Z")],
      indicators: {
        quote: [
          {
            open: [28500.4, 0],
            high: [28900.6, null],
            low: [28400, 28000],
            close: [28700, 28100],
            volume: [1234567, null],
          },
        ],
      },
    }
    expect(parseYahooDailyCloses(result, { market: KR, fromDate: "2026-12-01", toDate: "2026-12-31" })).toEqual([
      { date: "2026-12-03", close: 28700, open: 28500, high: 28901, low: 28400, volume: 1234567 },
      { date: "2026-12-04", close: 28100, open: null, high: null, low: 28000, volume: null },
    ])
  })

  it("거래일이 없어 timestamp가 빠진 응답은 빈 배열", () => {
    const result: YahooChartResult = {
      meta: { symbol: "TEST", exchangeTimezoneName: "Asia/Seoul" },
      indicators: { quote: [{}] },
    }
    expect(parseYahooDailyCloses(result, { market: KR, fromDate: "2026-12-01", toDate: "2026-12-31" })).toEqual([])
  })

  it("거래소 시간대가 설정과 다르면 에러", () => {
    const result = chart("America/New_York", [["2026-12-07T14:30:00Z", 1]])
    expect(() => parseYahooDailyCloses(result, { market: KR, fromDate: "2026-12-01", toDate: "2026-12-31" })).toThrow(
      /시간대/
    )
  })

  it("roundPrice", () => {
    expect(roundPrice(70.08000183, 4)).toBe(70.08)
    expect(roundPrice(1236000.4, 0)).toBe(1236000)
  })
})

describe("시장 시계 (마감·서머타임)", () => {
  it("KR: 15:30 KST부터 오늘 종가 확정", () => {
    expect(getMarketClock(new Date("2026-12-08T06:29:00Z"), KR)).toMatchObject({
      localDate: "2026-12-08",
      isAfterClose: false,
      isTradingSession: true,
    })
    expect(getMarketClock(new Date("2026-12-08T06:30:00Z"), KR)).toMatchObject({
      isAfterClose: true,
      isTradingSession: false,
    })
  })

  it("US 겨울(EST): 16:00 ET = 21:00 UTC", () => {
    expect(getMarketClock(new Date("2026-12-07T20:59:00Z"), US).isAfterClose).toBe(false)
    expect(getMarketClock(new Date("2026-12-07T21:00:00Z"), US).isAfterClose).toBe(true)
  })

  it("US 여름(EDT): 16:00 ET = 20:00 UTC", () => {
    expect(getMarketClock(new Date("2026-07-01T19:59:00Z"), US).isAfterClose).toBe(false)
    expect(getMarketClock(new Date("2026-07-01T20:00:00Z"), US).isAfterClose).toBe(true)
  })

  it("주말은 장중이 아니다", () => {
    // 2026-12-05 토요일 11:00 KST
    expect(getMarketClock(new Date("2026-12-05T02:00:00Z"), KR)).toMatchObject({
      isWeekend: true,
      isTradingSession: false,
    })
  })

  it("cron(평일 16:00 KST)에는 KR 당일, US 전날까지 확정", () => {
    const cronTime = new Date("2026-12-08T07:00:00Z") // 16:00 KST = 02:00 ET
    expect(getLastConfirmableDate(cronTime, KR)).toBe("2026-12-08")
    expect(getLastConfirmableDate(cronTime, US)).toBe("2026-12-07")
  })

  it("장중 수동 호출이면 KR도 전날까지만", () => {
    expect(getLastConfirmableDate(new Date("2026-12-08T04:40:00Z"), KR)).toBe("2026-12-07")
  })

  it("마감 직후(시세 지연 구간)에는 아직 확정하지 않는다: KR 15:50, US 16:30 ET", () => {
    expect(getLastConfirmableDate(new Date("2026-12-08T06:49:00Z"), KR)).toBe("2026-12-07") // 15:49 KST
    expect(getLastConfirmableDate(new Date("2026-12-08T06:50:00Z"), KR)).toBe("2026-12-08") // 15:50 KST
    expect(getLastConfirmableDate(new Date("2026-12-07T21:29:00Z"), US)).toBe("2026-12-06") // 16:29 EST
    expect(getLastConfirmableDate(new Date("2026-12-07T21:30:00Z"), US)).toBe("2026-12-07") // 16:30 EST
  })
})

describe("planFetchRange", () => {
  const base = { startDate: "2026-01-01", warmupCalendarDays: 70, lastConfirmableDate: "2026-12-08" }

  it("저장 이력이 없으면 시작일 − 70일부터", () => {
    expect(planFetchRange({ ...base, latestDate: undefined })).toEqual({ from: "2025-10-23", to: "2026-12-08" })
  })

  it("저장 이력이 있으면 마지막 저장일 다음 날부터", () => {
    expect(planFetchRange({ ...base, latestDate: "2026-12-04" })).toEqual({ from: "2026-12-05", to: "2026-12-08" })
  })

  it("이미 최신이면 받을 것이 없다", () => {
    expect(planFetchRange({ ...base, latestDate: "2026-12-08" })).toBeNull()
  })
})

describe("collectTrendPrices", () => {
  const config: TrendSignalConfig = {
    ...trendSignalConfig,
    tickers: [
      { code: "005930", symbol: "005930.KS", name: "삼성전자", kind: "주식", market: "KR" },
      { code: "QLD", symbol: "QLD", name: "QLD", kind: "ETF", market: "US" },
    ],
  }
  const now = new Date("2026-12-08T07:00:00Z") // 16:00 KST

  function makeDeps(overrides: Partial<CollectPriceDeps> = {}): CollectPriceDeps {
    return {
      getLatestTradeDates: vi.fn(async () => new Map([["005930", "2026-12-04"]])),
      fetchDailyCloses: vi.fn(async (_symbol: string, from: string) => [
        { date: from, close: 100 },
        // 확정 범위를 넘는 날짜(미래)는 저장하지 않아야 한다
        { date: "2026-12-09", close: 999 },
      ]),
      upsertPrices: vi.fn(async (rows) => ({ upserted: rows.length })),
      ...overrides,
    }
  }

  it("종목별 증분 범위로 받아 저장하고, 확정 범위 밖 행은 버린다", async () => {
    const deps = makeDeps()
    const result = await collectTrendPrices({ now, dryRun: false, config, deps })

    expect(result.perTicker).toEqual([
      { ticker: "005930", market: "KR", requestedFrom: "2026-12-05", requestedTo: "2026-12-08", fetched: 1, upserted: 1, firstDate: "2026-12-05", lastDate: "2026-12-05" },
      { ticker: "QLD", market: "US", requestedFrom: "2025-10-23", requestedTo: "2026-12-07", fetched: 1, upserted: 1, firstDate: "2025-10-23", lastDate: "2025-10-23" },
    ])
    expect(deps.upsertPrices).toHaveBeenCalledWith([
      { ticker: "005930", market: "KR", trade_date: "2026-12-05", close: 100, ...NO_OHLCV, source: "yahoo", collected_at: now.toISOString() },
    ])
  })

  it("dryRun이면 저장하지 않는다", async () => {
    const deps = makeDeps()
    const result = await collectTrendPrices({ now, dryRun: true, config, deps })
    expect(deps.upsertPrices).not.toHaveBeenCalled()
    expect(result.perTicker.every((t) => t.upserted === 0 && t.fetched === 1)).toBe(true)
  })

  it("한 종목이 실패해도 다른 종목은 저장된다", async () => {
    const deps = makeDeps({
      fetchDailyCloses: vi.fn(async (symbol: string, from: string) => {
        if (symbol === "QLD") throw new Error("차단됨")
        return [{ date: from, close: 100 }]
      }),
    })
    const result = await collectTrendPrices({ now, dryRun: false, config, deps })
    expect(result.perTicker[0]).toMatchObject({ ticker: "005930", upserted: 1 })
    expect(result.perTicker[1]).toMatchObject({ ticker: "QLD", upserted: 0, error: expect.stringContaining("차단됨") })
  })

  it("이미 최신인 종목은 조회하지 않는다", async () => {
    const deps = makeDeps({
      getLatestTradeDates: vi.fn(async () => new Map([["005930", "2026-12-08"], ["QLD", "2026-12-07"]])),
    })
    const result = await collectTrendPrices({ now, dryRun: false, config, deps })
    expect(deps.fetchDailyCloses).not.toHaveBeenCalled()
    expect(result.perTicker.map((t) => t.requestedFrom)).toEqual([null, null])
  })
})
