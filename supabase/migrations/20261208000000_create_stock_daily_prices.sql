-- Task 012: "매수/매도 분석" 메뉴. 종목별 확정 일별 종가 캐시.
-- Yahoo Finance chart API에서 매일 cron(평일 16:00 KST)으로 마지막 저장일 이후만 증분 수집한다.
-- 장중 잠정 가격은 저장하지 않는다(시장 마감 이후 확정 종가만).

create table public.stock_daily_prices (
  id uuid primary key default gen_random_uuid(),
  -- 종목코드 (국내 6자리 '005930', 미국 심볼 'QLD'). 두 체계는 겹치지 않는다
  ticker text not null,
  market text not null check (market in ('KR', 'US')),
  -- 거래소 현지 기준 거래일 (KR: Asia/Seoul, US: America/New_York)
  trade_date date not null,
  -- 수정 종가(분할 반영). KR은 원 단위 정수, US는 달러 소수 4자리
  close numeric not null check (close > 0),
  source text not null default 'yahoo',
  collected_at timestamptz not null,
  -- upsert 기준. 이 유니크 인덱스가 (ticker, 기간) 조회도 커버한다
  unique (ticker, trade_date)
);

-- 기존 테이블과 동일하게 anon/authenticated 접근을 차단하고
-- 서버는 service_role 키로 우회 접근한다(20260805000000_enable_rls_public_tables.sql 패턴).
alter table public.stock_daily_prices enable row level security;
