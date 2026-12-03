/**
 * 내 농장 '매일 날씨 알림' 판정(순수 함수 — 서버·테스트에서 같이 쓴다. `@/` 별칭 없이 상대 경로만).
 *
 * 규칙:
 *  - weather 를 켠 농장만 대상. 같은 관측지점(spot_code)의 농장은 한 알림으로 합친다(제목에 이름 나열).
 *  - 하루 한 번: sent[spot_code] 가 기준일(오늘)이면 보내지 않는다 → 배치 재실행·예비 크론에 안전(멱등).
 *  - 다음 날 예보에 최저·최고기온이 없으면 보내지 않고 기록도 남기지 않는다.
 *  - 발행 산출물(spot/<code>.json weather)에 있는 값만 쓴다: 최저·최고기온, 강수량(mm), 습도(%).
 *    강수확률은 파이프라인이 발행하지 않아 쓰지 않는다. 이후 2일(모레·그다음 날)은 값이 있을 때만 짧게 덧붙인다.
 *  - 병해충 알림(pushRules)과 독립: 상태 키도 다르고(tag "wx:<spot>") 서로 합치지 않는다.
 */
import type { FarmLite } from "./pushRules";

export type WxDay = { date: string; tmin: number | null; tmax: number | null; rain: number | null; rh: number | null };
export type WeatherSent = Record<string, string>; // spot_code → 마지막으로 보낸 기준일(YYYY-MM-DD)
export type WeatherAlert = { tag: string; spot_code: string; farms: FarmLite[]; date: string; title: string; body: string };

const FOLLOW_DAYS = 2; // 내일 뒤에 덧붙이는 날 수
const RAIN_MIN_MM = 0.5; // 이보다 적으면 '강수 없음'

/** "2026-09-30" → "9.30."(lib/format.fmtMD 와 같음 — node --test 에서 바로 돌릴 수 있게 의존성 없이 둔다) */
const fmtMD = (s: string) => {
  const m = /(?:\d{4}-)?(\d{2})-(\d{2})$/.exec(s);
  return m ? `${Number(m[1])}.${Number(m[2])}.` : s;
};

/** ISO 날짜에 n일을 더한다(UTC 기준 계산이라 시간대 영향이 없다) */
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const weatherTag = (spot: string) => `wx:${spot}`;
/** 반올림(음수는 절대값 기준 — Math.round(-3.5) 가 -3 이 되는 것을 막는다) */
const rnd = (x: number) => Math.sign(x) * Math.round(Math.abs(x)) || 0;
const deg = (x: number) => `${rnd(x)}°`;
const rainTxt = (r: number | null) => (r != null && r >= RAIN_MIN_MM ? `강수 ${Math.round(r)}mm` : "강수 없음");
const hasTemps = (d: WxDay | undefined): d is WxDay & { tmin: number; tmax: number } => !!d && d.tmin != null && d.tmax != null;

export function message(farms: FarmLite[], tomorrow: WxDay & { tmin: number; tmax: number }, follow: (WxDay & { tmin: number; tmax: number })[]): { title: string; body: string } {
  const names = farms.map((f) => f.name).join("·");
  const rh = tomorrow.rh != null ? `, 습도 ${Math.round(tomorrow.rh)}%` : "";
  const later = follow.map((d) => `${fmtMD(d.date)} ${rnd(d.tmin)}~${deg(d.tmax)}${d.rain != null && d.rain >= RAIN_MIN_MM ? ` 강수 ${Math.round(d.rain)}mm` : ""}`);
  return {
    title: `${names} 내일 날씨 · ${fmtMD(tomorrow.date)}`,
    body: `최저 ${deg(tomorrow.tmin)} 최고 ${deg(tomorrow.tmax)}, ${rainTxt(tomorrow.rain)}${rh}.${later.length ? ` 이후 ${later.join(" · ")}` : ""}`,
  };
}

/**
 * 구독 하나의 농장들을 훑어 보낼 날씨 알림과 새 '보낸 날' 기록을 돌려준다.
 * @param wx     spot_code → 일별 기상(발행 산출물 weather 배열, 과거·예보 섞여 있음)
 * @param sent   spot_code → 마지막으로 보낸 기준일
 * @param today  기준일 ISO(YYYY-MM-DD) = 산출물 issued_date
 */
export function weatherPlan(farms: FarmLite[], wx: Record<string, WxDay[] | undefined>, sent: WeatherSent, today: string): { alerts: WeatherAlert[]; sent: WeatherSent } {
  const bySpot = new Map<string, FarmLite[]>();
  for (const f of farms) if (f.weather === true) bySpot.set(f.spot_code, [...(bySpot.get(f.spot_code) ?? []), f]);

  const next: WeatherSent = {};
  const alerts: WeatherAlert[] = [];
  const tomorrowIso = addDays(today, 1);
  for (const [spot, group] of bySpot) {
    if (sent[spot] === today) {
      next[spot] = today; // 오늘 이미 보냈음(재실행)
      continue;
    }
    const days = wx[spot] ?? [];
    const tomorrow = days.find((d) => d.date === tomorrowIso);
    if (!hasTemps(tomorrow)) continue; // 예보값 없음 → 보내지 않음, 기록도 없음
    const follow = Array.from({ length: FOLLOW_DAYS }, (_, i) => days.find((d) => d.date === addDays(today, i + 2))).filter(hasTemps);
    alerts.push({ tag: weatherTag(spot), spot_code: spot, farms: group, date: tomorrowIso, ...message(group, tomorrow, follow) });
    next[spot] = today;
  }
  return { alerts, sent: next }; // 켜져 있지 않은 지점의 기록은 자연히 빠진다
}
