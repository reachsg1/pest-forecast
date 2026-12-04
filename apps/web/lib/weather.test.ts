// node --test lib/weather.test.ts  (Node 22.6+ 타입 제거 내장, 추가 설치 없음)
import assert from "node:assert/strict";
import { test } from "node:test";
import { advice, dayLabel, localToday, rainText, sourceOf, splitWeather, summarizeRecent, tomorrowLine, type FcSource, type Wx } from "./weather.ts";

const day = (date: string, tmin: number | null, tmax: number | null, o: Partial<Wx> = {}): Wx => ({
  date, tmin, tmax, tavg: tmin != null && tmax != null ? (tmin + tmax) / 2 : null, rh: 60, rain: 0, lwd_hours: 0, is_forecast: false, ...o,
});
const fc = (date: string, tmin: number, tmax: number, src: FcSource | undefined, o: Partial<Wx> = {}) => day(date, tmin, tmax, { is_forecast: true, fc: src, ...o });

// 기준일 12-03: 관측 11-26~12-03, 예보 12-04~(단기 2일, 중기 4일, 그 뒤 범위 밖)
const series: Wx[] = [
  day("2026-11-26", 1, 9, { rain: 4 }),
  day("2026-11-27", 2, 10),
  day("2026-11-28", 2, 10, { rain: 3.3, rh: 80, lwd_hours: 7 }),
  day("2026-11-29", 3, 11),
  day("2026-11-30", 4, 13),
  day("2026-12-01", -1, 12),
  day("2026-12-02", 3, 13, { rain: 2.8, rh: 70, lwd_hours: 6 }),
  day("2026-12-03", 8, 13, { rain: 0.2 }),
  fc("2026-12-04", 0, 10, "short", { rh: 79, pop: 20 }),
  fc("2026-12-05", -3.5, 7.6, "short", { pop: 0 }),
  fc("2026-12-06", 8, 13, "mid", { rain: 6, pop: 80 }),
  fc("2026-12-07", 8, 11, "mid", { rain: 6, pop: 70 }),
  fc("2026-12-08", 5, 10, "mid", { rain: 6, pop: 60 }),
  fc("2026-12-09", 4, 9, "mid", { pop: 20 }),
  fc("2026-12-10", 2, 7, "fill"),
  fc("2026-12-11", 0, 8, "fill"),
];

test("예보는 기준일 다음 날부터, 예보 범위 밖(fill)에서 끊는다", () => {
  const { forecast } = splitWeather(series, "2026-12-03");
  assert.deepEqual(forecast.map((d) => d.date), ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09"]);
});

test("최근 관측은 기준일까지 7일, 예보 행은 섞지 않는다", () => {
  const { recent } = splitWeather(series, "2026-12-03");
  assert.equal(recent.length, 7);
  assert.equal(recent[0].date, "2026-11-27");
  assert.equal(recent[6].date, "2026-12-03");
  const s = summarizeRecent(recent);
  assert.equal(s.rainSum, 6.3); // 3.3 + 2.8 + 0.2
  assert.equal(s.rainDays, 2); // 0.2mm 는 비 온 날로 세지 않는다
  assert.equal(s.rh, 64.3);
});

test("출처 표시가 없는 옛 산출물은 앞 2일만 단기로 본다", () => {
  const old = series.map((d) => ({ ...d, fc: undefined }));
  const { forecast } = splitWeather(old, "2026-12-03");
  assert.deepEqual(forecast.slice(0, 4).map(sourceOf), ["short", "short", "mid", "mid"]);
  assert.equal(sourceOf(fc("2026-12-04", 0, 10, "mid")), "mid"); // 표시가 있으면 그대로
  assert.equal(sourceOf(fc("2026-12-04", 0, 10, undefined)), "mid"); // 나누기 전의 표시 없는 행은 중기 취급(강수량 숨김)
});

test("산출물이 묵었으면 지난 예보일을 빼고, 날짜 이름은 실제 오늘 기준", () => {
  const next = splitWeather(series, "2026-12-03", "2026-12-04").forecast; // 배치 전 새벽: 기준일이 어제
  assert.equal(next[0].date, "2026-12-04");
  assert.equal(dayLabel(next[0], "2026-12-04"), "오늘");
  assert.equal(dayLabel(next[1], "2026-12-04"), "내일");
  assert.equal(dayLabel(next[2], "2026-12-04"), "모레");
  assert.equal(dayLabel(next[3], "2026-12-04"), "월요일");
  assert.equal(tomorrowLine(next, "2026-12-04"), "오늘 0~10℃ · 비 없음(강수확률 20%)");

  const stale = splitWeather(series, "2026-12-03", "2026-12-06").forecast; // 이틀 넘게 묵음
  assert.deepEqual(stale.map((d) => d.date), ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09"]);
  assert.equal(advice(stale, "2026-12-06")[0], "오늘부터 3일 연속 비 — 잎이 오래 젖는 조건, 비 그친 뒤 방제 점검");
  assert.deepEqual(splitWeather(series, "2026-12-03", "2026-12-20").forecast, []); // 모두 지난 날이면 예보 없음

  assert.equal(splitWeather(series, "2026-12-03", "2026-12-01").forecast[0].date, "2026-12-04"); // 기기 시계가 늦어도 기준일 다음 날부터
  assert.equal(localToday(new Date(2026, 11, 4, 23, 59)), "2026-12-04");
});

test("비 표시: 단기는 강수량, 중기는 추정 강수량을 숨기고 '비'만", () => {
  assert.equal(rainText(fc("2026-12-04", 0, 10, "short", { rain: 5.54 })), "5.5mm");
  assert.equal(rainText(fc("2026-12-06", 8, 13, "mid", { rain: 6 })), "비");
  assert.equal(rainText(fc("2026-12-04", 0, 10, "short", { rain: 0.3 })), "");
});

test("농작업 참고: 서리와 연속 비처럼 규칙에 걸린 것만 순서대로", () => {
  const { forecast } = splitWeather(series, "2026-12-03");
  const a = advice(forecast);
  assert.equal(a[0], "내일부터 2일 최저 -3.5℃ — 서리·동해 가능, 보온과 관수 배관 점검");
  assert.equal(a[a.length - 1], "일요일부터 3일 연속 비 — 잎이 오래 젖는 조건, 비 그친 뒤 방제 점검");
});

test("농작업 참고: 급강하와 폭염, 걸리는 게 없으면 빈 배열", () => {
  const hot = [fc("2026-08-01", 24, 34, "short"), fc("2026-08-02", 25, 35.5, "short"), fc("2026-08-03", 14, 22, "mid")];
  assert.deepEqual(advice(hot), ["월요일 평균기온 30.3→18℃ 급강하", "내일부터 2일 최고 35.5℃ — 한낮 작업을 피하고 관수"]);
  assert.deepEqual(advice([fc("2026-05-01", 10, 20, "short"), fc("2026-05-02", 11, 21, "short")]), []);
  assert.deepEqual(advice([]), []);
});

test("띄엄띄엄 걸린 날은 '부터 N일'이라 하지 않고, 이레 뒤부터는 요일 대신 날짜", () => {
  const days = [fc("2026-12-04", -1, 8, "short"), fc("2026-12-05", 2, 9, "short"), fc("2026-12-06", 3, 9, "mid"), fc("2026-12-07", -2, 7, "mid")];
  assert.equal(advice(days)[0], "내일 등 2일 최저 -2℃ — 서리·동해 가능, 보온과 관수 배관 점검");
  assert.equal(dayLabel(fc("2026-12-09", 0, 5, "mid"), "2026-12-03"), "수요일");
  assert.equal(dayLabel(fc("2026-12-10", 0, 5, "mid"), "2026-12-03"), "12.10."); // 다음 주 같은 요일과 헷갈리지 않게
});

test("강수값이 아예 없으면 0mm·비 없음이라 하지 않는다", () => {
  const dry = [day("2026-12-01", 1, 9, { rain: null }), day("2026-12-02", 2, 8, { rain: null })];
  assert.equal(summarizeRecent(dry).rainSum, null);
  assert.equal(summarizeRecent([...dry, day("2026-12-03", 2, 8, { rain: 0 })]).rainSum, 0);
  assert.equal(tomorrowLine([fc("2026-12-04", 8, 13, "short", { rain: null })]), "내일 8~13℃");
});

test("내일 한 줄: 기온 범위와 비·강수확률, 기온이 없으면 빈 문자열", () => {
  assert.equal(tomorrowLine(splitWeather(series, "2026-12-03").forecast), "내일 0~10℃ · 비 없음(강수확률 20%)");
  assert.equal(tomorrowLine([fc("2026-12-04", 8, 13, "short", { rain: 5.5, pop: 80 })]), "내일 8~13℃ · 비 5.5mm(강수확률 80%)");
  assert.equal(tomorrowLine([fc("2026-12-04", 8, 13, "mid", { rain: 6 })]), "내일 8~13℃ · 비");
  assert.equal(tomorrowLine([fc("2026-12-04", 8, 13, undefined)]), "내일 8~13℃ · 비 없음");
  assert.equal(tomorrowLine([fc("2026-12-04", 8, 13, undefined, { rain: 5.5 })]), "내일 8~13℃ · 비"); // 출처를 모르면 강수량을 쓰지 않는다
  assert.equal(tomorrowLine([day("2026-12-04", null, null)]), "");
  assert.equal(tomorrowLine([]), "");
});
