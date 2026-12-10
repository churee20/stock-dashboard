// Supabase accounts/account_snapshots 테이블의 Row 타입입니다(snake_case, DB 컬럼명 그대로).
// 애플리케이션 레이어(camelCase)는 src/lib/types/account.ts를 사용하고,
// Row → 애플리케이션 타입 변환은 src/lib/types/mappers.ts를 참고하세요.

export interface AccountRow {
  id: string
  account_name: string
  account_no_masked: string
  account_type: string
  created_at: string
}

export interface AccountSnapshotRow {
  id: string
  account_id: string
  snapshot_date: string
  principal_amount: number
  current_amount: number
  profit_amount: number
  profit_rate: number
  collected_at: string
}

export interface AssetClassSnapshotRow {
  id: string
  asset_class: string
  snapshot_date: string
  current_amount: number
  collected_at: string
}

export interface DividendSnapshotRow {
  id: string
  account_id: string
  payment_date: string
  stock_code: string
  stock_name: string
  dividend_shares: number
  dividend_per_share: number
  dividend_rate: number
  dividend_amount: number
  collected_at: string
}

export interface StockHoldingSnapshotRow {
  id: string
  snapshot_date: string
  country: string
  stock_code: string
  stock_name: string
  quantity: number
  avg_price_krw: number | null
  avg_price_usd: number | null
  current_price_krw: number | null
  current_price_usd: number | null
  valuation_amount: number
  weight_rate: number
  cumulative_dividend: number
  cumulative_profit: number
  total_return_rate: number
  collected_at: string
}

// Task 012: 종목별 확정 일별 종가 캐시
export interface StockDailyPriceRow {
  id: string
  ticker: string
  market: "KR" | "US"
  trade_date: string
  close: number
  open: number | null
  high: number | null
  low: number | null
  volume: number | null
  source: string
  collected_at: string
}
