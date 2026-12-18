/**
 * 지역 분석 지도 레이어 (브이월드)
 * - standard : 표준지공시지가 (NED WFS dt_d152 + 속성조회로 용도지역·이용상황 이름)
 * - landprice: 개별공시지가 (2D 데이터 API LP_PA_CBND_BUBUN 의 jiga)
 * - zoning   : 용도지역 (2D 데이터 API LT_C_UQ111~114 의 uname)
 * - building : 건물용도 (NED WFS dt_d010 GIS건물통합정보 의 buld_prpos_code)
 */

export type Layer = "standard" | "landprice" | "zoning" | "building";
export type BBox = { minLng: number; minLat: number; maxLng: number; maxLat: number };
/** [lat, lng] 평탄 배열 [lat1, lng1, lat2, lng2, ...] 로 링을 표현 (전송량 절약) */
type Ring = number[];
type Polygon = Ring[];

/** 한 번에 받을 수 있는 최대 면적(㎢). 2D 데이터 API 는 요청 1건당 2㎢ 제한이라 그보다 크면 나눠서 조회 */
export const MAX_KM2: Record<Layer, number> = { standard: 25, landprice: 6, zoning: 6, building: 6 };
const TILE_KM2 = 1.9;
export type Circle = { lat: number; lng: number; r: number };

function key() {
  // 붙여 넣을 때 섞인 공백·따옴표·줄바꿈 제거
  const k = (process.env.VWORLD_KEY || "").replace(/["'\s]/g, "");
  if (!k) throw new Error("브이월드 인증키(VWORLD_KEY)가 등록되지 않았습니다.");
  return k;
}
const domain = () => (process.env.VWORLD_DOMAIN || "").trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");

export function areaKm2(b: BBox) {
  const lat = ((b.minLat + b.maxLat) / 2) * (Math.PI / 180);
  return (b.maxLng - b.minLng) * 111.32 * Math.cos(lat) * (b.maxLat - b.minLat) * 110.57;
}

/** 면적이 TILE_KM2 이하가 되도록 n×n 으로 나눈 범위들 */
function tiles(b: BBox): BBox[] {
  const n = Math.max(1, Math.ceil(Math.sqrt(areaKm2(b) / TILE_KM2)));
  const w = (b.maxLng - b.minLng) / n, h = (b.maxLat - b.minLat) / n, out: BBox[] = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) out.push({ minLng: b.minLng + w * i, maxLng: b.minLng + w * (i + 1), minLat: b.minLat + h * j, maxLat: b.minLat + h * (j + 1) });
  return out;
}
async function dataLayerTiled(data: string, b: BBox, maxPages = 8) {
  return (await Promise.all(tiles(b).map((t) => dataLayer(data, t, maxPages)))).flat();
}

/* 반경 안 판정 */
function meters(lat1: number, lng1: number, lat2: number, lng2: number) {
  const p = Math.PI / 180, x = (lng2 - lng1) * p * Math.cos(((lat1 + lat2) / 2) * p), y = (lat2 - lat1) * p;
  return Math.sqrt(x * x + y * y) * 6371008.8;
}
function inRing(lat: number, lng: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const yi = ring[i], xi = ring[i + 1], yj = ring[j], xj = ring[j + 1];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** 필지·건물: 도형 중심이 반경 안 / 용도지역: 꼭짓점 하나라도 반경 안이거나 본건이 구역 안 */
function centerInside(p: Polygon[], c?: Circle) {
  if (!c) return true;
  const at = centroid(p);
  return !!at && meters(c.lat, c.lng, at[0], at[1]) <= c.r;
}
function touches(p: Polygon[], c?: Circle) {
  if (!c) return true;
  for (const poly of p) {
    const ring = poly[0];
    if (!ring) continue;
    if (inRing(c.lat, c.lng, ring)) return true;
    for (let i = 0; i < ring.length; i += 2) if (meters(c.lat, c.lng, ring[i], ring[i + 1]) <= c.r) return true;
  }
  return false;
}

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** GeoJSON 좌표 → [lat,lng] 평탄 링. 축 순서가 [lat,lng] 로 오는 경우도 값의 크기로 판별 (한국: 위도 33~39, 경도 124~132) */
function toRing(coords: number[][]): Ring {
  const out: number[] = [];
  for (const c of coords) {
    let [a, b] = c;
    const lngFirst = a > 60;
    const lat = lngFirst ? b : a, lng = lngFirst ? a : b;
    out.push(r6(lat), r6(lng));
  }
  return out;
}
function toPolygons(geom: { type: string; coordinates: unknown } | null | undefined): Polygon[] {
  if (!geom) return [];
  if (geom.type === "Polygon") return [(geom.coordinates as number[][][]).map(toRing)];
  if (geom.type === "MultiPolygon") return (geom.coordinates as number[][][][]).map((p) => p.map(toRing));
  return [];
}
function centroid(p: Polygon[]): [number, number] | null {
  const ring = p[0]?.[0];
  if (!ring || ring.length < 2) return null;
  let lat = 0, lng = 0, n = 0;
  for (let i = 0; i < ring.length; i += 2) {
    lat += ring[i];
    lng += ring[i + 1];
    n++;
  }
  return [r6(lat / n), r6(lng / n)];
}

type Feature = { geometry: { type: string; coordinates: unknown } | null; properties: Record<string, unknown> };
/** 속성 이름을 소문자로 통일 (WFS 가 대문자·접두어 붙은 이름으로 줄 때 대비) */
const normalize = (fs: Feature[]): Feature[] =>
  fs.map((f) => ({ geometry: f.geometry, properties: Object.fromEntries(Object.entries(f.properties || {}).map(([k, v]) => [k.replace(/^.*:/, "").toLowerCase(), v])) }));

/** 2D 데이터 API (req/data) — BOX 범위, 1000건씩 페이지 */
async function dataLayer(data: string, b: BBox, maxPages = 8): Promise<Feature[]> {
  const page = async (p: number) => {
    const q = new URLSearchParams({
      service: "data", version: "2.0", request: "GetFeature", data, key: key(), domain: domain(), format: "json",
      size: "1000", page: String(p), geometry: "true", attribute: "true", crs: "EPSG:4326",
      geomFilter: `BOX(${b.minLng},${b.minLat},${b.maxLng},${b.maxLat})`,
    });
    const res = await fetch(`https://api.vworld.kr/req/data?${q}`, { next: { revalidate: 86400 } });
    if (!res.ok) throw new Error(`브이월드 ${data} 조회 실패 (${res.status})`);
    const json = await res.json();
    const r = json?.response;
    if (r?.status === "NOT_FOUND") return { features: [] as Feature[], pages: 0 };
    if (r?.status !== "OK") throw new Error(`브이월드 ${data}: ${r?.error?.text || r?.status || "응답 오류"}`);
    return { features: normalize((r.result?.featureCollection?.features ?? []) as Feature[]), pages: Number(r.page?.total || 1) };
  };
  const first = await page(1);
  const all = [...first.features];
  const pages = Math.min(first.pages, maxPages);
  for (let s = 2; s <= pages; s += 3) {
    const batch = [];
    for (let p = s; p < s + 3 && p <= pages; p++) batch.push(page(p));
    for (const r of await Promise.all(batch)) all.push(...r.features);
  }
  return all;
}

/** NED WFS — 1000건 상한에 걸리면 범위를 4등분해서 다시 조회 (최대 2단계) */
async function wfs(path: string, typename: string, b: BBox, depth = 0): Promise<Feature[]> {
  const q = new URLSearchParams({
    typename, bbox: `${b.minLat},${b.minLng},${b.maxLat},${b.maxLng},EPSG:4326`, maxFeatures: "1000",
    resultType: "results", srsName: "EPSG:4326", output: "application/json", key: key(), domain: domain(),
  });
  const res = await fetch(`https://api.vworld.kr/ned/wfs/${path}?${q}`, { next: { revalidate: 86400 } });
  const text = await res.text();
  if (!res.ok) throw new Error(`브이월드 ${typename} 조회 실패 (${res.status})`);
  let json: { features?: Feature[] };
  try {
    json = JSON.parse(text);
  } catch {
    const msg =
      text.match(/<(?:ows:)?ExceptionText>([\s\S]*?)<\//)?.[1] ||
      text.match(/<ServiceException[^>]*>([\s\S]*?)<\/ServiceException>/)?.[1]?.trim() ||
      text.match(/"text"\s*:\s*"([^"]+)"/)?.[1] ||
      text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
    throw new Error(`브이월드 ${typename}: ${msg}`);
  }
  const features = normalize(json.features ?? []);
  if (features.length < 1000 || depth >= 2) return features;
  const mx = (b.minLng + b.maxLng) / 2, my = (b.minLat + b.maxLat) / 2;
  const quads: BBox[] = [
    { minLng: b.minLng, minLat: b.minLat, maxLng: mx, maxLat: my },
    { minLng: mx, minLat: b.minLat, maxLng: b.maxLng, maxLat: my },
    { minLng: b.minLng, minLat: my, maxLng: mx, maxLat: b.maxLat },
    { minLng: mx, minLat: my, maxLng: b.maxLng, maxLat: b.maxLat },
  ];
  return (await Promise.all(quads.map((qb) => wfs(path, typename, qb, depth + 1)))).flat();
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v: unknown) => {
  const n = Number(str(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};
function dedupe<T>(items: T[], keyOf: (t: T) => string) {
  const seen = new Set<string>();
  return items.filter((t) => {
    const k = keyOf(t);
    if (!k) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/* ── 표준지공시지가 ── */
/** 속성조회 응답에서 field 배열을 찾아 반환 (루트 이름이 달라도 동작) */
function fieldRows(json: unknown): Record<string, unknown>[] {
  if (!json || typeof json !== "object") return [];
  for (const v of Object.values(json as Record<string, unknown>)) {
    if (v && typeof v === "object" && "field" in (v as object)) {
      const f = (v as { field: unknown }).field;
      return Array.isArray(f) ? f : f ? [f as Record<string, unknown>] : [];
    }
  }
  return [];
}
async function standardNames(ldCode: string, year: string) {
  const q = new URLSearchParams({ ldCode, stdrYear: year, format: "json", numOfRows: "1000", pageNo: "1", key: key(), domain: domain() });
  const res = await fetch(`https://api.vworld.kr/ned/data/getReferLandPriceAttr?${q}`, { next: { revalidate: 86400 } });
  if (!res.ok) return new Map<string, { zoning: string; use: string }>();
  const rows = fieldRows(await res.json().catch(() => null));
  return new Map(rows.map((r) => [str(r.pnu), { zoning: str(r.prposAreaNm1), use: str(r.ladUseSittnNm) }]));
}
async function standard(b: BBox, c?: Circle) {
  const feats = dedupe(await wfs("getReferLandPriceWFS", "dt_d152", b), (f) => str(f.properties.pnu));
  const items = feats
    .map((f) => {
      const p = f.properties;
      const at = centroid(toPolygons(f.geometry));
      return at && { pnu: str(p.pnu), at, price: num(p.pblntf_pclnd), year: str(p.pblntf_pclnd_stdr_year), jibun: str(p.lnm_lndcgr_smbol), zoningCode: str(p.prpos_area), useCode: str(p.lad_use_sittn) };
    })
    .filter((x): x is NonNullable<typeof x> => !!x && !!x.price && (!c || meters(c.lat, c.lng, x.at[0], x.at[1]) <= c.r));
  // 용도지역·이용상황 이름은 법정동별 속성조회로 채움
  const groups = new Map<string, string>();
  for (const it of items) if (it.pnu.length >= 10) groups.set(it.pnu.slice(0, 10), it.year || String(new Date().getFullYear()));
  const names = new Map<string, { zoning: string; use: string }>();
  await Promise.all(
    [...groups].slice(0, 15).map(async ([ld, year]) => {
      for (const [pnu, v] of await standardNames(ld, year).catch(() => new Map())) names.set(pnu, v);
    })
  );
  return items.map(({ zoningCode, useCode, ...it }) => {
    const n = names.get(it.pnu);
    return { ...it, zoning: n?.zoning || zoningCode, use: n?.use || useCode };
  });
}

/* ── 개별공시지가 ── */
async function landprice(b: BBox, c?: Circle) {
  const feats = dedupe(await dataLayerTiled("LP_PA_CBND_BUBUN", b), (f) => str(f.properties.pnu));
  return feats
    .map((f) => ({ polygons: toPolygons(f.geometry), price: num(f.properties.jiga), year: str(f.properties.gosi_year), jibun: str(f.properties.jibun) }))
    .filter((x) => x.polygons.length && x.price && x.price > 0 && centerInside(x.polygons, c));
}

/* ── 용도지역 ── */
async function zoning(b: BBox, c?: Circle) {
  const layers = ["LT_C_UQ111", "LT_C_UQ112", "LT_C_UQ113", "LT_C_UQ114"];
  const settled = await Promise.allSettled(layers.map((l) => dataLayerTiled(l, b, 3)));
  const errors = settled.filter((s) => s.status === "rejected").map((s) => (s as PromiseRejectedResult).reason as Error);
  if (errors.length === layers.length) throw errors[0];
  const feats = settled.flatMap((s) => (s.status === "fulfilled" ? s.value : []));
  const items = feats.map((f) => ({ polygons: toPolygons(f.geometry), name: str(f.properties.uname) })).filter((x) => x.polygons.length && x.name && touches(x.polygons, c));
  // 나눠 조회한 칸끼리 겹친 같은 구역 제거
  return dedupe(items, (x) => x.name + ":" + x.polygons[0][0].slice(0, 6).join(","));
}

/* ── 건물용도 ── */
/** 건축물대장 주용도코드 앞 2자리 → 분류 */
function buildingCategory(code: string) {
  const g = code.slice(0, 2);
  if (g === "01" || g === "02") return "residential";
  if (g === "14") return "office";
  if (["03", "04", "07", "15", "16"].includes(g)) return "commercial";
  return "other";
}
const USE_NAMES: Record<string, string> = {
  "01": "단독주택", "02": "공동주택", "03": "제1종근린생활시설", "04": "제2종근린생활시설", "05": "문화및집회시설", "06": "종교시설",
  "07": "판매시설", "08": "운수시설", "09": "의료시설", "10": "교육연구시설", "11": "노유자시설", "12": "수련시설", "13": "운동시설",
  "14": "업무시설", "15": "숙박시설", "16": "위락시설", "17": "공장", "18": "창고시설", "19": "위험물저장및처리시설", "20": "자동차관련시설",
  "21": "동물및식물관련시설", "22": "자원순환관련시설", "23": "교정및군사시설", "24": "방송통신시설", "25": "발전시설", "26": "묘지관련시설",
  "27": "관광휴게시설", "28": "장례시설", "29": "야영장시설",
};
async function building(b: BBox, c?: Circle) {
  const feats = dedupe(await wfs("getBldgisSpceWFS", "dt_d010", b), (f) => str(f.properties.gis_idntfc_no) || str(f.properties.src_objectid));
  return feats
    .map((f) => {
      const code = str(f.properties.buld_prpos_code);
      return { polygons: toPolygons(f.geometry), category: buildingCategory(code), use: USE_NAMES[code.slice(0, 2)] || "" };
    })
    .filter((x) => x.polygons.length && centerInside(x.polygons, c));
}

/** c 가 있으면 반경 안의 자료만 */
export async function regionLayer(layer: Layer, b: BBox, c?: Circle) {
  if (areaKm2(b) > MAX_KM2[layer]) return { tooLarge: true, items: [] };
  const items =
    layer === "standard" ? await standard(b, c) : layer === "landprice" ? await landprice(b, c) : layer === "zoning" ? await zoning(b, c) : await building(b, c);
  return { tooLarge: false, items };
}
