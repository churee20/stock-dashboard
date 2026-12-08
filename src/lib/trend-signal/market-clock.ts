import dayjs from "dayjs"
import timezone from "dayjs/plugin/timezone"
import utc from "dayjs/plugin/utc"

import type { MarketConfig } from "@/lib/types/trend-signal"

dayjs.extend(utc)
dayjs.extend(timezone)

export interface MarketClock {
  /** 시장 현지 기준 오늘 YYYY-MM-DD */
  localDate: string
  /** 현지 시각 HH:mm */
  localTime: string
  /** 주말이면 true (공휴일은 판단하지 않음 — 휴장일은 데이터가 없는 날로 처리) */
  isWeekend: boolean
  /** 현지 오늘 정규장 마감 시각이 지났는지 */
  isAfterClose: boolean
  /** 현지 오늘 종가를 확정으로 저장해도 되는 시각(confirmAfter)이 지났는지 */
  isCloseConfirmed: boolean
  /** 평일 정규장 중인지 (장중 가격 옵션 활성 조건) */
  isTradingSession: boolean
}

/**
 * now 시점의 시장 현지 시계. 서머타임은 IANA 시간대(dayjs tz)가 자동 반영한다.
 * 예) US 마감 16:00 ET = 여름 20:00 UTC, 겨울 21:00 UTC
 */
export function getMarketClock(now: Date, market: MarketConfig): MarketClock {
  const local = dayjs(now).tz(market.timezone)
  const localTime = local.format("HH:mm")
  const weekday = local.day()
  const isWeekend = weekday === 0 || weekday === 6

  return {
    localDate: local.format("YYYY-MM-DD"),
    localTime,
    isWeekend,
    isAfterClose: localTime >= market.close,
    isCloseConfirmed: localTime >= market.confirmAfter,
    isTradingSession: !isWeekend && localTime >= market.open && localTime < market.close,
  }
}

/**
 * 확정 종가로 저장할 수 있는 마지막 현지 날짜.
 * 현지 오늘 확정 시각(confirmAfter)이 지났으면 오늘, 아니면 어제까지(어제가 휴장이면 데이터가 없을 뿐이다).
 */
export function getLastConfirmableDate(now: Date, market: MarketConfig): string {
  const clock = getMarketClock(now, market)
  if (clock.isCloseConfirmed) return clock.localDate
  return dayjs(clock.localDate).subtract(1, "day").format("YYYY-MM-DD")
}
