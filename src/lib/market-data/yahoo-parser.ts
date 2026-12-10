import dayjs from "dayjs"
import timezone from "dayjs/plugin/timezone"
import utc from "dayjs/plugin/utc"

import type { YahooChartResult } from "@/lib/market-data/yahoo-client"
import type { DailyPrice, MarketConfig } from "@/lib/types/trend-signal"

dayjs.extend(utc)
dayjs.extend(timezone)

export function roundPrice(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/** 양수 가격만 반올림해 쓰고, 없거나 0 이하면 null (캔들 유형에서 판정제외로 처리) */
function toPrice(value: number | null | undefined, digits: number): number | null {
  return value != null && Number.isFinite(value) && value > 0 ? roundPrice(value, digits) : null
}

function toVolume(value: number | null | undefined): number | null {
  return value != null && Number.isFinite(value) && value >= 0 ? Math.round(value) : null
}

/**
 * Yahoo 일봉 응답을 거래소 현지 날짜 기준 DailyPrice[]로 정제한다.
 * - 타임스탬프 → 시장 시간대의 YYYY-MM-DD
 * - 종가가 null인 행 제거 (휴장일은 원래 데이터에 없음)
 * - 같은 날짜가 여러 번 오면 마지막 값을 사용
 * - 시장별 소수 자리로 반올림 (KR 정수, US 4자리). 시가·고가·저가·거래량은 없으면 null
 * - fromDate~toDate 범위만 남김
 */
export function parseYahooDailyCloses(
  result: YahooChartResult,
  options: { market: MarketConfig; fromDate: string; toDate: string }
): DailyPrice[] {
  const { market, fromDate, toDate } = options

  if (result.meta.exchangeTimezoneName !== market.timezone) {
    throw new Error(
      `거래소 시간대가 설정과 다릅니다(${result.meta.symbol}): 응답 ${result.meta.exchangeTimezoneName}, 설정 ${market.timezone}`
    )
  }

  const timestamps = result.timestamp ?? []
  const quote = result.indicators.quote[0]
  const closes = quote?.close ?? []
  const byDate = new Map<string, DailyPrice>()

  timestamps.forEach((timestamp, index) => {
    const close = closes[index]
    if (close == null || !Number.isFinite(close) || close <= 0) return

    const date = dayjs.unix(timestamp).tz(market.timezone).format("YYYY-MM-DD")
    if (date < fromDate || date > toDate) return

    byDate.set(date, {
      date,
      close: roundPrice(close, market.priceDigits),
      open: toPrice(quote?.open?.[index], market.priceDigits),
      high: toPrice(quote?.high?.[index], market.priceDigits),
      low: toPrice(quote?.low?.[index], market.priceDigits),
      volume: toVolume(quote?.volume?.[index]),
    })
  })

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}
