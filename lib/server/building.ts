import { callAll, num, type Row } from "./datagokr";

/** 국토교통부_건축HUB_건축물대장정보 */
const HUB = "https://apis.data.go.kr/1613000/BldRgstHubService";

/** PNU(19자리) → 건축물대장 조회 파라미터 */
export function pnuParams(pnu: string) {
  if (!/^\d{19}$/.test(pnu)) throw new Error("필지고유번호(PNU) 형식이 올바르지 않습니다.");
  return {
    sigunguCd: pnu.slice(0, 5),
    bjdongCd: pnu.slice(5, 10),
    platGbCd: pnu[10] === "2" ? "1" : "0",
    bun: pnu.slice(11, 15),
    ji: pnu.slice(15, 19),
    _type: "json",
  };
}

async function hub(op: string, pnu: string, extra: Record<string, string> = {}, maxPages = 30) {
  return (await callAll(`${HUB}/${op}`, { ...pnuParams(pnu), ...extra }, "건축물대장", 100, maxPages)).items;
}

const clean = (s: unknown) => String(s ?? "").trim();
const sortKo = (a: string, b: string) => a.localeCompare(b, "ko", { numeric: true });

/** 동 목록 (표제부). 동 구분이 없으면 "-" */
export async function dongList(pnu: string) {
  const titles = await hub("getBrTitleInfo", pnu);
  const dongs = new Set<string>();
  for (const t of titles) {
    if (clean(t.mainAtchGbCdNm) === "부속건축물") continue;
    dongs.add(clean(t.dongNm) || "-");
  }
  return [...dongs].sort((a, b) => (a === "-" ? 1 : b === "-" ? -1 : sortKo(a, b)));
}

/** 선택한 동의 호 목록 (전유부) */
export async function hoList(pnu: string, dong: string) {
  const d = dong === "-" ? "" : dong;
  const rows = await hub("getBrExposInfo", pnu, d ? { dongNm: d } : {}, 60);
  const hos = new Set<string>();
  for (const r of rows) {
    if (d && clean(r.dongNm) !== d) continue;
    const ho = clean(r.hoNm);
    if (ho) hos.add(ho);
  }
  return [...hos].sort(sortKo);
}

/** 지역지구구역 → 용도지역 */
export async function zoningFromRegister(pnu: string) {
  const rows = await hub("getBrJijiguInfo", pnu, {}, 3);
  const zones = rows.filter((r) => /(주거|상업|공업|녹지|관리|농림|자연환경보전)지역$/.test(clean(r.jijiguCdNm)));
  const pick = zones.find((r) => clean(r.reprYn) === "1") || zones[0];
  return pick ? clean(pick.jijiguCdNm) : "";
}

/** 선택한 호의 용도지역·용도·전유면적·층·사용승인일 */
export async function unitDetail(pnu: string, dong: string, ho: string) {
  const d = dong === "-" ? "" : dong;
  const [areas, titles, zoning] = await Promise.all([
    hub("getBrExposPubuseAreaInfo", pnu, { ...(d ? { dongNm: d } : {}), hoNm: ho }, 3),
    hub("getBrTitleInfo", pnu),
    zoningFromRegister(pnu).catch(() => ""),
  ]);
  const mine = areas.filter((a) => clean(a.hoNm) === ho && (!d || clean(a.dongNm) === d));
  const excl = mine.filter((a) => clean(a.exposPubuseGbCdNm).includes("전유"));
  const area = excl.reduce((s, a) => s + (num(a.area) || 0), 0);
  const row: Row | undefined = excl[0] || mine[0];

  const title =
    titles.find((t) => clean(t.dongNm) === d) ||
    titles.find((t) => d && clean(t.dongNm).replace(/동$/, "") === d.replace(/동$/, "")) ||
    titles.find((t) => clean(t.mainAtchGbCdNm) === "주건축물") ||
    titles[0];

  let floor: number | "" = "";
  if (row) {
    const n = num(row.flrNo);
    const under = clean(row.flrGbCdNm).includes("지하");
    if (n !== null) floor = under ? -Math.abs(n) : n;
  }
  const apr = clean(title?.useAprDay);
  return {
    dong,
    ho,
    zoning,
    // 오피스텔은 주용도가 업무시설로 적혀 있어 기타용도에 오피스텔이 있으면 그것을 씀
    use: /오피스텔/.test(clean(row?.etcPurps)) ? "오피스텔" : clean(row?.mainPurpsCdNm) || clean(row?.etcPurps) || clean(title?.mainPurpsCdNm),
    area: area ? Math.round(area * 100) / 100 : "",
    floor,
    approval: apr.length === 8 ? `${apr.slice(0, 4)}.${apr.slice(4, 6)}.${apr.slice(6, 8)}` : apr,
  };
}
