import type { SignalKind } from "@/lib/types/trend-signal"

// "매수/매도 분석" 화면의 조회 조건(종목·연월 범위)과 신호 행의 매매 판단을 계산하는 순수 함수입니다.
// 클라이언트 컴포넌트에서 쓰므로 서버 전용 모듈을 import하지 않습니다.

/** 연월 범위 (월은 1~12) */
export interface YearMonthRange {
  fromYear: number
  fromMonth: number
  toYear: number
  toMonth: number
}

/** 신호 행의 매매 판단: 추세 매수 → 매수, 추세 매도 → 매도, 그 외(5일선·20일선 신호만) → 관망 */
export type SignalAction = "buy" | "watch" | "sell"

export const SIGNAL_ACTION_LABELS: Record<SignalAction, string> = {
  buy: "매수",
  watch: "관망",
  sell: "매도",
}

/** 같은 날 신호 묶음의 매매 판단. 실제 매매는 추세 신호로만 하므로 개별 신호는 관망으로 본다 */
export function signalAction(signals: readonly SignalKind[]): SignalAction {
  if (signals.includes("trendBuy")) return "buy"
  if (signals.includes("trendSell")) return "sell"
  return "watch"
}

function toYearMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`
}

/**
 * 연월 범위를 날짜 문자열 경계로 바꾼다. 시작이 끝보다 늦으면 서로 바꿔 해석한다.
 * 끝 경계는 "YYYY-MM-31"로 두어 문자열 비교만으로 그 달 말일까지 포함한다.
 */
export function rangeToDateBounds(range: YearMonthRange): { from: string; to: string } {
  const fromKey = toYearMonthKey(range.fromYear, range.fromMonth)
  const toKey = toYearMonthKey(range.toYear, range.toMonth)
  const [start, end] = fromKey <= toKey ? [fromKey, toKey] : [toKey, fromKey]
  return { from: `${start}-01`, to: `${end}-31` }
}

/** 날짜(YYYY-MM-DD)가 연월 범위 안에 있는 항목만 남긴다 (원래 순서 유지) */
export function filterByYearMonthRange<T extends { date: string }>(
  items: readonly T[],
  range: YearMonthRange
): T[] {
  const { from, to } = rangeToDateBounds(range)
  return items.filter((item) => item.date >= from && item.date <= to)
}

/** 날짜 목록의 첫 달~마지막 달을 기본 범위로 쓴다. 날짜가 없으면 null */
export function defaultYearMonthRange(dates: readonly string[]): YearMonthRange | null {
  if (dates.length === 0) return null
  const sorted = [...dates].sort()
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  return {
    fromYear: Number(first.slice(0, 4)),
    fromMonth: Number(first.slice(5, 7)),
    toYear: Number(last.slice(0, 4)),
    toMonth: Number(last.slice(5, 7)),
  }
}

/** 날짜 목록에 나오는 연도 (오름차순) */
export function yearOptionsFromDates(dates: readonly string[]): number[] {
  return [...new Set(dates.map((date) => Number(date.slice(0, 4))))].sort((a, b) => a - b)
}
