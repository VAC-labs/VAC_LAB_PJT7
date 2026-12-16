import { NextResponse } from "next/server";
import { dataKey } from "@/lib/server/datagokr";

export const dynamic = "force-dynamic";

/** 브라우저에 필요한 설정: 카카오 지도 JavaScript 키, 실거래가 조회 가능 여부 */
export function GET() {
  return NextResponse.json({
    kakaoJsKey: process.env.KAKAO_JS_KEY || process.env.NEXT_PUBLIC_KAKAO_JS_KEY || "",
    tradeReady: !!dataKey(),
  });
}
