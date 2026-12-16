import { NextResponse } from "next/server";
import { zoningFromRegister } from "@/lib/server/building";

export const dynamic = "force-dynamic";

/** 브이월드 토지특성의 용도지역 (VWORLD_KEY 가 있을 때만) */
async function vworldZoning(pnu: string) {
  const key = process.env.VWORLD_KEY;
  if (!key) return "";
  const q = new URLSearchParams({ key, domain: process.env.VWORLD_DOMAIN || "", pnu, format: "json", numOfRows: "10", pageNo: "1" });
  const res = await fetch(`https://api.vworld.kr/ned/data/getLandCharacteristics?${q}`, { next: { revalidate: 86400 } });
  if (!res.ok) return "";
  const json = await res.json();
  const f = json?.landCharacteristicss?.field;
  const rows: { stdrYear?: string; prposArea1Nm?: string }[] = !f ? [] : Array.isArray(f) ? f : [f];
  const latest = rows.sort((a, b) => Number(b.stdrYear || 0) - Number(a.stdrYear || 0))[0];
  return latest?.prposArea1Nm || "";
}

/** 거래 사례 필지의 용도지역: 건축물대장 지역지구 → 없으면 브이월드 */
export async function GET(req: Request) {
  const pnu = new URL(req.url).searchParams.get("pnu")?.trim() || "";
  try {
    const zoning = (await zoningFromRegister(pnu).catch(() => "")) || (await vworldZoning(pnu).catch(() => ""));
    return NextResponse.json({ zoning });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
