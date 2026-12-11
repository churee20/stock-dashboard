import { CandleLabel } from "@/components/trend-signal/candle-label"
import { SignalLabelList } from "@/components/trend-signal/signal-label-list"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatPrice } from "@/lib/format/round"
import { SIGNAL_ACTION_LABELS, signalAction, type SignalAction } from "@/lib/trend-signal/filter"
import type { SignalEvent, StrategyRuleKind } from "@/lib/types/trend-signal"
import { cn } from "@/lib/utils"

interface SignalHistoryTableProps {
  /** 최신순으로 정렬된 신호 내역 */
  events: readonly SignalEvent[]
  rule: StrategyRuleKind
}

function PriceCell({ value, currency }: { value: number | null; currency: SignalEvent["currency"] }) {
  return (
    <TableCell className="text-right tabular-nums">
      {value === null ? "-" : formatPrice(value, currency)}
    </TableCell>
  )
}

// 같은 날 신호 묶음의 매매 판단 (추세 매수 → 매수, 추세 매도 → 매도, 그 외 → 관망)
function ActionCell({ signals }: { signals: SignalEvent["signals"] }) {
  const action = signalAction(signals)
  return (
    <TableCell className={cn("whitespace-nowrap", ACTION_CLASS[action])}>
      {SIGNAL_ACTION_LABELS[action]}
    </TableCell>
  )
}

// 앱 색 규칙(D2): 매수 = 빨강, 매도 = 파랑, 관망 = 보조색
const ACTION_CLASS: Record<SignalAction, string> = {
  buy: "font-semibold text-profit-positive",
  watch: "text-muted-foreground",
  sell: "font-semibold text-profit-negative",
}

// 신호 발생 내역 표 (요구사항 8-3). 모바일에서는 가로 스크롤, 행이 많으면 세로 스크롤
export function SignalHistoryTable({ events, rule }: SignalHistoryTableProps) {
  if (events.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">신호 발생 내역이 없습니다.</p>
  }

  return (
    <div className="max-h-[480px] w-full overflow-auto rounded-md border border-border">
      <Table>
        <TableHeader className="sticky top-0 bg-background">
          <TableRow>
            <TableHead>날짜</TableHead>
            <TableHead>종목</TableHead>
            <TableHead>신호</TableHead>
            <TableHead>판단</TableHead>
            <TableHead>캔들</TableHead>
            <TableHead className="text-right">종가</TableHead>
            <TableHead className="text-right">MA5</TableHead>
            <TableHead className="text-right">MA20</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((event) => (
            <TableRow key={`${event.date}-${event.ticker}`}>
              <TableCell className="tabular-nums whitespace-nowrap">
                {event.date}
                {event.provisional && (
                  <Badge variant="outline" className="ml-1">
                    잠정
                  </Badge>
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap">{event.tickerName}</TableCell>
              <TableCell>
                <SignalLabelList signals={event.signals} rule={rule} reason={event.reason} />
              </TableCell>
              <ActionCell signals={event.signals} />
              <TableCell>
                <CandleLabel candle={event.candle} />
              </TableCell>
              <PriceCell value={event.close} currency={event.currency} />
              <PriceCell value={event.ma5} currency={event.currency} />
              <PriceCell value={event.ma20} currency={event.currency} />
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
