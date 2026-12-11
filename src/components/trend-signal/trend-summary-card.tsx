import type { ReactNode } from "react"

import { TableRowProfitCell } from "@/components/tables/table-row-profit-cell"
import { CandleLabel } from "@/components/trend-signal/candle-label"
import { PatternLabel } from "@/components/trend-signal/pattern-label"
import { SignalLabelList } from "@/components/trend-signal/signal-label-list"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatPrice } from "@/lib/format/round"
import { ARRANGEMENT_LABELS, RULE_LABELS, signalReasonLabel } from "@/lib/trend-signal/labels"
import type { LevelView, MaArrangement, StrategyRuleKind, TickerView, TrendState } from "@/lib/types/trend-signal"
import { cn } from "@/lib/utils"

interface TrendSummaryCardProps {
  ticker: TickerView
  rule: StrategyRuleKind
}

function trendStateText(state: TrendState): string {
  const reason = state.reason ? signalReasonLabel(state.reason) : null
  switch (state.kind) {
    case "pendingBuy":
      return reason ? `다음 거래일 매수 (${reason})` : "다음 거래일 매수"
    case "pendingSell":
      return reason ? `다음 거래일 매도 (${reason})` : "다음 거래일 매도"
    case "holding":
      return state.signalDate ? `보유 중 (매수 ${state.signalDate}${reason ? ` ${reason}` : ""})` : "보유 중"
    case "watching":
      return state.signalDate ? `관망 (매도 ${state.signalDate}${reason ? ` ${reason}` : ""})` : "관망"
  }
}

// 앱 색 규칙(D2): 정배열 = 빨강, 역배열 = 파랑
const ARRANGEMENT_CLASS: Record<MaArrangement, string> = {
  bullish: "font-medium text-profit-positive",
  bearish: "font-medium text-profit-negative",
  mixed: "",
  unknown: "text-muted-foreground",
}

/** 종가 대비 거리 (+2.2%) */
function distanceText(price: number, close: number): string {
  const rate = (price / close - 1) * 100
  return `${rate >= 0 ? "+" : ""}${rate.toFixed(1)}%`
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="flex flex-wrap items-center justify-end gap-x-2 text-right">{children}</span>
    </div>
  )
}

// 지지·저항 (차트·캔들 지침 2-4): S1·R1과 종가 대비 거리, 손절, 손익비, 오늘 돌파·이탈
function LevelRows({
  levels,
  close,
  currency,
  buySignal,
}: {
  levels: LevelView
  close: number
  currency: TickerView["currency"]
  buySignal: boolean
}) {
  const price = (value: number) => formatPrice(value, currency)
  const level = (value: number | null) =>
    value === null ? (
      <span className="text-muted-foreground">없음</span>
    ) : (
      <>
        <span className="tabular-nums">{price(value)}</span>
        <span className="text-xs tabular-nums text-muted-foreground">{distanceText(value, close)}</span>
      </>
    )

  return (
    <div className="flex flex-col gap-1.5 border-t border-border pt-3">
      <Row label="지지 S1">{level(levels.support1)}</Row>
      <Row label="저항 R1">{level(levels.resistance1)}</Row>
      {levels.stop !== null && (
        <Row label="손절 기준">
          <span className="tabular-nums">{price(levels.stop)}</span>
        </Row>
      )}
      {levels.rewardRisk !== null && (
        <Row label="손익비">
          <span className="tabular-nums">{levels.rewardRisk.toFixed(1)}</span>
          {buySignal && levels.rewardRisk < 1 && <Badge variant="destructive">주의</Badge>}
        </Row>
      )}
      {levels.breakouts.length > 0 && (
        <Row label="저항 돌파">
          <span className="tabular-nums text-profit-positive">{levels.breakouts.map(price).join(", ")}</span>
        </Row>
      )}
      {levels.breakdowns.length > 0 && (
        <Row label="지지 이탈">
          <span className="tabular-nums text-profit-negative">{levels.breakdowns.map(price).join(", ")}</span>
        </Row>
      )}
    </div>
  )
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
export function TrendSummaryCard({ ticker, rule }: TrendSummaryCardProps) {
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
              <Row label="캔들">
                <CandleLabel candle={summary.candle} />
              </Row>
              <Row label="이평 배열">
                <span className={ARRANGEMENT_CLASS[summary.arrangement]}>{ARRANGEMENT_LABELS[summary.arrangement]}</span>
              </Row>
              <Row label="거래량">
                {summary.volumeRatio === null ? (
                  <span className="text-muted-foreground">계산 불가</span>
                ) : (
                  <span className="tabular-nums">
                    {summary.volumeRatio.toFixed(1)}배
                    <span className="ml-1 text-xs text-muted-foreground">(20일 평균 대비)</span>
                  </span>
                )}
              </Row>
              <MaRow label="MA5" value={summary.ma5} close={summary.close} currency={ticker.currency} />
              <MaRow label="MA20" value={summary.ma20} close={summary.close} currency={ticker.currency} />
              <MaRow label="MA60" value={summary.ma60} close={summary.close} currency={ticker.currency} />
            </div>

            <LevelRows
              levels={summary.levels}
              close={summary.close}
              currency={ticker.currency}
              buySignal={summary.trendState.kind === "pendingBuy"}
            />

            <div className="flex flex-col gap-1 border-t border-border pt-3">
              <span className="text-muted-foreground">최근 패턴 (10거래일)</span>
              {summary.recentPatterns.length === 0 ? (
                <span className="text-muted-foreground">특이 패턴 없음</span>
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {summary.recentPatterns.slice(0, 3).map((pattern) => (
                    <li key={pattern.date}>
                      <PatternLabel pattern={pattern} showDate />
                    </li>
                  ))}
                </ul>
              )}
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
                <span className="shrink-0 text-muted-foreground">{RULE_LABELS[rule]}</span>
                <Badge
                  variant={summary.trendState.kind === "watching" ? "secondary" : "default"}
                  className="whitespace-normal text-right"
                >
                  {trendStateText(summary.trendState)}
                </Badge>
              </div>
              {summary.buyBlocked && (
                <p className="text-right text-xs text-profit-negative">캔들 매도 확인 후 매수 보류 중</p>
              )}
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
