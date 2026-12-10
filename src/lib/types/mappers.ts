import type {
  AccountRow,
  AccountSnapshotRow,
  AssetClassSnapshotRow,
  DividendSnapshotRow,
  StockDailyPriceRow,
  StockHoldingSnapshotRow,
} from "@/lib/types/database"
import type { Account, AccountSnapshot, AccountType } from "@/lib/types/account"
import type { AssetClassSnapshot } from "@/lib/types/dashboard"
import type { DividendSnapshot } from "@/lib/types/dividend"
import type { StockHoldingSnapshot } from "@/lib/types/stock-holding"
import type { DailyPrice, MarketCode } from "@/lib/types/trend-signal"
import type {
  SheetAccountRow,
  SheetAssetClassRow,
  SheetDividendRow,
  SheetStockHoldingRow,
} from "@/lib/types/sheets"

export function mapAccountRowToAccount(row: AccountRow): Account {
  return {
    id: row.id,
    accountName: row.account_name,
    accountNoMasked: row.account_no_masked,
    accountType: row.account_type as AccountType,
    createdAt: row.created_at,
  }
}

export function mapSnapshotRowToSnapshot(
  row: AccountSnapshotRow
): AccountSnapshot {
  return {
    id: row.id,
    accountId: row.account_id,
    snapshotDate: row.snapshot_date,
    principalAmount: row.principal_amount,
    currentAmount: row.current_amount,
    profitAmount: row.profit_amount,
    profitRate: row.profit_rate,
    collectedAt: row.collected_at,
  }
}

export function mapSheetRowToAccountInsert(
  sheetRow: SheetAccountRow
): Omit<AccountRow, "id" | "created_at"> {
  return {
    account_name: sheetRow.accountName,
    account_no_masked: sheetRow.accountNoMasked,
    account_type: sheetRow.accountType,
  }
}

export function mapSheetRowToSnapshotInsert(
  sheetRow: SheetAccountRow,
  accountId: string,
  snapshotDate: string,
  collectedAt: string
): Omit<AccountSnapshotRow, "id"> {
  return {
    account_id: accountId,
    snapshot_date: snapshotDate,
    principal_amount: sheetRow.principalAmount,
    current_amount: sheetRow.currentAmount,
    profit_amount: sheetRow.profitAmount,
    profit_rate: sheetRow.profitRate,
    collected_at: collectedAt,
  }
}

export function mapAssetClassSnapshotRowToItem(
  row: AssetClassSnapshotRow
): AssetClassSnapshot {
  return {
    id: row.id,
    assetClass: row.asset_class,
    snapshotDate: row.snapshot_date,
    currentAmount: row.current_amount,
    collectedAt: row.collected_at,
  }
}

export function mapSheetRowToAssetClassSnapshotInsert(
  sheetRow: SheetAssetClassRow,
  snapshotDate: string,
  collectedAt: string
): Omit<AssetClassSnapshotRow, "id"> {
  return {
    asset_class: sheetRow.assetClass,
    snapshot_date: snapshotDate,
    current_amount: sheetRow.currentAmount,
    collected_at: collectedAt,
  }
}

export function mapDividendSnapshotRowToItem(
  row: DividendSnapshotRow
): DividendSnapshot {
  return {
    id: row.id,
    accountId: row.account_id,
    paymentDate: row.payment_date,
    stockCode: row.stock_code,
    stockName: row.stock_name,
    dividendShares: row.dividend_shares,
    dividendPerShare: row.dividend_per_share,
    dividendRate: row.dividend_rate,
    dividendAmount: row.dividend_amount,
    collectedAt: row.collected_at,
  }
}

export function mapSheetRowToDividendSnapshotInsert(
  sheetRow: SheetDividendRow,
  accountId: string,
  collectedAt: string
): Omit<DividendSnapshotRow, "id"> {
  return {
    account_id: accountId,
    payment_date: sheetRow.paymentDate,
    stock_code: sheetRow.stockCode,
    stock_name: sheetRow.stockName,
    dividend_shares: sheetRow.dividendShares,
    dividend_per_share: sheetRow.dividendPerShare,
    dividend_rate: sheetRow.dividendRate,
    dividend_amount: sheetRow.dividendAmount,
    collected_at: collectedAt,
  }
}

export function mapStockHoldingRowToItem(
  row: StockHoldingSnapshotRow
): StockHoldingSnapshot {
  return {
    id: row.id,
    snapshotDate: row.snapshot_date,
    country: row.country,
    stockCode: row.stock_code,
    stockName: row.stock_name,
    quantity: row.quantity,
    avgPriceKrw: row.avg_price_krw,
    avgPriceUsd: row.avg_price_usd,
    currentPriceKrw: row.current_price_krw,
    currentPriceUsd: row.current_price_usd,
    valuationAmount: row.valuation_amount,
    weightRate: row.weight_rate,
    cumulativeDividend: row.cumulative_dividend,
    cumulativeProfit: row.cumulative_profit,
    totalReturnRate: row.total_return_rate,
    collectedAt: row.collected_at,
  }
}

export function mapSheetRowToStockHoldingSnapshotInsert(
  sheetRow: SheetStockHoldingRow,
  snapshotDate: string,
  collectedAt: string
): Omit<StockHoldingSnapshotRow, "id"> {
  return {
    snapshot_date: snapshotDate,
    country: sheetRow.country,
    stock_code: sheetRow.stockCode,
    stock_name: sheetRow.stockName,
    quantity: sheetRow.quantity,
    avg_price_krw: sheetRow.avgPriceKrw,
    avg_price_usd: sheetRow.avgPriceUsd,
    current_price_krw: sheetRow.currentPriceKrw,
    current_price_usd: sheetRow.currentPriceUsd,
    valuation_amount: sheetRow.valuationAmount,
    weight_rate: sheetRow.weightRate,
    cumulative_dividend: sheetRow.cumulativeDividend,
    cumulative_profit: sheetRow.cumulativeProfit,
    total_return_rate: sheetRow.totalReturnRate,
    collected_at: collectedAt,
  }
}

// Task 012: stock_daily_prices Row → 계산용 DailyPrice
// numeric 컬럼은 드라이버 설정에 따라 문자열로 올 수 있어 Number()로 변환한다.
// numeric 컬럼은 문자열로 올 수 있고, OHLCV는 012-12 이전 행이면 null이다
function toNullableNumber(value: number | string | null | undefined): number | null {
  return value == null ? null : Number(value)
}

export function mapStockDailyPriceRowToDailyPrice(row: StockDailyPriceRow): DailyPrice {
  return {
    date: row.trade_date,
    close: Number(row.close),
    open: toNullableNumber(row.open),
    high: toNullableNumber(row.high),
    low: toNullableNumber(row.low),
    volume: toNullableNumber(row.volume),
  }
}

export function mapDailyPriceToStockDailyPriceInsert(
  price: DailyPrice,
  ticker: string,
  market: MarketCode,
  collectedAt: string
): Omit<StockDailyPriceRow, "id"> {
  return {
    ticker,
    market,
    trade_date: price.date,
    close: price.close,
    open: price.open ?? null,
    high: price.high ?? null,
    low: price.low ?? null,
    volume: price.volume ?? null,
    source: "yahoo",
    collected_at: collectedAt,
  }
}
