import { CANDLE_LABELS } from "@/lib/trend-signal/labels"
import type { CandleType } from "@/lib/types/trend-signal"
import { cn } from "@/lib/utils"

// 앱 색 규칙(D2): 양봉 계열 = 빨강, 음봉 계열 = 파랑, 도지·판정제외 = 보조색. 장대는 굵게
const CANDLE_CLASS: Record<CandleType, string> = {
  longBull: "font-semibold text-profit-positive",
  bull: "text-profit-positive",
  longBear: "font-semibold text-profit-negative",
  bear: "text-profit-negative",
  doji: "text-muted-foreground",
  excluded: "text-muted-foreground",
}

interface CandleLabelProps {
  candle: CandleType
  className?: string
}

/** 캔들 유형 라벨 (차트·캔들 지침 2-1) */
export function CandleLabel({ candle, className }: CandleLabelProps) {
  return (
    <span
      className={cn("whitespace-nowrap", CANDLE_CLASS[candle], className)}
      title={candle === "excluded" ? "시가·고가·저가가 없거나 맞지 않아 판정하지 않음" : undefined}
    >
      {CANDLE_LABELS[candle]}
    </span>
  )
}
