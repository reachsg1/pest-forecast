// node --test lib/weatherRules.test.ts  (Node 22.6+ 타입 제거 내장, 추가 설치 없음)
import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, weatherPlan, type WxDay } from "./weatherRules.ts";

const farm = { name: "뒷밭 사과원", crop: "apple", lat: 36.5, lon: 127.5, spot_code: "S1", weather: true };
const day = (date: string, tmin: number | null, tmax: number | null, rain: number | null = 0, rh: number | null = 60): WxDay => ({ date, tmin, tmax, rain, rh });
// 기준일(배치 발행일) 12-03 → 내일 12-04, 그 뒤 12-05·12-06
const wx = {
  S1: [day("2026-12-03", 3.2, 12.9, 2.8, 69.4), day("2026-12-04", 0.2, 10.4, 0.0, 79.4), day("2026-12-05", -3.5, 7.6, 0.0, 60), day("2026-12-06", 8.0, 13.0, 6.0, 60)],
};

test("날씨 알림을 켠 농장은 내일 예보 한 줄을 받고, 보낸 날을 기록한다", () => {
  const r = weatherPlan([farm], wx, {}, "2026-12-03");
  assert.equal(r.alerts.length, 1);
  assert.equal(r.alerts[0].title, "뒷밭 사과원 내일 날씨 · 12.4.");
  assert.equal(r.alerts[0].body, "최저 0° 최고 10°, 강수 없음, 습도 79%. 이후 12.5. -4~8° · 12.6. 8~13° 강수 6mm");
  assert.equal(r.alerts[0].tag, "wx:S1");
  assert.deepEqual(r.sent, { S1: "2026-12-03" });
});

test("끈 농장(weather 없음·false)은 보내지 않는다", () => {
  const off = weatherPlan([{ ...farm, weather: false }, { ...farm, name: "앞밭", weather: undefined }], wx, {}, "2026-12-03");
  assert.equal(off.alerts.length, 0);
  assert.deepEqual(off.sent, {});
});

test("같은 날 다시 실행하면 보내지 않고(멱등), 다음 날에는 다시 보낸다", () => {
  const first = weatherPlan([farm], wx, {}, "2026-12-03");
  const again = weatherPlan([farm], wx, first.sent, "2026-12-03");
  assert.equal(again.alerts.length, 0);
  assert.deepEqual(again.sent, { S1: "2026-12-03" });
  const next = weatherPlan([farm], { S1: [...wx.S1, day("2026-12-07", 1, 9)] }, first.sent, "2026-12-04");
  assert.equal(next.alerts.length, 1);
  assert.equal(next.alerts[0].title, "뒷밭 사과원 내일 날씨 · 12.5.");
  assert.deepEqual(next.sent, { S1: "2026-12-04" });
});

test("내일 예보가 없거나 기온이 비어 있으면 보내지 않고 기록도 남기지 않는다", () => {
  const none = weatherPlan([farm], { S1: [day("2026-12-03", 3, 12)] }, {}, "2026-12-03");
  assert.equal(none.alerts.length, 0);
  assert.deepEqual(none.sent, {});
  const blank = weatherPlan([farm], { S1: [day("2026-12-04", null, 10)] }, {}, "2026-12-03");
  assert.equal(blank.alerts.length, 0);
  const missingSpot = weatherPlan([farm], {}, {}, "2026-12-03");
  assert.equal(missingSpot.alerts.length, 0);
});

test("같은 관측지점의 농장은 한 알림으로 합치고, 이후 날이 없으면 덧붙이지 않는다", () => {
  const two = [farm, { ...farm, name: "앞밭 고추", crop: "pepper" }];
  const r = weatherPlan(two, { S1: [day("2026-12-04", 0.2, 10.4, 12.3, null)] }, {}, "2026-12-03");
  assert.equal(r.alerts.length, 1);
  assert.equal(r.alerts[0].title, "뒷밭 사과원·앞밭 고추 내일 날씨 · 12.4.");
  assert.equal(r.alerts[0].body, "최저 0° 최고 10°, 강수 12mm.");
  assert.equal(r.alerts[0].farms.length, 2);
});

test("구독에서 빠졌거나 끈 지점의 보낸 기록은 정리한다", () => {
  const stale = { S1: "2026-12-02", S9: "2026-12-02" };
  const r = weatherPlan([{ ...farm, weather: false }], wx, stale, "2026-12-03");
  assert.deepEqual(r.sent, {});
});

test("addDays 는 월·연을 넘어가도 ISO 날짜를 돌려준다", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-02-28", 2), "2026-03-02");
});
