import { TableRowProfitCell } from "@/components/tables/table-row-profit-cell"
import { CandleLabel } from "@/components/trend-signal/candle-label"
import { SignalLabelList } from "@/components/trend-signal/signal-label-list"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatPrice } from "@/lib/format/round"
import type { TickerView, TrendState } from "@/lib/types/trend-signal"
import { cn } from "@/lib/utils"

interface TrendSummaryCardProps {
  ticker: TickerView
}

function trendStateText(state: TrendState): string {
  switch (state.kind) {
    case "pendingBuy":
      return "다음 거래일 매수"
    case "pendingSell":
      return "다음 거래일 매도"
    case "holding":
      return state.signalDate ? `보유 중 (매수 ${state.signalDate})` : "보유 중"
    case "watching":
      return state.signalDate ? `관망 (매도 ${state.signalDate})` : "관망"
  }
}

// 비율(0.573) → 부호·색이 있는 % 표시
function RateCell({ ratio }: { ratio: number }) {
  return <TableRowProfitCell amount={ratio * 100} unit="rate" />
}

function MaRow({
  label,
  value,
  close,
  currency,
}: {
  label: string
  value: number | null
  close: number
  currency: TickerView["currency"]
}) {
  if (value === null) {
    return (
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-muted-foreground">계산 불가</span>
      </div>
    )
  }
  const above = close > value
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-center gap-2">
        <span className="tabular-nums">{formatPrice(value, currency)}</span>
        <Badge
          variant="outline"
          className={cn(above ? "text-profit-positive" : "text-profit-negative")}
        >
          종가 {above ? "위" : "아래"}
        </Badge>
      </span>
    </div>
  )
}

// 종목 요약 카드 (요구사항 8-1)
export function TrendSummaryCard({ ticker }: TrendSummaryCardProps) {
  const { summary } = ticker

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-baseline gap-x-2">
          <span>{ticker.name}</span>
          <span className="text-xs font-normal text-muted-foreground">
            {ticker.code} · {ticker.kind}
          </span>
        </CardTitle>
        {summary && (
          <CardDescription className="flex items-center gap-1">
            {summary.date} {summary.provisional ? "현재가" : "종가"}
            {summary.provisional && <Badge variant="outline">잠정</Badge>}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent>
        {!summary ? (
          <p className="text-sm text-muted-foreground">{ticker.message ?? "데이터가 없습니다."}</p>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-semibold tabular-nums">
                {formatPrice(summary.close, ticker.currency)}
              </span>
              {summary.changeRate !== null && <RateCell ratio={summary.changeRate} />}
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">캔들</span>
                <CandleLabel candle={summary.candle} />
              </div>
              <MaRow label="MA5" value={summary.ma5} close={summary.close} currency={ticker.currency} />
              <MaRow label="MA20" value={summary.ma20} close={summary.close} currency={ticker.currency} />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">최근 신호</span>
              {summary.latestSignal ? (
                <span className="flex flex-wrap items-center justify-end gap-x-2">
                  <SignalLabelList signals={summary.latestSignal.signals} />
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {summary.latestSignal.date}
                  </span>
                </span>
              ) : (
                <span className="text-muted-foreground">없음</span>
              )}
            </div>

            <div className="flex flex-col gap-1.5 border-t border-border pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">추세 규칙</span>
                <Badge
                  variant={summary.trendState.kind === "watching" ? "secondary" : "default"}
                >
                  {trendStateText(summary.trendState)}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">누적 수익률</span>
                <RateCell ratio={summary.backtest.strategy.totalReturn} />
              </div>
              {summary.backtest.buyAndHold && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">그냥 보유 시</span>
                  <RateCell ratio={summary.backtest.buyAndHold.totalReturn} />
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
