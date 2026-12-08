import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Header } from "@/components/layout/header";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getLatestCollectedAt } from "@/lib/supabase/queries";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Investment Dashboard",
  description: "투자 실적 현황",
};

// Vercel Cron이 매일 새로 수집하는 Supabase 데이터를 항상 최신 상태로 반영해야 하므로
// 정적 프리렌더링을 금지하고 매 요청마다 서버에서 새로 조회한다.
export const dynamic = "force-dynamic";

// 다크모드: OS 설정(prefers-color-scheme)을 따라 <html>에 .dark를 붙인다 (Task 012 D4, 헤더 토글 없음).
// 첫 페인트 전에 실행돼야 깜빡임이 없으므로 <head> 인라인 스크립트로 두고, OS 설정이 바뀌면 즉시 반영한다.
const themeScript = `(() => {
  try {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", media.matches);
    apply();
    media.addEventListener("change", apply);
  } catch (error) {}
})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let latestCollectedAt: string | undefined
  try {
    latestCollectedAt = await getLatestCollectedAt()
  } catch {
    latestCollectedAt = undefined
  }

  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // 인라인 스크립트가 서버 렌더 이후 .dark를 추가하므로 <html> 속성 불일치 경고만 무시
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <TooltipProvider>
          <Header collectedAt={latestCollectedAt} />
          <main className="flex-1">{children}</main>
        </TooltipProvider>
      </body>
    </html>
  );
}
