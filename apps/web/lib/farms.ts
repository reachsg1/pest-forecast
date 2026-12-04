/**
 * 내 농장(브라우저 localStorage) 공용 도구 — 농장 목록은 이 기기에만 있고 서버로 보내지 않는다.
 * (FarmClient·MyArea·FarmAlerts 에 같은 키·타입이 따로 있다 — 새 화면부터 이 파일을 쓴다)
 */
import { haversineKm } from "./geo";

export type Farm = { id: string; name: string; crop: string; lat: number; lon: number; spot_code: string; distance_km: number };
export const FARM_KEY = "pest-forecast.farms.v1";

export function loadFarms(): Farm[] {
  try {
    const v = JSON.parse(localStorage.getItem(FARM_KEY) ?? "[]");
    // 옛 형식·손상된 항목(관측지점 코드나 이름이 없는 것)은 버린다 — 지점 파일을 찾을 수 없어 화면이 멈춘다
    return Array.isArray(v) ? (v as Farm[]).filter((f) => f && typeof f.spot_code === "string" && f.spot_code !== "" && typeof f.name === "string") : [];
  } catch {
    return []; // 저장소를 못 쓰는 브라우저(사생활 보호 모드 등) — 농장 없음으로 본다
  }
}

/** 좌표에서 가장 가까운 관측지점(좌표 없는 지점은 건너뜀) */
export function nearestSpot<T extends { lat: number | null; lon: number | null }>(spots: T[], lat: number, lon: number): { spot: T; km: number } | null {
  let best: { spot: T; km: number } | null = null;
  for (const s of spots) {
    if (s.lat == null || s.lon == null) continue;
    const km = haversineKm(lat, lon, s.lat, s.lon);
    if (!best || km < best.km) best = { spot: s, km };
  }
  return best;
}
