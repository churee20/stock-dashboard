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

/**
 * Yahoo 일봉 응답을 거래소 현지 날짜 기준 DailyPrice[]로 정제한다.
 * - 타임스탬프 → 시장 시간대의 YYYY-MM-DD
 * - 종가가 null인 행 제거 (휴장일은 원래 데이터에 없음)
 * - 같은 날짜가 여러 번 오면 마지막 값을 사용
 * - 시장별 소수 자리로 반올림 (KR 정수, US 4자리)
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
  const closes = result.indicators.quote[0]?.close ?? []
  const byDate = new Map<string, DailyPrice>()

  timestamps.forEach((timestamp, index) => {
    const close = closes[index]
    if (close == null || !Number.isFinite(close) || close <= 0) return

    const date = dayjs.unix(timestamp).tz(market.timezone).format("YYYY-MM-DD")
    if (date < fromDate || date > toDate) return

    byDate.set(date, { date, close: roundPrice(close, market.priceDigits) })
  })

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}
