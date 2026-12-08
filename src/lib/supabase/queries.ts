import { createSupabaseServerClient } from "@/lib/supabase/client"
import type {
  AccountRow,
  AccountSnapshotRow,
  AssetClassSnapshotRow,
  DividendSnapshotRow,
  StockDailyPriceRow,
  StockHoldingSnapshotRow,
} from "@/lib/types/database"
import type { Account, AccountSnapshot } from "@/lib/types/account"
import type { AssetClassSnapshot } from "@/lib/types/dashboard"
import type { DividendSnapshot } from "@/lib/types/dividend"
import type { StockHoldingSnapshot } from "@/lib/types/stock-holding"
import type { DailyPrice } from "@/lib/types/trend-signal"
import {
  mapAccountRowToAccount,
  mapAssetClassSnapshotRowToItem,
  mapDividendSnapshotRowToItem,
  mapSnapshotRowToSnapshot,
  mapStockDailyPriceRowToDailyPrice,
  mapStockHoldingRowToItem,
} from "@/lib/types/mappers"

// Supabase(PostgREST)는 한 번의 select에 최대 1000행만 반환한다(max-rows 기본값).
// 스냅샷 테이블은 매일 누적되어 1000행을 넘으므로, range로 페이지를 나눠 전체 행을 모두 가져온다.
// 페이지 경계에서 행이 누락/중복되지 않도록 정렬 컬럼 + id(고유값) 순으로 정렬을 고정한다.
const PAGE_SIZE = 1000

// selectAllRows의 선택 필터. 기존 호출부는 넘기지 않으므로 동작이 그대로다.
interface SelectAllRowsFilters {
  /** column IN (values) */
  in?: { column: string; values: readonly string[] }
  /** column >= value */
  gte?: { column: string; value: string }
}

async function selectAllRows<T>(
  table: string,
  orderColumns: string[] = [],
  filters: SelectAllRowsFilters = {}
): Promise<T[]> {
  const supabase = createSupabaseServerClient()
  const rows: T[] = []

  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabase.from(table).select("*")
    if (filters.in) query = query.in(filters.in.column, [...filters.in.values])
    if (filters.gte) query = query.gte(filters.gte.column, filters.gte.value)
    for (const column of [...orderColumns, "id"]) {
      query = query.order(column, { ascending: true })
    }
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1)
    if (error) throw error

    const page = (data ?? []) as T[]
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
  }

  return rows
}

export async function getAccounts(): Promise<Account[]> {
  const supabase = createSupabaseServerClient()
  const { data, error } = await supabase.from("accounts").select("*")
  if (error) throw error
  return (data as AccountRow[]).map(mapAccountRowToAccount)
}

export async function getAccountSnapshots(): Promise<AccountSnapshot[]> {
  const rows = await selectAllRows<AccountSnapshotRow>("account_snapshots", [
    "snapshot_date",
  ])
  return rows.map(mapSnapshotRowToSnapshot)
}

// 특정 날짜(snapshot_date)의 계좌 스냅샷 전체를 조회한다. 알림용 전일 대비 계산에 사용.
export async function getSnapshotsByDate(
  date: string
): Promise<AccountSnapshot[]> {
  const supabase = createSupabaseServerClient()
  const { data, error } = await supabase
    .from("account_snapshots")
    .select("*")
    .eq("snapshot_date", date)
  if (error) throw error
  return (data as AccountSnapshotRow[]).map(mapSnapshotRowToSnapshot)
}

// 기준일(date) 이전 스냅샷 중 가장 최근 snapshot_date의 계좌 스냅샷 전체를 조회한다.
// 주말/공휴일 등 휴장으로 전날 스냅샷이 없을 때, 알림의 전일 대비 계산이 직전 영업일과 비교하도록 한다.
export async function getLatestSnapshotsBefore(
  date: string
): Promise<AccountSnapshot[]> {
  const supabase = createSupabaseServerClient()
  const { data: latestDateRow, error: latestDateError } = await supabase
    .from("account_snapshots")
    .select("snapshot_date")
    .lt("snapshot_date", date)
    .order("snapshot_date", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (latestDateError) throw latestDateError
  if (!latestDateRow) return []

  return getSnapshotsByDate(
    (latestDateRow as Pick<AccountSnapshotRow, "snapshot_date">).snapshot_date
  )
}

export async function getLatestCollectedAt(): Promise<string | undefined> {
  const supabase = createSupabaseServerClient()
  const { data, error } = await supabase
    .from("account_snapshots")
    .select("collected_at")
    .order("collected_at", { ascending: false })
    .limit(1)
  if (error) throw error
  return (data as Pick<AccountSnapshotRow, "collected_at">[])[0]?.collected_at
}

// 가장 최근 snapshot_date의 자산군별 비중 스냅샷 전체를 조회한다.
export async function getLatestAssetClassSnapshots(): Promise<
  AssetClassSnapshot[]
> {
  const supabase = createSupabaseServerClient()

  const { data: latestRows, error: latestError } = await supabase
    .from("asset_class_snapshots")
    .select("snapshot_date")
    .order("snapshot_date", { ascending: false })
    .limit(1)
  if (latestError) throw latestError

  const latestDate = (
    latestRows as Pick<AssetClassSnapshotRow, "snapshot_date">[]
  )[0]?.snapshot_date
  if (!latestDate) return []

  const { data, error } = await supabase
    .from("asset_class_snapshots")
    .select("*")
    .eq("snapshot_date", latestDate)
  if (error) throw error

  return (data as AssetClassSnapshotRow[]).map(mapAssetClassSnapshotRowToItem)
}

export async function getDividendSnapshots(): Promise<DividendSnapshot[]> {
  const rows = await selectAllRows<DividendSnapshotRow>("dividend_snapshots")
  return rows.map(mapDividendSnapshotRowToItem)
}

export async function getStockHoldingSnapshots(): Promise<
  StockHoldingSnapshot[]
> {
  const rows = await selectAllRows<StockHoldingSnapshotRow>(
    "stock_holding_snapshots",
    ["snapshot_date"]
  )
  return rows.map(mapStockHoldingRowToItem)
}

// 특정 날짜(snapshot_date)의 종목 스냅샷 전체를 조회한다.
export async function getStockHoldingSnapshotsByDate(
  date: string
): Promise<StockHoldingSnapshot[]> {
  const supabase = createSupabaseServerClient()
  const { data, error } = await supabase
    .from("stock_holding_snapshots")
    .select("*")
    .eq("snapshot_date", date)
  if (error) throw error
  return (data as StockHoldingSnapshotRow[]).map(mapStockHoldingRowToItem)
}

// 가장 최근 snapshot_date의 종목 스냅샷 전체를 조회한다.
export async function getLatestStockHoldingSnapshots(): Promise<
  StockHoldingSnapshot[]
> {
  const supabase = createSupabaseServerClient()

  const { data: latestRows, error: latestError } = await supabase
    .from("stock_holding_snapshots")
    .select("snapshot_date")
    .order("snapshot_date", { ascending: false })
    .limit(1)
  if (latestError) throw latestError

  const latestDate = (
    latestRows as Pick<StockHoldingSnapshotRow, "snapshot_date">[]
  )[0]?.snapshot_date
  if (!latestDate) return []

  return getStockHoldingSnapshotsByDate(latestDate)
}

// Task 012: 종목별 확정 종가를 fromDate 이후로 조회한다(날짜 오름차순).
// 9종목 × 1년이면 1000행을 넘으므로 selectAllRows 페이지네이션을 사용한다.
export async function getStockDailyPrices(
  tickers: readonly string[],
  fromDate: string
): Promise<Map<string, DailyPrice[]>> {
  const result = new Map<string, DailyPrice[]>(tickers.map((ticker) => [ticker, []]))
  if (tickers.length === 0) return result

  const rows = await selectAllRows<StockDailyPriceRow>(
    "stock_daily_prices",
    ["ticker", "trade_date"],
    {
      in: { column: "ticker", values: tickers },
      gte: { column: "trade_date", value: fromDate },
    }
  )
  for (const row of rows) {
    result.get(row.ticker)?.push(mapStockDailyPriceRowToDailyPrice(row))
  }
  return result
}

// Task 012: 종목별 마지막 저장 거래일(증분 수집 시작점). 저장 이력이 없는 종목은 결과에 없다.
export async function getLatestTradeDates(
  tickers: readonly string[]
): Promise<Map<string, string>> {
  const supabase = createSupabaseServerClient()
  const entries = await Promise.all(
    tickers.map(async (ticker) => {
      const { data, error } = await supabase
        .from("stock_daily_prices")
        .select("trade_date")
        .eq("ticker", ticker)
        .order("trade_date", { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw error
      const row = data as Pick<StockDailyPriceRow, "trade_date"> | null
      return row ? ([ticker, row.trade_date] as const) : null
    })
  )
  return new Map(entries.filter((entry) => entry !== null))
}
