"use client"

import { YearMonthRangeSelect } from "@/components/forms/year-month-range-select"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { YearMonthRange } from "@/lib/trend-signal/filter"

/** 종목 선택 값: 종목코드 또는 전체 */
export const ALL_TICKERS = "all"

export interface TrendSignalFilterValue {
  ticker: string
  range: YearMonthRange
}

interface TrendSignalFilterBarProps {
  tickers: readonly { code: string; name: string }[]
  yearOptions: number[]
  value: TrendSignalFilterValue
  onChange: (value: TrendSignalFilterValue) => void
}

// 차트·신호 내역 조회 조건 (종목명, 연월 ~ 연월)
export function TrendSignalFilterBar({ tickers, yearOptions, value, onChange }: TrendSignalFilterBarProps) {
  // SelectValue가 코드 대신 종목명을 보여 주도록 items를 넘긴다
  const tickerItems = [
    { value: ALL_TICKERS, label: "전체 종목" },
    ...tickers.map((ticker) => ({ value: ticker.code, label: ticker.name })),
  ]

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
      <Select
        items={tickerItems}
        value={value.ticker}
        onValueChange={(ticker) => onChange({ ...value, ticker: ticker ?? ALL_TICKERS })}
      >
        <SelectTrigger aria-label="종목 선택" className="min-w-40">
          <SelectValue placeholder="종목" />
        </SelectTrigger>
        <SelectContent>
          {tickerItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <YearMonthRangeSelect
        value={value.range}
        onChange={(range) => onChange({ ...value, range })}
        yearOptions={yearOptions}
      />
    </div>
  )
}
