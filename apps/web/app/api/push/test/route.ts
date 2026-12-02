import { NextResponse } from "next/server";
import * as webpush from "web-push";
import { isAdminRequest } from "@/lib/data";
import { getSub, pushEnabled, subId, vapid } from "@/lib/push";

/**
 * 관리자 전용 시험 발송: POST { endpoint } → 그 기기(이미 /api/push/subscribe 로 구독된 것)에 시험 알림 하나를 보낸다.
 * 등급 판정·마지막 알림 상태와 무관하며 저장하는 것도 없다. 수신·소리·클릭 동작을 운영 환경에서 확인하는 용도.
 */
export async function POST(req: Request) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "관리자만 쓸 수 있어요" }, { status: 403 });
  if (!pushEnabled()) return NextResponse.json({ error: "알림 설정이 아직 켜지지 않았어요" }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { endpoint?: unknown };
  const endpoint = typeof body.endpoint === "string" && body.endpoint.startsWith("https://") ? body.endpoint : "";
  if (!endpoint) return NextResponse.json({ error: "endpoint 가 필요해요" }, { status: 400 });
  const sub = await getSub(await subId(endpoint));
  if (!sub) return NextResponse.json({ error: "이 기기는 아직 구독되어 있지 않아요. 알림을 켠 뒤 다시 눌러 주세요." }, { status: 404 });

  const v = vapid()!;
  webpush.setVapidDetails(v.subject, v.publicKey, v.privateKey);
  const now = new Date(Date.now() + 9 * 3600_000);
  const hhmm = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`;
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: sub.keys },
      JSON.stringify({ title: "시험 알림 · 병해충 발생 예측", body: `${hhmm}에 보낸 시험 알림이에요. 실제 알림은 등록한 농장의 위험도가 주의보 이상으로 올라간 날 아침에 와요.`, tag: "pest-forecast-test", url: "/farm" }),
      { TTL: 600, urgency: "high", timeout: 10_000 },
    );
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode ?? 0;
    // 구독 endpoint·키는 오류 메시지에 넣지 않는다
    return NextResponse.json({ error: status === 404 || status === 410 ? "브라우저가 구독을 해지했어요. 알림을 껐다가 다시 켜 주세요." : `푸시 서버가 거부했어요(HTTP ${status || "응답 없음"})`, status }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
