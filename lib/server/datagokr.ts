/** 공공데이터포털(apis.data.go.kr) 공통 호출 */

export function dataKey() {
  const raw = (process.env.DATA_GO_KR_KEY || process.env.DATA_GO_KR_API_KEY || "").trim();
  if (!raw) return "";
  // Encoding 키를 넣어도 동작하도록 한 번 디코딩 (URLSearchParams 가 다시 인코딩)
  try {
    return raw.includes("%") ? decodeURIComponent(raw) : raw;
  } catch {
    return raw;
  }
}

export type Row = Record<string, string>;

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m) => ENTITIES[m]).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();

function parseXml(text: string) {
  const tag = (name: string) => decode(text.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1] ?? "");
  const authMsg = tag("returnAuthMsg");
  if (authMsg) throw new Error(`공공데이터포털 인증 오류: ${authMsg} (${tag("returnReasonCode")})`);
  const code = tag("resultCode");
  if (code && !/^0+$/.test(code)) throw new Error(`공공데이터포털 오류: ${tag("resultMsg") || code}`);
  const items: Row[] = [];
  for (const m of text.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const row: Row = {};
    for (const f of m[1].matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)) row[f[1]] = decode(f[2]);
    items.push(row);
  }
  return { items, total: Number(tag("totalCount") || items.length) };
}

function parseJson(text: string) {
  const json = JSON.parse(text);
  const header = json?.response?.header;
  if (header?.resultCode && !/^0+$/.test(String(header.resultCode))) throw new Error(`공공데이터포털 오류: ${header.resultMsg || header.resultCode}`);
  const body = json?.response?.body;
  const raw = body?.items?.item;
  const list: Record<string, unknown>[] = !raw ? [] : Array.isArray(raw) ? raw : [raw];
  const items = list.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null || v === undefined ? "" : String(v).trim()])));
  return { items, total: Number(body?.totalCount || items.length) };
}

/** 한 페이지 호출. 429(호출 한도·동시 호출)는 잠시 쉬었다가 재시도 */
export async function callPage(url: string, params: Record<string, string>, label: string) {
  const key = dataKey();
  if (!key) throw new Error("공공데이터포털 인증키(DATA_GO_KR_KEY)가 등록되지 않았습니다.");
  const q = new URLSearchParams({ serviceKey: key, ...params });
  let res: Response | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    res = await fetch(`${url}?${q}`, { next: { revalidate: 43200 } });
    if (res.status !== 429 && res.status < 500) break;
    await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
  }
  if (!res) throw new Error(`${label} 조회 실패`);
  const text = await res.text();
  if (res.status === 429) throw new Error(`${label}: 공공데이터포털 호출 한도를 넘었습니다. 잠시 후 다시 시도해주세요.`);
  if (!res.ok && !text.trim().startsWith("<")) throw new Error(`${label} 조회 실패 (${res.status})`);
  try {
    return text.trim().startsWith("{") ? parseJson(text) : parseXml(text);
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.startsWith("공공데이터포털")) {
      if (/SERVICE_KEY_IS_NOT_REGISTERED|등록되지 않은/.test(msg)) throw new Error(`${label}: 이 인증키로 활용신청되지 않은 서비스입니다. 공공데이터포털에서 활용신청을 확인해주세요.`);
      throw new Error(`${label}: ${msg}`);
    }
    throw new Error(`${label} 응답을 해석하지 못했습니다: ${text.slice(0, 100)}`);
  }
}

/** 전체 페이지 조회 (병렬 4개씩, 최대 maxPages) */
export async function callAll(url: string, params: Record<string, string>, label: string, rows = 1000, maxPages = 30) {
  const first = await callPage(url, { ...params, numOfRows: String(rows), pageNo: "1" }, label);
  const all = [...first.items];
  const pages = Math.min(Math.ceil(first.total / rows), maxPages);
  for (let start = 2; start <= pages; start += 4) {
    const batch = [];
    for (let p = start; p < start + 4 && p <= pages; p++) batch.push(callPage(url, { ...params, numOfRows: String(rows), pageNo: String(p) }, label));
    for (const r of await Promise.all(batch)) all.push(...r.items);
  }
  return { items: all, truncated: Math.ceil(first.total / rows) > maxPages };
}

export const num = (v: unknown) => {
  const s = String(v ?? "").replace(/,/g, "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
