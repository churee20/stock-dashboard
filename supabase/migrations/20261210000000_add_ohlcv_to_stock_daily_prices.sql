-- Task 012-12: 캔들 유형(차트·캔들 지침 2-1) 계산용 시가·고가·저가·거래량.
-- 기존 행은 재수집으로 채우며, Yahoo가 값을 주지 않는 날을 위해 nullable로 둔다.
alter table public.stock_daily_prices
  add column open numeric check (open > 0),
  add column high numeric check (high > 0),
  add column low numeric check (low > 0),
  add column volume bigint check (volume >= 0);
