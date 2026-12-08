import { Fragment } from "react"

import { SIGNAL_LABELS } from "@/lib/trend-signal/labels"
import type { SignalKind } from "@/lib/types/trend-signal"
import { cn } from "@/lib/utils"

// 앱 색 규칙(D2): 매수·돌파 계열 = 빨강, 매도·이탈 계열 = 파랑
const BUY_SIDE: readonly SignalKind[] = ["buy5", "up20", "trendBuy"]

interface SignalLabelListProps {
  signals: readonly SignalKind[]
  className?: string
}

// 같은 날 신호가 여러 개면 " · "로 이어 붙인다 (요구사항 8-3)
export function SignalLabelList({ signals, className }: SignalLabelListProps) {
  return (
    <span className={cn("whitespace-nowrap", className)}>
      {signals.map((kind, index) => (
        <Fragment key={kind}>
          {index > 0 && <span className="text-muted-foreground"> · </span>}
          <span
            className={cn(
              "font-medium",
              BUY_SIDE.includes(kind) ? "text-profit-positive" : "text-profit-negative"
            )}
          >
            {SIGNAL_LABELS[kind]}
          </span>
        </Fragment>
      ))}
    </span>
  )
}
