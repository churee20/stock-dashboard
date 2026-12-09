import { describe, expect, it } from "vitest"

import {
  defaultYearMonthRange,
  filterByYearMonthRange,
  rangeToDateBounds,
  signalAction,
  yearOptionsFromDates,
} from "@/lib/trend-signal/filter"

describe("signalAction", () => {
  it("추세 매수가 있으면 매수", () => {
    expect(signalAction(["up20", "trendBuy"])).toBe("buy")
  })

  it("추세 매도가 있으면 매도", () => {
    expect(signalAction(["break20", "trendSell"])).toBe("sell")
  })

  it("개별 신호만 있으면 관망", () => {
    expect(signalAction(["buy5"])).toBe("watch")
    expect(signalAction(["break5", "break20"])).toBe("watch")
  })
})

describe("연월 범위", () => {
  const items = [
    { date: "2026-01-31" },
    { date: "2026-02-01" },
    { date: "2026-02-28" },
    { date: "2026-03-02" },
  ]

  it("시작 달 1일부터 끝 달 말일까지 포함한다", () => {
    const range = { fromYear: 2026, fromMonth: 2, toYear: 2026, toMonth: 2 }
    expect(rangeToDateBounds(range)).toEqual({ from: "2026-02-01", to: "2026-02-31" })
    expect(filterByYearMonthRange(items, range).map((item) => item.date)).toEqual([
      "2026-02-01",
      "2026-02-28",
    ])
  })

  it("시작이 끝보다 늦으면 바꿔서 해석한다", () => {
    const range = { fromYear: 2026, fromMonth: 3, toYear: 2026, toMonth: 1 }
    expect(filterByYearMonthRange(items, range)).toHaveLength(4)
  })

  it("연도를 넘는 범위", () => {
    const range = { fromYear: 2025, fromMonth: 12, toYear: 2026, toMonth: 1 }
    expect(filterByYearMonthRange([{ date: "2025-11-30" }, { date: "2025-12-01" }, ...items], range)).toEqual([
      { date: "2025-12-01" },
      { date: "2026-01-31" },
    ])
  })

  it("기본 범위와 연도 옵션은 날짜 목록에서 만든다", () => {
    const dates = ["2026-12-08", "2025-09-01", "2026-03-02"]
    expect(defaultYearMonthRange(dates)).toEqual({ fromYear: 2025, fromMonth: 9, toYear: 2026, toMonth: 12 })
    expect(defaultYearMonthRange([])).toBeNull()
    expect(yearOptionsFromDates(dates)).toEqual([2025, 2026])
  })
})
