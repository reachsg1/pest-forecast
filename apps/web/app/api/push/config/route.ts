import { NextResponse } from "next/server";
import { kvReady } from "@/lib/kv";
import { isAdminRequest } from "@/lib/data";
import { pushEnabled, vapid } from "@/lib/push";

/** GET /api/push/config → 알림 기능 사용 가능 여부와 VAPID 공개키(브라우저 구독용). 비밀값은 내려가지 않는다.
 *  관리자에게는 꺼진 원인(저장소·VAPID 중 무엇이 빠졌는지)을 setup 으로 알려 준다 — 값은 보여 주지 않는다. */
export async function GET() {
  const enabled = pushEnabled();
  const body: Record<string, unknown> = { enabled, publicKey: enabled ? vapid()?.publicKey : null };
  if (await isAdminRequest()) {
    const e = process.env;
    body.admin = true; // 내 농장 화면에 시험 발송 버튼을 보여 준다(/api/push/test)
    body.setup = {
      store: kvReady(),
      store_env: e.KV_REST_API_URL && e.KV_REST_API_TOKEN ? "KV_REST_API_*" : e.REDIS_URL ? "REDIS_URL" : e.KV_URL ? "KV_URL" : null,
      vapid_public: !!e.VAPID_PUBLIC_KEY?.trim(),
      vapid_private: !!e.VAPID_PRIVATE_KEY?.trim(),
      vapid_subject_mailto: (e.VAPID_SUBJECT?.trim() ?? "").startsWith("mailto:"),
    };
  }
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
