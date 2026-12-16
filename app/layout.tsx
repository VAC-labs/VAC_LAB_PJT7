import type { Metadata } from "next";
import "./vaas.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "부동산 실거래가 분석 | 밸류맵감정평가법인",
  description: "주소와 공간·시간 범위로 실거래 사례를 조회하고 지도·목록·산포도로 비교",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
