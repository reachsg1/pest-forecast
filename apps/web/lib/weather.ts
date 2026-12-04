/**
 * 날씨 메뉴 순수 로직(브라우저·테스트 공용 — `@/` 별칭 없이 둔다. `node --test lib/weather.test.ts`).
 *
 * 발행 산출물 spot/<code>.json 의 weather[](과거 관측 + 예보가 날짜순으로 섞여 있음)만 쓴다.
 * - 예보 = 기준일(issued_date) 다음 날부터 최대 열흘. 기준일 당일의 단기예보는 파이프라인이 쓰지 않아(관측 자리) 없다.
 * - 예보 출처 fc(pipeline/fetch/kma.py): "short" 단기예보(기온·습도·강수량·강수확률 모두 예보값) /
 *   "mid" 중기예보(최저·최고기온, 비 오는 날, 강수확률만 예보값 — 강수량·습도는 추정값이라 화면에 숫자로 쓰지 않는다) /
 *   "fill" 예보 범위 밖(최근 평균으로 채운 값 — 화면에 내지 않는다).
 *   fc 가 없는 옛 산출물·데모는 앞 FALLBACK_SHORT_DAYS 일만 단기로 본다(보수적으로) — splitWeather 가 채워 넣는다.
 * - 날짜 이름(오늘·내일·모레)은 기준일이 아니라 실제 오늘 기준이다. 배치가 늦거나 실패해 산출물이 하루 이상 묵어도
 *   지난 날을 '내일'이라 부르지 않는다(지난 예보일은 뺀다).
 */
export type FcSource = "short" | "mid" | "fill";
export type Wx = {
  date: string;
  tavg: number | null;
  tmax: number | null;
  tmin: number | null;
  rh: number | null;
  rain: number | null;
  lwd_hours: number | null;
  is_forecast: boolean;
  fc?: FcSource | null;
  pop?: number | null;
};

export const FORECAST_DAYS = 10;
export const RECENT_DAYS = 7;
const FALLBACK_SHORT_DAYS = 2;
const RAIN_MIN_MM = 0.5; // 이보다 적으면 '비 없음'(lib/weatherRules 와 같은 기준)
const FROST_C = 0; // 최저기온이 이 이하이면 서리 가능
const HEAT_C = 33; // 최고기온이 이 이상이면 폭염 수준
const DROP_C = 6; // 하루 사이 평균기온이 이만큼 떨어지면 급강하
const WET_RUN = 3; // 연속 비 오는 날 안내 기준

export const isWet = (d: Wx) => (d.rain ?? 0) >= RAIN_MIN_MM;

/** 예보 출처. 표시가 없으면 중기로 본다(추정값을 숫자로 내지 않는 쪽) — splitWeather 를 거친 행은 항상 표시가 있다 */
export const sourceOf = (d: Wx): FcSource => d.fc ?? "mid";

/** ISO 날짜에 n일 더하기(UTC 계산이라 시간대 영향 없음) */
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
export const dow = (iso: string) => DOW[new Date(`${iso}T00:00:00Z`).getUTCDay()];

const DAY_MS = 86_400_000;
/** b 가 a 보다 며칠 뒤인지 */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
/** 이 기기의 오늘 날짜(ISO) */
export const localToday = (now: Date = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

export type Split = { forecast: Wx[]; recent: Wx[] };

/**
 * 기준일 다음 날부터의 예보(예보 범위 밖 'fill' 은 뺀다, 이어진 날만)와 기준일까지의 최근 7일 관측으로 나눈다.
 * today(실제 오늘)가 기준일보다 뒤면 이미 지난 예보일은 뺀다. 예보 행에는 출처(fc)를 채워 돌려준다.
 */
export function splitWeather(days: Wx[], issued: string, today: string = issued): Split {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const forecast: Wx[] = [];
  for (let i = 1; i <= FORECAST_DAYS; i++) {
    const d = byDate.get(addDays(issued, i));
    if (!d || d.fc === "fill") break;
    if (d.date < today) continue;
    forecast.push({ ...d, fc: d.fc ?? (i <= FALLBACK_SHORT_DAYS ? "short" : "mid") });
  }
  const recent = days.filter((d) => d.date <= issued && !d.is_forecast).slice(-RECENT_DAYS);
  return { forecast, recent };
}

/** rainSum null = 강수 관측값이 하나도 없음(0mm 와 다름) */
export type Recent = { rainSum: number | null; rainDays: number; tavg: number | null; rh: number | null; lwd: number | null };

export function summarizeRecent(recent: Wx[]): Recent {
  const avg = (k: "tavg" | "rh" | "lwd_hours") => {
    const v = recent.map((d) => d[k]).filter((x): x is number => x != null);
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  };
  return {
    rainSum: recent.some((d) => d.rain != null) ? Math.round(recent.reduce((a, d) => a + (d.rain ?? 0), 0) * 10) / 10 : null,
    rainDays: recent.filter(isWet).length,
    tavg: avg("tavg"),
    rh: avg("rh"),
    lwd: avg("lwd_hours"),
  };
}

/** 소수 한 자리 반올림(음수는 절대값 기준) */
export const rnd = (x: number) => (Math.sign(x) * Math.round(Math.abs(x) * 10)) / 10 || 0;
/** 실제 오늘 기준 날짜 이름: 오늘·내일·모레, 엿새 뒤까지는 요일, 그 뒤는 같은 요일이 다시 오므로 날짜(12.13.) */
export function dayLabel(d: Wx, today: string): string {
  const n = daysBetween(today, d.date);
  if (n === 0) return "오늘";
  if (n === 1) return "내일";
  if (n === 2) return "모레";
  return n >= 7 ? `${Number(d.date.slice(5, 7))}.${Number(d.date.slice(8))}.` : `${dow(d.date)}요일`;
}
export const isNearName = (label: string) => label === "오늘" || label === "내일" || label === "모레";

/** 조건에 걸린 날들을 말로: 하루면 "내일", 첫날부터 이어지면 "내일부터 3일", 띄엄띄엄이면 "내일 등 3일" */
function spanText(hits: { d: Wx; i: number }[], today: string): string {
  const first = dayLabel(hits[0].d, today);
  if (hits.length === 1) return first;
  return hits.every((h, k) => h.i === hits[0].i + k) ? `${first}부터 ${hits.length}일` : `${first} 등 ${hits.length}일`;
}
/** today 를 모를 때: 예보 첫날을 내일로 본다(기준일 = 오늘) */
const dayBefore = (forecast: Wx[]) => (forecast[0] ? addDays(forecast[0].date, -1) : "");

/** 비 표시: 단기는 강수량(mm), 중기는 '비'만. 비가 없으면 빈 문자열 */
export function rainText(d: Wx): string {
  if (!isWet(d)) return "";
  return sourceOf(d) === "short" ? `${rnd(d.rain!)}mm` : "비";
}

/**
 * 농작업 참고 문장 — 예보 기온·비에서 규칙으로만 만든다(모델·추정 없음). 없으면 빈 배열.
 * 순서: 서리 → 급강하 → 폭염 → 연속 강우.
 */
export function advice(forecast: Wx[], today: string = dayBefore(forecast)): string[] {
  const out: string[] = [];
  const idx = forecast.map((d, i) => ({ d, i }));

  const frost = idx.filter(({ d }) => d.tmin != null && d.tmin <= FROST_C);
  if (frost.length) {
    const coldest = frost.reduce((a, b) => ((b.d.tmin ?? 0) < (a.d.tmin ?? 0) ? b : a));
    out.push(`${spanText(frost, today)} 최저 ${rnd(coldest.d.tmin!)}℃ — 서리·동해 가능, 보온과 관수 배관 점검`);
  }

  for (let k = 1; k < forecast.length; k++) {
    const a = forecast[k - 1].tavg, b = forecast[k].tavg;
    if (a != null && b != null && a - b >= DROP_C) {
      out.push(`${dayLabel(forecast[k], today)} 평균기온 ${rnd(a)}→${rnd(b)}℃ 급강하`);
      break;
    }
  }

  const heat = idx.filter(({ d }) => d.tmax != null && d.tmax >= HEAT_C);
  if (heat.length) {
    const top = Math.max(...heat.map((h) => h.d.tmax!));
    out.push(`${spanText(heat, today)} 최고 ${rnd(top)}℃ — 한낮 작업을 피하고 관수`);
  }

  let run = 0;
  let best = { len: 0, end: -1 };
  forecast.forEach((d, i) => {
    run = isWet(d) ? run + 1 : 0;
    if (run > best.len) best = { len: run, end: i };
  });
  if (best.len >= WET_RUN) {
    const start = best.end - best.len + 1;
    out.push(`${dayLabel(forecast[start], today)}부터 ${best.len}일 연속 비 — 잎이 오래 젖는 조건, 비 그친 뒤 방제 점검`);
  }
  return out;
}

/** 예보 첫날 한 줄(모바일 홈): "내일 0~10℃ · 비 없음" / "내일 8~13℃ · 비 5.5mm(강수확률 80%)". 산출물이 묵었으면 "오늘 …" */
export function tomorrowLine(forecast: Wx[], today: string = dayBefore(forecast)): string {
  const t = forecast[0];
  if (!t || t.tmin == null || t.tmax == null) return "";
  const head = `${dayLabel(t, today)} ${rnd(t.tmin)}~${rnd(t.tmax)}℃`;
  if (t.rain == null && t.pop == null) return head; // 강수 예보값이 없으면 '비 없음'이라 하지 않는다
  const rain = rainText(t);
  const pop = t.pop != null ? `(강수확률 ${Math.round(t.pop)}%)` : "";
  return `${head} · ${rain ? `비 ${rain === "비" ? "" : rain}`.trim() : t.rain == null ? "강수" : "비 없음"}${pop}`;
}
