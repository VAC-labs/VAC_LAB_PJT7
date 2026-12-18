import { NextResponse } from "next/server";
import { monthTrades } from "@/lib/server/trades";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** ?type=unit|land&lawd=시군구코드5자리&ym=YYYYMM&region=시도 시군구&dong=읍면동(선택) */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const type = sp.get("type") === "land" ? "land" : "unit";
  const lawd = sp.get("lawd") || "";
  const ym = sp.get("ym") || "";
  if (!/^\d{5}$/.test(lawd) || !/^\d{6}$/.test(ym)) return NextResponse.json({ error: "시군구코드 또는 계약년월이 올바르지 않습니다." }, { status: 400 });
  try {
    return NextResponse.json(await monthTrades(type, lawd, ym, sp.get("region") || "", sp.get("dong")?.trim() || "", sp.get("rawKeys") === "1"));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
