"use client"

import { usePathname, useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"

import { SignalHistoryTable } from "@/components/trend-signal/signal-history-table"
import { TrendSignalChart } from "@/components/trend-signal/trend-signal-chart"
import {
  ALL_TICKERS,
  TrendSignalFilterBar,
  type TrendSignalFilterValue,
} from "@/components/trend-signal/trend-signal-filter-bar"
import { TrendRuleDescription } from "@/components/trend-signal/trend-rule-description"
import { TrendSummaryCard } from "@/components/trend-signal/trend-summary-card"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  defaultYearMonthRange,
  filterByYearMonthRange,
  yearOptionsFromDates,
} from "@/lib/trend-signal/filter"
import { RULE_LABELS } from "@/lib/trend-signal/labels"
import type {
  MarketView,
  SignalEvent,
  StrategyRuleKind,
  TickerView,
  TrendSignalViewData,
} from "@/lib/types/trend-signal"

interface TrendSignalViewContainerProps {
  data: TrendSignalViewData
}

// 종목들의 신호를 최신순으로 합친다 (같은 날은 설정 순서 유지)
function mergeEvents(tickers: readonly TickerView[]): SignalEvent[] {
  return tickers.flatMap((ticker) => ticker.events).sort((a, b) => b.date.localeCompare(a.date))
}

/** 화면 기본 규칙(E안+캔들)이 먼저 */
const RULE_OPTIONS: readonly StrategyRuleKind[] = ["ePlanCandle", "trend"]

/** 조회 URL: 기본값(장중 제외·E안+캔들)은 쿼리에서 뺀다 */
function viewHref(pathname: string, options: { intraday: boolean; rule: StrategyRuleKind }): string {
  const params = new URLSearchParams()
  if (options.intraday) params.set("intraday", "1")
  if (options.rule === "trend") params.set("rule", "trend")
  const query = params.toString()
  return query ? `${pathname}?${query}` : pathname
}

interface RuleSelectorProps {
  value: StrategyRuleKind
  pending: boolean
  onChange: (rule: StrategyRuleKind) => void
}

// 매매 규칙 선택 (012-13: E안+캔들 기본, 추세 규칙 전환)
function RuleSelector({ value, pending, onChange }: RuleSelectorProps) {
  return (
    <div className="flex items-center gap-2 text-sm" role="group" aria-label="매매 규칙">
      <span className="text-muted-foreground">매매 규칙</span>
      <div className="inline-flex rounded-md border border-border p-0.5">
        {RULE_OPTIONS.map((rule) => (
          <Button
            key={rule}
            type="button"
            size="sm"
            variant={value === rule ? "default" : "ghost"}
            aria-pressed={value === rule}
            disabled={pending}
            onClick={() => value !== rule && onChange(rule)}
            className="h-7 px-3"
          >
            {RULE_LABELS[rule]}
          </Button>
        ))}
      </div>
    </div>
  )
}

interface IntradaySwitchProps {
  market: MarketView
  checked: boolean
  pending: boolean
  onChange: (checked: boolean) => void
}

// 장중 가격 포함 스위치 (정규장이 아닌 시장에서는 비활성)
function IntradaySwitch({ market, checked, pending, onChange }: IntradaySwitchProps) {
  const id = `intraday-${market.market}`
  const { available, failedTickers } = market.intraday

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex items-center gap-2 text-sm">
        <Switch
          id={id}
          checked={checked && available}
          disabled={!available || pending}
          onCheckedChange={onChange}
        />
        장중 가격 포함
        {pending && <span className="text-xs text-muted-foreground">계산 중…</span>}
      </label>
      {!available && (
        <p className="text-xs text-muted-foreground">정규장 시간이 아니어서 확정 종가만 사용합니다.</p>
      )}
      {checked && available && failedTickers.length > 0 && (
        <p className="text-xs text-destructive">
          현재가 조회에 실패해 확정 종가로 계산했습니다: {failedTickers.join(", ")}
        </p>
      )}
    </div>
  )
}

// 조회 조건(종목·연월 범위)을 적용한 차트와 신호 발생 내역.
// 지표·신호는 전체 기간으로 계산된 값을 그대로 두고 표시 범위만 줄인다 (요약 카드는 항상 최신 상태)
function FilteredMarketSection({ market, rule }: { market: MarketView; rule: StrategyRuleKind }) {
  const allDates = useMemo(
    () => market.tickers.flatMap((ticker) => ticker.points.map((point) => point.date)),
    [market.tickers]
  )
  const yearOptions = useMemo(() => yearOptionsFromDates(allDates), [allDates])
  const [filter, setFilter] = useState<TrendSignalFilterValue | null>(() => {
    const range = defaultYearMonthRange(allDates)
    return range ? { ticker: ALL_TICKERS, range } : null
  })

  const tickers = useMemo(() => {
    if (!filter) return market.tickers
    const selected =
      filter.ticker === ALL_TICKERS
        ? market.tickers
        : market.tickers.filter((ticker) => ticker.code === filter.ticker)
    return selected.map((ticker) => ({
      ...ticker,
      points: filterByYearMonthRange(ticker.points, filter.range),
      events: filterByYearMonthRange(ticker.events, filter.range),
    }))
  }, [market.tickers, filter])

  const chartTickers = tickers.filter((ticker) => ticker.points.length > 0)

  return (
    <>
      {filter && (
        <TrendSignalFilterBar
          tickers={market.tickers}
          yearOptions={yearOptions}
          value={filter}
          onChange={setFilter}
        />
      )}

      {/* 종목별 차트 (요구사항 8-2: 종목당 1개, 세로 나열) */}
      <section className="flex flex-col gap-6">
        <h2 className="text-lg font-semibold">종목별 차트</h2>
        {chartTickers.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">조회 조건에 해당하는 시세가 없습니다.</p>
        ) : (
          chartTickers.map((ticker) => <TrendSignalChart key={ticker.code} ticker={ticker} rule={rule} />)
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">신호 발생 내역</h2>
        <SignalHistoryTable events={mergeEvents(tickers)} rule={rule} />
      </section>
    </>
  )
}

export function TrendSignalViewContainer({ data }: TrendSignalViewContainerProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()
  const defaultMarket = data.markets[0]?.market

  // 서버에서 다시 계산하도록 URL만 바꾼다 (값은 저장하지 않음)
  const navigate = (options: { intraday: boolean; rule: StrategyRuleKind }) => {
    startTransition(() => {
      router.replace(viewHref(pathname, options), { scroll: false })
    })
  }
  const handleIntradayChange = (checked: boolean) => navigate({ intraday: checked, rule: data.rule })
  const handleRuleChange = (rule: StrategyRuleKind) => navigate({ intraday: data.includeIntraday, rule })

  if (!defaultMarket) {
    return <p className="py-8 text-center text-sm text-muted-foreground">설정된 종목이 없습니다.</p>
  }

  return (
    <div className="flex flex-col gap-6">
      <Tabs defaultValue={defaultMarket}>
        <TabsList>
          {data.markets.map((market) => (
            <TabsTrigger key={market.market} value={market.market}>
              {market.label} ({market.tickers.length})
            </TabsTrigger>
          ))}
        </TabsList>

        {data.markets.map((market) => (
          <TabsContent key={market.market} value={market.market} className="flex flex-col gap-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                기준일: {market.lastDate ?? "-"}
                {market.market === "US" && " (미국 동부 날짜)"}
              </p>
              <div className="flex flex-col items-start gap-2 sm:items-end">
                <RuleSelector value={data.rule} pending={pending} onChange={handleRuleChange} />
                <IntradaySwitch
                  market={market}
                  checked={data.includeIntraday}
                  pending={pending}
                  onChange={handleIntradayChange}
                />
              </div>
            </div>

            <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {market.tickers.map((ticker) => (
                <TrendSummaryCard key={ticker.code} ticker={ticker} rule={data.rule} />
              ))}
            </section>

            <FilteredMarketSection market={market} rule={data.rule} />
          </TabsContent>
        ))}
      </Tabs>

      <TrendRuleDescription
        rule={data.rule}
        startDate={data.startDate}
        params={data.params}
        includeIntraday={data.markets.some((market) => market.intraday.applied)}
      />
    </div>
  )
}
