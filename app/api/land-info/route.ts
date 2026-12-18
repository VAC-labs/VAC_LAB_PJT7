import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type Row = Record<string, string | undefined>;

/** 브이월드 토지특성(최신 연도) → 용도지역·도로접면·형상·공시지가 */
export async function GET(req: Request) {
  const pnu = new URL(req.url).searchParams.get("pnu")?.trim() || "";
  if (!/^\d{19}$/.test(pnu)) return NextResponse.json({ error: "필지고유번호(PNU)가 올바르지 않습니다." }, { status: 400 });
  const key = (process.env.VWORLD_KEY || "").replace(/["'\s]/g, "");
  if (!key) return NextResponse.json({ error: "브이월드 인증키(VWORLD_KEY)가 등록되지 않아 토지 기본정보를 불러오지 못했습니다. 직접 입력할 수 있습니다." }, { status: 503 });
  try {
    const q = new URLSearchParams({ key, domain: (process.env.VWORLD_DOMAIN || "").trim().replace(/^https?:\/\//, "").replace(/\/.*$/, ""), pnu, format: "json", numOfRows: "100", pageNo: "1" });
    const res = await fetch(`https://api.vworld.kr/ned/data/getLandCharacteristics?${q}`, { next: { revalidate: 86400 } });
    if (!res.ok) throw new Error(`브이월드 토지특성 조회 실패 (${res.status})`);
    const json = await res.json();
    const f = json?.landCharacteristicss?.field;
    const rows: Row[] = !f ? [] : Array.isArray(f) ? f : [f];
    if (!rows.length) {
      const err = json?.landCharacteristicss?.resultMsg || json?.response?.error?.text;
      return NextResponse.json({ land: null, warnings: [err ? `토지특성: ${err}` : "이 필지의 토지특성 자료가 없습니다. 직접 입력할 수 있습니다."] });
    }
    const r = [...rows].sort((a, b) => Number(b.stdrYear || 0) - Number(a.stdrYear || 0))[0];
    return NextResponse.json({
      land: {
        zoning: r.prposArea1Nm || "",
        road: r.roadSideCodeNm || "",
        shape: r.tpgrphFrmCodeNm || "",
        officialPrice: r.pblntfPclnd ? Number(r.pblntfPclnd) : "",
        use: r.ladUseSittnNm || "",
        area: r.lndpclAr ? Number(r.lndpclAr) : "",
        year: r.stdrYear || "",
      },
      warnings: [],
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
