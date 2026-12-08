"use client"

import { usePathname, useRouter } from "next/navigation"
import { useTransition } from "react"

import { SignalHistoryTable } from "@/components/trend-signal/signal-history-table"
import { TrendSignalChart } from "@/components/trend-signal/trend-signal-chart"
import { TrendRuleDescription } from "@/components/trend-signal/trend-rule-description"
import { TrendSummaryCard } from "@/components/trend-signal/trend-summary-card"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { MarketView, SignalEvent, TrendSignalViewData } from "@/lib/types/trend-signal"

interface TrendSignalViewContainerProps {
  data: TrendSignalViewData
}

// 시장 내 전 종목의 신호를 최신순으로 합친다 (같은 날은 설정 순서 유지)
function mergeEvents(market: MarketView): SignalEvent[] {
  return market.tickers
    .flatMap((ticker) => ticker.events)
    .sort((a, b) => b.date.localeCompare(a.date))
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

export function TrendSignalViewContainer({ data }: TrendSignalViewContainerProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()
  const defaultMarket = data.markets[0]?.market

  // 서버에서 다시 계산하도록 URL만 바꾼다 (값은 저장하지 않음)
  const handleIntradayChange = (checked: boolean) => {
    startTransition(() => {
      router.replace(checked ? `${pathname}?intraday=1` : pathname, { scroll: false })
    })
  }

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
              <IntradaySwitch
                market={market}
                checked={data.includeIntraday}
                pending={pending}
                onChange={handleIntradayChange}
              />
            </div>

            <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {market.tickers.map((ticker) => (
                <TrendSummaryCard key={ticker.code} ticker={ticker} />
              ))}
            </section>

            {/* 종목별 차트 (요구사항 8-2: 종목당 1개, 세로 나열) */}
            <section className="flex flex-col gap-6">
              <h2 className="text-lg font-semibold">종목별 차트</h2>
              {market.tickers
                .filter((ticker) => ticker.points.length > 0)
                .map((ticker) => (
                  <TrendSignalChart key={ticker.code} ticker={ticker} />
                ))}
            </section>

            <section className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">신호 발생 내역</h2>
              <SignalHistoryTable events={mergeEvents(market)} />
            </section>
          </TabsContent>
        ))}
      </Tabs>

      <TrendRuleDescription
        startDate={data.startDate}
        params={data.params}
        includeIntraday={data.markets.some((market) => market.intraday.applied)}
      />
    </div>
  )
}
