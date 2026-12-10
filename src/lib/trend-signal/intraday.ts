import dayjs from "dayjs"
import timezone from "dayjs/plugin/timezone"
import utc from "dayjs/plugin/utc"

import { roundPrice } from "@/lib/market-data/yahoo-parser"
import type { DailyPrice, MarketConfig } from "@/lib/types/trend-signal"

dayjs.extend(utc)
dayjs.extend(timezone)

export interface IntradayQuote {
  price: number
  /** 현재가 시각 (unix seconds) */
  marketTime: number
  /** 당일 봉 시가·고가·저가·거래량 (있으면 잠정 행의 캔들 유형 계산에 쓴다) */
  open?: number | null
  high?: number | null
  low?: number | null
  volume?: number | null
}

function toPrice(value: number | null | undefined, digits: number): number | null {
  return value != null && value > 0 ? roundPrice(value, digits) : null
}

/**
 * 확정 종가 뒤에 장중 현재가를 오늘 잠정 행으로 붙인다 (저장하지 않는 값).
 * - 현재가 시각의 현지 날짜가 오늘(localDate)이 아니면 붙이지 않는다 (공휴일 휴장 등 지난 값)
 * - 확정 데이터에 이미 오늘 이후 행이 있으면 붙이지 않는다
 * 원본 배열은 바꾸지 않는다.
 */
export function appendIntradayPrice(
  prices: readonly DailyPrice[],
  quote: IntradayQuote,
  market: MarketConfig,
  localDate: string
): DailyPrice[] {
  const quoteDate = dayjs.unix(quote.marketTime).tz(market.timezone).format("YYYY-MM-DD")
  const lastDate = prices[prices.length - 1]?.date
  if (quoteDate !== localDate || !(quote.price > 0)) return [...prices]
  if (lastDate !== undefined && lastDate >= localDate) return [...prices]

  return [
    ...prices,
    {
      date: localDate,
      close: roundPrice(quote.price, market.priceDigits),
      open: toPrice(quote.open, market.priceDigits),
      high: toPrice(quote.high, market.priceDigits),
      low: toPrice(quote.low, market.priceDigits),
      volume: quote.volume ?? null,
      provisional: true,
    },
  ]
}
