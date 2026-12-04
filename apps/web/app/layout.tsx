import type { Metadata, Viewport } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import MobileTabBar from "@/components/MobileTabBar";
import { getStatus } from "@/lib/data";
import { fmtDate } from "@/lib/format";
import { headers } from "next/headers";
import { ROLE_HEADER, SUB_HEADER } from "@/lib/auth";

export const metadata: Metadata = {
  title: { default: "병해충 발생 예측", template: "%s · 병해충 발생 예측" },
  description: "농업기상 관측과 예보를 바탕으로 작물별 병해충 발생 위험도를 매일 예측해 공개하는 서비스",
  // 링크 미리보기(카카오톡 등) 그림 주소를 절대 경로로 만든다. 그림은 app/opengraph-image.tsx
  metadataBase: new URL(process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")),
  openGraph: { type: "website", locale: "ko_KR", siteName: "병해충 발생 예측", title: "병해충 발생 예측", description: "오늘 우리 지역 병해충 위험도와 7일 전망" },
  // 홈 화면에 추가(iOS·Android) — 내 농장 알림(Web Push)은 iOS 에서 홈 화면에 추가한 뒤에만 받을 수 있다. 매니페스트·아이콘은 app/manifest.ts, app/icon.tsx
  appleWebApp: { capable: true, title: "병해충 예측", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#0b3b36" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const status = await getStatus();
  // 미들웨어가 확인한 역할: admin | user | guest(로그인 꺼짐) | ""(로그인 전)
  const h = await headers();
  const role = h.get(ROLE_HEADER) ?? "";
  const sub = h.get(SUB_HEADER) ?? "";
  return (
    <html lang="ko">
      {/* 휴대폰 폭에서는 하단 바로가기(MobileTabBar, 높이 3.5rem)가 내용을 가리지 않게 아래를 비운다 */}
      <body className={`flex min-h-screen flex-col ${role ? "pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0" : ""}`}>
        <Header demo={status?.mode === "demo"} role={role} kakaoNo={sub.startsWith("k") ? sub.slice(1) : ""} />
        {status && !status.ok && (
          <div role="status" className="border-b border-red-100 bg-red-50 px-4 py-2 text-center text-sm text-red-700">
            최근 배치가 실패해 이전 결과를 표시하고 있습니다. (기준일 {fmtDate(status.issued_date)})
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
          {children}
        </main>
        <Footer generatedAt={status?.generated_at} issuedDate={status?.issued_date} isAdmin={role === "admin"} />
        {role && <MobileTabBar />}
      </body>
    </html>
  );
}
