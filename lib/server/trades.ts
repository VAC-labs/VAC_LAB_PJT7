import { callAll, num, type Row } from "./datagokr";

/** 국토교통부 실거래가 공개자료 (공공데이터포털) */
const BASE = "https://apis.data.go.kr/1613000";

/** only: 상업업무용 자료 중 집합건물만(집합 유형) / 일반건물만(토건 유형) */
type Source = { key: string; label: string; path: string; only?: "집합" | "일반" };

export const SOURCES: Record<"unit" | "land", Source[]> = {
  unit: [
    { key: "apt", label: "아파트 매매", path: "RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade" },
    { key: "rh", label: "연립다세대 매매", path: "RTMSDataSvcRHTrade/getRTMSDataSvcRHTrade" },
    { key: "offi", label: "오피스텔 매매", path: "RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade" },
    { key: "nrg", label: "상업업무용 매매", path: "RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade", only: "집합" },
  ],
  land: [
    { key: "land", label: "토지 매매", path: "RTMSDataSvcLandTrade/getRTMSDataSvcLandTrade" },
    { key: "sh", label: "단독·다가구 매매", path: "RTMSDataSvcSHTrade/getRTMSDataSvcSHTrade" },
    { key: "nrg", label: "상업업무용 매매", path: "RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade", only: "일반" },
  ],
};

const s = (r: Row, ...keys: string[]) => {
  for (const k of keys) if (r[k] !== undefined && String(r[k]).trim() !== "") return String(r[k]).trim();
  return "";
};
const pad = (v: string) => v.padStart(2, "0");

export interface Trade {
  id: string;
  date: string;
  address: string;
  jibun: string;
  dong: string;
  region: string;
  preciseAddress: boolean;
  kind: string;
  name: string;
  use: string;
  zoning: string;
  area: number | null;
  landArea: number | null;
  buildingArea: number | null;
  floor: number | null;
  approval: string;
  amount: number | null;
  share: boolean;
  source: string;
}

function toTrade(src: Source, r: Row, region: string, index: number): Trade | null {
  // 해제된 거래 제외
  if (s(r, "cdealType", "해제여부") === "O") return null;
  // 상업업무용: 집합건물(구분상가·지식산업센터 등)은 집합 유형에서, 일반건물은 토건 유형에서
  if (src.only) {
    const collective = /집합/.test(s(r, "buildingType", "유형"));
    if ((src.only === "집합") !== collective) return null;
  }
  const year = s(r, "dealYear", "년"), month = s(r, "dealMonth", "월"), day = s(r, "dealDay", "일");
  if (!year || !month || !day) return null;
  const umd = s(r, "umdNm", "법정동").replace(/\s+/g, " ");
  const jibun = s(r, "jibun", "지번");
  const precise = !!jibun && !jibun.includes("*") && /\d/.test(jibun);
  const date = `${year}-${pad(month)}-${pad(day)}`;
  const base = {
    date,
    address: [region, umd, jibun].filter(Boolean).join(" "),
    jibun,
    dong: umd,
    region,
    preciseAddress: precise,
    amount: num(s(r, "dealAmount", "거래금액")),
    approval: s(r, "buildYear", "건축년도"),
    floor: num(s(r, "floor", "층")),
    share: /지분/.test(s(r, "shareDealingType", "구분")),
    source: src.label,
  };
  let detail: Omit<Trade, keyof typeof base | "id">;
  switch (src.key) {
    case "apt":
      detail = { kind: "아파트", name: s(r, "aptNm", "아파트"), use: "아파트", zoning: "", area: num(s(r, "excluUseAr", "전용면적")), landArea: null, buildingArea: null };
      break;
    case "rh": {
      const t = s(r, "houseType", "주택유형");
      detail = { kind: "연립·다세대", name: s(r, "mhouseNm", "연립다세대"), use: t || "연립다세대", zoning: "", area: num(s(r, "excluUseAr", "전용면적")), landArea: num(s(r, "landAr", "대지권면적")), buildingArea: null };
      break;
    }
    case "offi":
      detail = { kind: "오피스텔", name: s(r, "offiNm", "단지"), use: "오피스텔", zoning: "", area: num(s(r, "excluUseAr", "전용면적")), landArea: null, buildingArea: null };
      break;
    case "land":
      detail = { kind: "토지", name: "", use: s(r, "jimok", "지목"), zoning: s(r, "landUse", "용도지역"), area: null, landArea: num(s(r, "dealArea", "거래면적")), buildingArea: null };
      break;
    case "sh":
      detail = { kind: "토지·건물", name: "", use: s(r, "houseType", "주택유형") || "단독다가구", zoning: s(r, "landUse", "용도지역"), area: null, landArea: num(s(r, "plottageAr", "대지면적")), buildingArea: num(s(r, "totalFloorAr", "연면적")) };
      break;
    default:
      // 집합건물의 건물면적 = 전유면적
      detail = { kind: "상업업무", name: "", use: s(r, "buildingUse", "건물주용도"), zoning: s(r, "landUse", "용도지역"), area: src.only === "집합" ? num(s(r, "buildingAr", "건물면적")) : null, landArea: num(s(r, "plottageAr", "대지면적")), buildingArea: num(s(r, "buildingAr", "건물면적")) };
  }
  return { id: `${src.key}-${date}-${base.address}-${detail.area ?? detail.landArea ?? ""}-${base.floor ?? ""}-${base.amount ?? ""}-${index}`, ...base, ...detail };
}

/** 한 달 치 거래 (해당 유형의 공개자료를 모두 합침) */
export async function monthTrades(type: "unit" | "land", lawd: string, ym: string, region: string, dong: string, rawKeys = false) {
  const sources = SOURCES[type];
  const settled = await Promise.allSettled(sources.map((src) => callAll(`${BASE}/${src.path}`, { LAWD_CD: lawd, DEAL_YMD: ym }, src.label)));
  const items: Trade[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  settled.forEach((res, i) => {
    const src = sources[i];
    if (res.status === "rejected") {
      errors.push((res.reason as Error).message);
      return;
    }
    if (res.value.truncated) warnings.push(`${src.label} 자료가 많아 일부만 조회했습니다.`);
    res.value.items.forEach((r, k) => {
      const t = toTrade(src, r, region, k);
      if (!t) return;
      if (dong && !(t.dong === dong || t.dong.startsWith(dong + " "))) return;
      items.push(t);
    });
  });
  if (errors.length === sources.length) throw new Error(errors[0]);
  if (rawKeys) return { items: [], warnings: [], raw: settled.map((r, i) => ({ source: sources[i].label, first: r.status === "fulfilled" ? r.value.items[0] ?? null : String((r as PromiseRejectedResult).reason) })) };
  for (const e of new Set(errors)) warnings.push(e);
  if (items.some((t) => !t.preciseAddress)) warnings.push("공개자료의 누락·가림 처리 항목은 추정해서 채우지 않습니다.");
  return { items, warnings };
}
