import { NextResponse } from "next/server";
import { regionLayer, type Layer } from "@/lib/server/region";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const LAYERS: Layer[] = ["standard", "landprice", "zoning", "building"];

/** ?layer=standard|landprice|zoning|building&bbox=minLng,minLat,maxLng,maxLat[&lat=&lng=&r=미터] */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const layer = sp.get("layer") as Layer;
  const [minLng, minLat, maxLng, maxLat] = (sp.get("bbox") || "").split(",").map(Number);
  if (!LAYERS.includes(layer)) return NextResponse.json({ error: "지원하지 않는 항목입니다." }, { status: 400 });
  if (![minLng, minLat, maxLng, maxLat].every(Number.isFinite) || minLng >= maxLng || minLat >= maxLat)
    return NextResponse.json({ error: "지도 범위가 올바르지 않습니다." }, { status: 400 });
  try {
    // lat·lng·r 이 있으면 그 반경(m) 안의 자료만
    const [lat, lng, r] = ["lat", "lng", "r"].map((k) => Number(sp.get(k)));
    const circle = [lat, lng, r].every(Number.isFinite) && r > 0 ? { lat, lng, r } : undefined;
    return NextResponse.json(await regionLayer(layer, { minLng, minLat, maxLng, maxLat }, circle));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
