import { NextResponse } from "next/server";
import * as webpush from "web-push";
import { getPests, getSpotFile, getSummary } from "@/lib/data";
import { safeEqual } from "@/lib/auth";
import { getLast, listSubs, pushEnabled, removeSub, saveLast, vapid, type PushSub } from "@/lib/push";
import { plan, type PestLite, type Point } from "@/lib/pushRules";
import { weatherPlan, type WxDay } from "@/lib/weatherRules";

/**
 * 농장 알림 발송. 배치 커밋 → Vercel 재배포 뒤 GitHub Actions(daily.yml)가 부르고, vercel.json 의 예비 크론도 하루 한 번 부른다.
 *   GET|POST /api/cron/notify   Authorization: Bearer $CRON_SECRET  (Vercel Cron 은 이 헤더를 자동으로 붙인다)
 * 배포된 summary.json 의 issued_date 가 오늘(KST)보다 오래되면 stale 로 응답하고 보내지 않는다(Actions 가 잠시 뒤 다시 부름).
 * 두 종류를 한 배치에서 보낸다(합치지 않고 tag 를 달리해 각각):
 *   - 위험도 알림  lib/pushRules.plan     — 주의보 이상으로 올라간 농장·병해충(tag "<spot>:<crop>:<pest>")
 *   - 날씨 알림    lib/weatherRules.plan  — 날씨 알림을 켠 농장의 다음 날 예보 한 줄, 하루 한 번(tag "wx:<spot>")
 * 둘 다 같은 날 여러 번 불려도 중복 발송이 없다. 구독 endpoint·키는 로그에 남기지 않는다.
 */
export const maxDuration = 60;
const CONCURRENCY = 20;
const SEND_TIMEOUT_MS = 10_000;
const MAX_FAILS = 5; // 연속 실패(키 불량·응답 없음 등)가 이만큼 쌓이면 구독을 지운다
type Series = Record<string, Record<string, Point[]> | undefined>;
type Weather = Record<string, WxDay[] | undefined>;
type Item = { payload: Record<string, unknown>; undo: () => void }; // undo: 보내지 못했을 때 '보냈다' 기록을 되돌린다

const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  return secret !== "" && safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`);
}

async function sendOne(sub: PushSub, payload: Record<string, unknown>): Promise<{ ok: true } | { ok: false; code?: number }> {
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), { TTL: 12 * 3600, urgency: "normal", timeout: SEND_TIMEOUT_MS });
    return { ok: true };
  } catch (e) {
    return { ok: false, code: (e as { statusCode?: number }).statusCode };
  }
}

async function deliver(sub: PushSub, series: Series, weather: Weather, pests: PestLite[], today: string): Promise<{ sent: number; gone: boolean }> {
  const prev = await getLast(sub.id);
  const risk = plan(sub.farms, pests, series, prev.last, today);
  const wx = weatherPlan(sub.farms, weather, prev.weather, today);
  const items: Item[] = [
    ...risk.alerts.map((a) => ({
      payload: { title: a.title, body: a.body, tag: a.key, url: "/farm", pest_id: a.pest.pest_id, grade: a.grade },
      undo: () => delete risk.last[a.key],
    })),
    ...wx.alerts.map((w) => ({ payload: { title: w.title, body: w.body, tag: w.tag, url: "/farm", kind: "weather", date: w.date }, undo: () => delete wx.sent[w.spot_code] })),
  ];
  let sent = 0;
  let fails = prev.fails;
  let gone = false;
  for (const it of items) {
    const r = await sendOne(sub, it.payload);
    if (r.ok) {
      sent++;
      fails = 0;
      continue;
    }
    // 404·410 = 브라우저가 구독을 해지함. 그 밖의 실패(키 불량·응답 없음)는 다음 실행에 다시 시도하되 연속 MAX_FAILS 번이면 지운다
    fails += 1;
    if (r.code === 404 || r.code === 410 || fails >= MAX_FAILS) {
      gone = true;
      break;
    }
    it.undo();
  }
  const next = { last: risk.last, weather: wx.sent, fails };
  if (gone) await removeSub(sub.id);
  else if (JSON.stringify(next) !== JSON.stringify(prev)) await saveLast(sub.id, next);
  return { sent, gone };
}

async function run(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!pushEnabled()) return NextResponse.json({ ok: false, reason: "push disabled" }, { status: 503 });
  const v = vapid()!;
  webpush.setVapidDetails(v.subject, v.publicKey, v.privateKey);

  const today = kstToday();
  const issued = (await getSummary())?.issued_date ?? "";
  if (issued < today) return NextResponse.json({ ok: true, stale: true, issued_date: issued, today, sent: 0 });

  const subs = await listSubs();
  const codes = Array.from(new Set(subs.flatMap((s) => s.farms.map((f) => f.spot_code))));
  const files = await Promise.all(codes.map((c) => getSpotFile(c)));
  const series: Series = Object.fromEntries(codes.map((c, i) => [c, files[i]?.series]));
  const weather: Weather = Object.fromEntries(codes.map((c, i) => [c, files[i]?.weather]));
  const pests: PestLite[] = (await getPests()).map((p) => ({ pest_id: p.pest_id, name_ko: p.name_ko, crop: p.crop, crop_ko: p.crop_ko }));

  let sent = 0;
  let removed = 0;
  let failed = 0;
  for (let i = 0; i < subs.length; i += CONCURRENCY) {
    const batch = await Promise.allSettled(subs.slice(i, i + CONCURRENCY).map((s) => deliver(s, series, weather, pests, today)));
    for (const r of batch) {
      if (r.status === "rejected") failed++;
      else {
        sent += r.value.sent;
        if (r.value.gone) removed++;
      }
    }
  }
  return NextResponse.json({ ok: true, stale: false, issued_date: issued, subscriptions: subs.length, sent, removed, failed });
}

export const GET = run;
export const POST = run;
