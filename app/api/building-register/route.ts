import { NextResponse } from "next/server";
import { dongList, hoList, unitDetail } from "@/lib/server/building";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * ?pnu=           → 동 목록
 * ?pnu=&dong=     → 그 동의 호 목록
 * ?pnu=&dong=&ho= → 그 호의 용도지역·용도·전유면적·층·사용승인일
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const pnu = sp.get("pnu")?.trim() || "";
  const dong = sp.get("dong")?.trim() || "";
  const ho = sp.get("ho")?.trim() || "";
  try {
    if (dong && ho) return NextResponse.json({ unit: await unitDetail(pnu, dong, ho), warnings: [] });
    if (dong) return NextResponse.json({ units: (await hoList(pnu, dong)).map((h) => ({ dong, ho: h })), warnings: [] });
    return NextResponse.json({ dongs: await dongList(pnu), warnings: [] });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
