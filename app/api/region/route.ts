import { NextResponse } from "next/server";
import { regionLayer, type Layer } from "@/lib/server/region";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const LAYERS: Layer[] = ["standard", "landprice", "zoning", "building"];

/** ?layer=standard|landprice|zoning|building&bbox=minLng,minLat,maxLng,maxLat */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const layer = sp.get("layer") as Layer;
  const [minLng, minLat, maxLng, maxLat] = (sp.get("bbox") || "").split(",").map(Number);
  if (!LAYERS.includes(layer)) return NextResponse.json({ error: "지원하지 않는 항목입니다." }, { status: 400 });
  if (![minLng, minLat, maxLng, maxLat].every(Number.isFinite) || minLng >= maxLng || minLat >= maxLat)
    return NextResponse.json({ error: "지도 범위가 올바르지 않습니다." }, { status: 400 });
  try {
    return NextResponse.json(await regionLayer(layer, { minLng, minLat, maxLng, maxLat }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
