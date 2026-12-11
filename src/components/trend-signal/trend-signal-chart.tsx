"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  Scatter,
  XAxis,
  YAxis,
} from "recharts"

import {
  ChartTooltip,
  DashboardChartContainer,
  type ChartConfig,
} from "@/components/charts/chart-container"
import { CandleLabel } from "@/components/trend-signal/candle-label"
import { PatternLabel } from "@/components/trend-signal/pattern-label"
import { SignalLabelList } from "@/components/trend-signal/signal-label-list"
import { formatPrice } from "@/lib/format/round"
import { indexToPlotX, mergeTrueRanges, monthStartIndices } from "@/lib/trend-signal/chart-utils"
import { layoutSignalLabels } from "@/lib/trend-signal/label-layout"
import { ARRANGEMENT_LABELS } from "@/lib/trend-signal/labels"
import type { StrategyRuleKind, TickerView, TrendChartPoint } from "@/lib/types/trend-signal"

// 선 색: 매수/매도(빨강/파랑)와 겹치지 않는 색을 쓴다
const COLORS = {
  close: "var(--foreground)",
  ma5: "var(--chart-4)",
  ma20: "var(--chart-2)",
  ma60: "var(--chart-5)",
  buy: "var(--signal-buy)",
  sell: "var(--signal-sell)",
  trendArea: "var(--trend-up-area)",
} as const

const chartConfig: ChartConfig = {
  close: { label: "종가", color: COLORS.close },
  ma5: { label: "MA5", color: COLORS.ma5 },
  ma20: { label: "MA20", color: COLORS.ma20 },
  ma60: { label: "MA60", color: COLORS.ma60 },
}

// 플롯 영역 계산에 쓰는 고정 여백 (라벨 배치 픽셀 계산과 반드시 같아야 함)
const MARGIN = { top: 40, right: 12, bottom: 0, left: 4 } as const
const Y_AXIS_WIDTH = 72
/** 추세 라벨 한 줄 높이와 라벨 폭(여백 포함) */
const LABEL_ROW_HEIGHT = 14
const LABEL_WIDTH = 30
/** 마커를 종가에서 띄우는 픽셀 */
const MARKER_GAP = 11

/**
 * 차트 한 행. 마커 값(종가 또는 null)도 같은 행에 둔다.
 * Scatter마다 별도 data를 주면 툴팁이 엉뚱한 행을 가리키므로 모든 시리즈가 한 data를 공유한다.
 */
interface ChartDatum extends TrendChartPoint {
  idx: number
  markerUp20: number | null
  markerBreak20: number | null
  markerBuy5: number | null
  /** 캔들 패턴 마커 (무효 패턴은 표시하지 않음) */
  markerPattern: number | null
}

interface TrendSignalChartProps {
  ticker: TickerView
  rule: StrategyRuleKind
}

// 컨테이너 실제 폭 측정 (라벨 겹침 판단용)
function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      setWidth(entries[0]?.contentRect.width ?? 0)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return { ref, width }
}

function axisPrice(value: number, currency: TickerView["currency"]): string {
  if (currency === "KRW") return Math.round(value).toLocaleString("ko-KR")
  return `$${value.toLocaleString("en-US", { maximumFractionDigits: value >= 100 ? 0 : 2 })}`
}

// --- 마커 모양 (cx, cy는 종가 위치) -------------------------------------------

function TriangleUp({ cx, cy, color }: { cx: number; cy: number; color: string }) {
  const top = cy + MARKER_GAP - 4
  return <path d={`M${cx},${top} L${cx - 5},${top + 8} L${cx + 5},${top + 8} Z`} fill={color} />
}

function TriangleDown({ cx, cy, color }: { cx: number; cy: number; color: string }) {
  const bottom = cy - MARKER_GAP + 4
  return <path d={`M${cx},${bottom} L${cx - 5},${bottom - 8} L${cx + 5},${bottom - 8} Z`} fill={color} />
}

// 캔들 패턴 마커: 매수 = 빨강, 매도 = 파랑. 확인은 채우고, 미확인·확인 대기는 테두리만
function PatternDiamond({ cx, cy, datum }: { cx: number; cy: number; datum: ChartDatum }) {
  const pattern = datum.pattern
  if (!pattern) return null
  const color = pattern.side === "buy" ? COLORS.buy : COLORS.sell
  const filled = pattern.status === "confirmed"
  const r = 5
  return (
    <path
      d={`M${cx},${cy - r} L${cx + r},${cy} L${cx},${cy + r} L${cx - r},${cy} Z`}
      fill={filled ? color : "var(--background)"}
      stroke={color}
      strokeWidth={1.5}
    />
  )
}

function ChartTooltipBody({
  datum,
  currency,
  rule,
}: {
  datum: ChartDatum
  currency: TickerView["currency"]
  rule: StrategyRuleKind
}) {
  const rows: Array<[string, string]> = [
    ["종가", formatPrice(datum.close, currency)],
    ["MA5", datum.ma5 === null ? "-" : formatPrice(datum.ma5, currency)],
    ["MA20", datum.ma20 === null ? "-" : formatPrice(datum.ma20, currency)],
    ["MA60", datum.ma60 === null ? "-" : formatPrice(datum.ma60, currency)],
    ["배열", ARRANGEMENT_LABELS[datum.arrangement]],
    ["거래량", datum.volumeRatio === null ? "-" : `${datum.volumeRatio.toFixed(1)}배`],
    ["추세", datum.trendUp ? "상승" : "상승 아님"],
    ["보유", datum.position === 1 ? "보유 중" : "관망"],
  ]
  return (
    <div className="grid min-w-40 gap-1 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium">
        {datum.date}
        {datum.provisional && <span className="ml-1 text-muted-foreground">(잠정)</span>}
      </div>
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <span className="text-muted-foreground">{label}</span>
          <span className="font-mono tabular-nums">{value}</span>
        </div>
      ))}
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">캔들</span>
        <CandleLabel candle={datum.candle} />
      </div>
      {datum.pattern && (
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">패턴</span>
          <PatternLabel pattern={datum.pattern} />
        </div>
      )}
      {datum.signals.length > 0 && (
        <div className="border-t border-border/50 pt-1">
          <SignalLabelList
            signals={datum.signals}
            rule={rule}
            reason={datum.reason}
            className="whitespace-normal"
          />
        </div>
      )}
    </div>
  )
}

function ChartLegend({ showLevels }: { showLevels: boolean }) {
  const item = "flex items-center gap-1"
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span className={item}>
        <span className="h-0.5 w-4" style={{ background: COLORS.close }} />종가
      </span>
      <span className={item}>
        <span className="w-4 border-t-2 border-dashed" style={{ borderColor: COLORS.ma5 }} />MA5
      </span>
      <span className={item}>
        <span className="h-0.5 w-4" style={{ background: COLORS.ma20 }} />MA20
      </span>
      <span className={item}>
        <span className="w-4 border-t-2 border-dotted" style={{ borderColor: COLORS.ma60 }} />MA60
      </span>
      <span className={item}>
        <span className="h-3 w-4 rounded-sm border border-border" style={{ background: COLORS.trendArea }} />
        상승 추세
      </span>
      <span className={item}>
        <span style={{ color: COLORS.buy }}>▲</span>20일선 돌파
      </span>
      <span className={item}>
        <span style={{ color: COLORS.sell }}>▼</span>20일선 이탈
      </span>
      <span className={item}>
        <span style={{ color: COLORS.ma5 }}>●</span>5일선 매수
      </span>
      <span className={item} title="채움 = 확인, 테두리 = 미확인·확인 대기">
        <span style={{ color: COLORS.buy }}>◆</span>
        <span style={{ color: COLORS.sell }}>◆</span>캔들 패턴
      </span>
      {showLevels && (
        <span className={item}>
          <span className="w-4 border-t border-dashed border-muted-foreground" />
          지지 S1·저항 R1
        </span>
      )}
    </div>
  )
}

// 종목별 차트 (요구사항 8-2)
export function TrendSignalChart({ ticker, rule }: TrendSignalChartProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>()
  const { currency, points } = ticker

  const chart = useMemo(() => {
    const data: ChartDatum[] = points.map((point, idx) => ({
      ...point,
      idx,
      markerUp20: point.signals.includes("up20") ? point.close : null,
      markerBreak20: point.signals.includes("break20") ? point.close : null,
      markerBuy5: point.signals.includes("buy5") ? point.close : null,
      markerPattern: point.pattern && point.pattern.status !== "invalid" ? point.close : null,
    }))
    const trendSignals = data
      .filter((d) => d.signals.includes("trendBuy") || d.signals.includes("trendSell"))
      .map((d) => ({ idx: d.idx, side: d.signals.includes("trendBuy") ? ("buy" as const) : ("sell" as const) }))

    return {
      data,
      trendSignals,
      trendRanges: mergeTrueRanges(data.map((d) => d.trendUp)),
      monthTicks: monthStartIndices(data.map((d) => d.date)),
    }
  }, [points])

  // 라벨 줄 배치: 실제 플롯 폭에서 x 픽셀 간격으로 판단 (2줄까지, 그래도 겹치면 점선만)
  const labelRows = useMemo(() => {
    const plotWidth = Math.max(width - MARGIN.left - MARGIN.right - Y_AXIS_WIDTH, 0)
    const xs = chart.trendSignals.map((s) => indexToPlotX(s.idx, chart.data.length, plotWidth))
    return layoutSignalLabels(xs, { labelWidth: LABEL_WIDTH, maxRows: 2 })
  }, [chart, width])

  if (chart.data.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">표시할 시세가 없습니다.</p>
  }

  const lastIndex = chart.data.length - 1
  // 지지·저항은 마지막 거래일 기준 값이라, 조회 범위가 마지막 거래일을 포함할 때만 가로선으로 그린다
  const levels =
    ticker.summary && chart.data[lastIndex]?.date === ticker.summary.date ? ticker.summary.levels : null
  // 두 선이 가까워도 라벨이 겹치지 않도록 R1은 선 위, S1은 선 아래에 쓴다
  // (recharts 가로선 라벨은 insideBottom* = 선 위, insideTop* = 선 아래)
  const levelLines = [
    ...(levels?.support1 != null
      ? [{ key: "S1", y: levels.support1, color: COLORS.buy, position: "insideTopLeft" as const }]
      : []),
    ...(levels?.resistance1 != null
      ? [{ key: "R1", y: levels.resistance1, color: COLORS.sell, position: "insideBottomLeft" as const }]
      : []),
  ]

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-medium">
          {ticker.name} <span className="text-xs font-normal text-muted-foreground">{ticker.code}</span>
        </h3>
        <ChartLegend showLevels={levelLines.length > 0} />
      </div>
      <div ref={ref} className="w-full">
        <DashboardChartContainer config={chartConfig} className="aspect-auto h-64 w-full md:h-80">
          <ComposedChart data={chart.data} margin={MARGIN}>
            <CartesianGrid vertical={false} />

            {chart.trendRanges.map((range) => (
              <ReferenceArea
                key={`area-${range.startIndex}`}
                x1={Math.max(range.startIndex - 0.5, 0)}
                x2={Math.min(range.endIndex + 0.5, lastIndex)}
                fill={COLORS.trendArea}
                fillOpacity={1}
                strokeOpacity={0}
                ifOverflow="visible"
              />
            ))}

            <XAxis
              dataKey="idx"
              type="number"
              domain={[0, lastIndex]}
              ticks={chart.monthTicks}
              tickFormatter={(idx: number) => {
                const date = chart.data[idx]?.date ?? ""
                return `${Number(date.slice(5, 7))}월`
              }}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
            />
            <YAxis
              domain={["auto", "auto"]}
              width={Y_AXIS_WIDTH}
              tickLine={false}
              axisLine={false}
              tickMargin={4}
              // 종가 아래 마커가 잘리지 않도록 아래쪽 여유
              padding={{ top: 12, bottom: 28 }}
              tickFormatter={(value: number) => axisPrice(value, currency)}
            />

            <ChartTooltip
              cursor={{ strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null
                const datum = chart.data[Number(payload[0]?.payload?.idx)]
                return datum ? <ChartTooltipBody datum={datum} currency={currency} rule={rule} /> : null
              }}
            />

            {chart.trendSignals.map((signal, index) => {
              const row = labelRows[index]
              const color = signal.side === "buy" ? COLORS.buy : COLORS.sell
              return (
                <ReferenceLine
                  key={`trend-${signal.idx}`}
                  x={signal.idx}
                  stroke={color}
                  strokeDasharray="3 3"
                  strokeOpacity={0.8}
                  ifOverflow="visible"
                  label={
                    row === null || row === undefined
                      ? undefined
                      : ({ viewBox }) => {
                          const box = viewBox as { x?: number; y?: number } | undefined
                          if (box?.x === undefined || box.y === undefined) return null
                          return (
                            <text
                              x={box.x}
                              y={box.y - 28 + row * LABEL_ROW_HEIGHT}
                              textAnchor="middle"
                              fontSize={11}
                              fontWeight={600}
                              fill={color}
                            >
                              {signal.side === "buy" ? "매수" : "매도"}
                            </text>
                          )
                        }
                  }
                />
              )
            })}

            {levelLines.map((line) => (
              <ReferenceLine
                key={line.key}
                y={line.y}
                stroke={line.color}
                strokeDasharray="6 4"
                strokeOpacity={0.6}
                label={{
                  value: `${line.key} ${axisPrice(line.y, currency)}`,
                  position: line.position,
                  fontSize: 10,
                  fill: line.color,
                }}
              />
            ))}

            <Line dataKey="close" stroke={COLORS.close} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            <Line
              dataKey="ma5"
              stroke={COLORS.ma5}
              strokeWidth={1.25}
              strokeDasharray="4 3"
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="ma20"
              stroke={COLORS.ma20}
              strokeWidth={1.5}
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />

            <Line
              dataKey="ma60"
              stroke={COLORS.ma60}
              strokeWidth={1.25}
              strokeDasharray="2 3"
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />

            <Scatter
              dataKey="markerPattern"
              isAnimationActive={false}
              tooltipType="none"
              shape={({ cx, cy, payload }) =>
                cx === undefined || cy === undefined || payload?.markerPattern == null ? null : (
                  <PatternDiamond cx={cx} cy={cy} datum={payload as ChartDatum} />
                )
              }
            />
            <Scatter
              dataKey="markerUp20"
              isAnimationActive={false}
              tooltipType="none"
              shape={({ cx, cy, payload }) =>
                cx === undefined || cy === undefined || payload?.markerUp20 == null ? null : <TriangleUp cx={cx} cy={cy} color={COLORS.buy} />
              }
            />
            <Scatter
              dataKey="markerBreak20"
              isAnimationActive={false}
              tooltipType="none"
              shape={({ cx, cy, payload }) =>
                cx === undefined || cy === undefined || payload?.markerBreak20 == null ? null : <TriangleDown cx={cx} cy={cy} color={COLORS.sell} />
              }
            />
            <Scatter
              dataKey="markerBuy5"
              isAnimationActive={false}
              tooltipType="none"
              shape={({ cx, cy, payload }) => {
                if (cx === undefined || cy === undefined || payload?.markerBuy5 == null) return null
                // 같은 날 20일선 돌파(▲)가 있으면 ●를 한 칸 더 아래로
                const stacked = payload.markerUp20 != null
                const offset = MARKER_GAP + (stacked ? 12 : 0)
                return <circle cx={cx} cy={cy + offset} r={3.5} fill={COLORS.ma5} />
              }}
            />
          </ComposedChart>
        </DashboardChartContainer>
      </div>
    </div>
  )
}
