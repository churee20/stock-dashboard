import { describe, expect, it } from "vitest"

import krPrices from "@/lib/trend-signal/__fixtures__/prices-20261208.json"
import usPrices from "@/lib/trend-signal/__fixtures__/prices-us-20261207.json"
import { trendSignalConfig } from "@/lib/trend-signal/config"
import { appendIntradayPrice } from "@/lib/trend-signal/intraday"
import { getTrendSignalViewData, type TrendSignalServiceDeps } from "@/lib/trend-signal/service"
import type { DailyPrice } from "@/lib/types/trend-signal"

const fixtures: Record<string, DailyPrice[]> = { ...krPrices, ...usPrices }
const KR = trendSignalConfig.markets.KR
const US = trendSignalConfig.markets.US

// 12/8 장중 행이 없는 국내 확정 데이터 (12/7까지)
const confirmedUntil = (code: string, lastDate: string) =>
  fixtures[code].filter((price) => price.date <= lastDate).map(({ date, close }) => ({ date, close }))

const unix = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)

describe("appendIntradayPrice", () => {
  const base: DailyPrice[] = [{ date: "2026-12-07", close: 100 }]

  it("현재가 시각이 현지 오늘이면 잠정 행을 붙인다 (KR은 원 단위 반올림)", () => {
    const quote = { price: 26075.4, marketTime: unix("2026-12-08T01:30:00Z") } // 10:30 KST
    expect(appendIntradayPrice(base, quote, KR, "2026-12-08")).toEqual([
      ...base,
      { date: "2026-12-08", close: 26075, open: null, high: null, low: null, volume: null, provisional: true },
    ])
  })

  it("당일 봉 시가·고가·저가·거래량이 있으면 잠정 행에 함께 붙인다 (캔들 유형용)", () => {
    const quote = {
      price: 26475.2,
      marketTime: unix("2026-12-08T01:30:00Z"),
      open: 26700.4,
      high: 26800,
      low: 26300,
      volume: 1000,
    }
    expect(appendIntradayPrice(base, quote, KR, "2026-12-08")[1]).toEqual({
      date: "2026-12-08",
      close: 26475,
      open: 26700,
      high: 26800,
      low: 26300,
      volume: 1000,
      provisional: true,
    })
  })

  it("현재가가 지난 날짜(휴장일)거나 이미 오늘 확정 행이 있으면 붙이지 않는다", () => {
    const oldQuote = { price: 101, marketTime: unix("2026-12-07T06:30:00Z") }
    expect(appendIntradayPrice(base, oldQuote, KR, "2026-12-08")).toEqual(base)
    const todayQuote = { price: 101, marketTime: unix("2026-12-08T01:30:00Z") }
    const withToday = [...base, { date: "2026-12-08", close: 102 }]
    expect(appendIntradayPrice(withToday, todayQuote, KR, "2026-12-08")).toEqual(withToday)
  })

  it("US는 미국 동부 날짜와 소수 4자리", () => {
    const quote = { price: 70.123456, marketTime: unix("2026-12-08T15:00:00Z") } // 10:00 ET
    const result = appendIntradayPrice(base, quote, US, "2026-12-08")
    expect(result[1]).toEqual({
      date: "2026-12-08",
      close: 70.1235,
      open: null,
      high: null,
      low: null,
      volume: null,
      provisional: true,
    })
  })
})

describe("getTrendSignalViewData 장중 옵션", () => {
  const makeDeps = (fail: string[] = []) => {
    const calls: string[] = []
    const deps: TrendSignalServiceDeps = {
      getStockDailyPrices: async (tickers) =>
        new Map(
          tickers.map((code) => [code, confirmedUntil(code, "2026-12-07")])
        ),
      fetchQuote: async (symbol) => {
        calls.push(symbol)
        if (fail.includes(symbol)) throw new Error("timeout")
        const intraday: Record<string, number> = { "396500.KS": 26075, "005930.KS": 183800, "000660.KS": 1236000 }
        return { price: intraday[symbol] ?? 50, marketTime: unix("2026-12-08T01:30:00Z") }
      },
    }
    return { deps, calls }
  }
  // 2026-12-08 10:30 KST = 2026-12-07 20:30 ET (미국 장 마감 후)
  const krSession = new Date("2026-12-08T01:30:00Z")

  it("기본(옵션 꺼짐)은 현재가를 조회하지 않고 확정 종가만 사용", async () => {
    const { deps, calls } = makeDeps()
    const data = await getTrendSignalViewData({ now: krSession, deps })
    expect(calls).toEqual([])
    const kr = data.markets.find((m) => m.market === "KR")
    expect(kr?.intraday).toEqual({ available: true, applied: false, failedTickers: [] })
    expect(kr?.tickers[0].summary?.date).toBe("2026-12-07")
  })

  it("국내 장중에 켜면 국내 종목만 잠정 반영하고, 미국은 장 마감이라 비활성", async () => {
    const { deps, calls } = makeDeps()
    const data = await getTrendSignalViewData({ includeIntraday: true, now: krSession, deps })
    expect(calls).toEqual(["396500.KS", "005930.KS", "000660.KS"])
    const kr = data.markets.find((m) => m.market === "KR")
    const us = data.markets.find((m) => m.market === "US")
    expect(kr?.intraday.applied).toBe(true)
    expect(us?.intraday).toEqual({ available: false, applied: false, failedTickers: [] })
    const samsung = kr?.tickers.find((t) => t.code === "005930")
    // 요구사항 10절 기준값 (12/8 장중 183,800원)
    expect(samsung?.summary).toMatchObject({ date: "2026-12-08", close: 183800, provisional: true })
    expect(Math.round(samsung?.summary?.ma5 ?? 0)).toBe(190920)
    expect(Math.round(samsung?.summary?.ma20 ?? 0)).toBe(190465)
  })

  it("현재가 조회 실패 종목은 확정 종가로 계산하고 실패 목록에 남긴다", async () => {
    const { deps } = makeDeps(["005930.KS"])
    const data = await getTrendSignalViewData({ includeIntraday: true, now: krSession, deps })
    const kr = data.markets.find((m) => m.market === "KR")
    expect(kr?.intraday.failedTickers).toEqual(["삼성전자"])
    expect(kr?.tickers.find((t) => t.code === "005930")?.summary?.date).toBe("2026-12-07")
    expect(kr?.tickers.find((t) => t.code === "000660")?.summary?.provisional).toBe(true)
  })

  it("미국 장중(10:00 ET)에는 국내가 장 마감이라 미국만 조회", async () => {
    const { deps, calls } = makeDeps()
    const usSession = new Date("2026-12-08T15:00:00Z")
    const data = await getTrendSignalViewData({ includeIntraday: true, now: usSession, deps })
    expect(calls).toEqual(["QLD", "USD", "SOXL", "SOXX", "QQQM", "SPYM"])
    expect(data.markets.find((m) => m.market === "KR")?.intraday.available).toBe(false)
  })
})
