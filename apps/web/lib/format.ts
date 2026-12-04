/**
 * 화면 날짜 표기: 점 형식(2026.11.11. / 9.30.). 데이터·API는 ISO(YYYY-MM-DD)를 그대로 쓰고 표시할 때만 바꾼다.
 */

/** "2026-11-11" → "2026.11.11." */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "-";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[1]}.${Number(m[2])}.${Number(m[3])}.` : iso;
}

/** "2026-09-30" 또는 "09-30" → "9.30." */
export function fmtMD(s: string | null | undefined): string {
  if (!s) return "-";
  const m = /(?:\d{4}-)?(\d{2})-(\d{2})$/.exec(s);
  return m ? `${Number(m[1])}.${Number(m[2])}.` : s;
}

/** "2026-11-11T15:49:49" → "2026.11.11. 15:49" */
export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  const [d, t = ""] = iso.split("T");
  return `${fmtDate(d)}${t ? ` ${t.slice(0, 5)}` : ""}`;
}

/**
 * 예찰 조사 단위("피해과율(%)", "트랩마리수(마리)" — pipeline/survey_trend.ITEMS)에서 값 뒤에 붙일 표시("%", "마리").
 * 단위가 없거나 괄호가 없으면 빈 문자열(모르는 값에 %를 붙이지 않는다).
 */
export function unitMark(unit: string | null | undefined): string {
  const m = /\(([^()]+)\)\s*$/.exec(unit ?? "");
  return m ? m[1] : "";
}

/** 단위 필드가 없는 옛 발행 자료(2026.12.04. 이전)에 쓸 기본값 — 그때 예찰 항목은 모두 비율(%)이었다 */
export const LEGACY_UNIT = "조사값(%)";

/** 같은 단위에서 이름만("피해과율", "트랩마리수"). 없으면 "조사값" */
export function unitName(unit: string | null | undefined): string {
  return (unit ?? "").replace(/\([^()]*\)\s*$/, "").trim() || "조사값";
}

/**
 * 작물명을 이미 보여 주는 자리에서 쓸 병해충 짧은 이름: 맨 앞의 "작물 "만 뗀다("벼 잎도열병" → "잎도열병").
 * 이름 안에 든 작물 글자("벼멸구", "세균벼알마름병")는 건드리지 않는다.
 */
export function pestShortName(cropKo: string, nameKo: string): string {
  return cropKo && nameKo.startsWith(`${cropKo} `) ? nameKo.slice(cropKo.length).trim() || nameKo : nameKo;
}

/** 문장 안의 MM-DD·YYYY-MM-DD 를 모두 점 형식으로("05-01~10-31" → "5.1.~10.31.") */
export function fmtDatesIn(text: string): string {
  return text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, y, m, d) => `${y}.${Number(m)}.${Number(d)}.`).replace(/\b(\d{2})-(\d{2})\b/g, (_, m, d) => `${Number(m)}.${Number(d)}.`);
}
