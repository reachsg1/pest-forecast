"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import ShareButton from "./ShareButton";
import { Icon } from "./ui";
import { loadFarms, type Farm } from "@/lib/farms";
import { fmtDate } from "@/lib/format";
import { gradeOf, gradeRank } from "@/lib/grades";
import { advice, dayLabel, dow, isNearName, isWet, localToday, splitWeather } from "@/lib/weather";
import type { Grade, SpotFile } from "@/lib/types";

/**
 * 휴대폰 폭의 초기 화면: 위험도를 바로 펼치지 않고 메뉴를 고르게 한다(데스크톱 홈은 app/page.tsx 의 히어로 그대로).
 * 맨 위 한 줄만 오늘 상태를 알려 준다 — 등록한 농장이 있으면 내 농장 기준, 없으면 전국 요약(서버가 넘긴 문장).
 */
type PestLite = { pest_id: string; crop: string };
type Props = { pests: PestLite[]; issued: string; title: string; sub: string; shareText: string };

const MENU = [
  { href: "/map", icon: "map", label: "위험도 지도", desc: "지역별 오늘 위험", tone: "bg-brand-50 text-brand-600" },
  { href: "/farm", icon: "farm", label: "내 농장", desc: "농장별 위험도·알림", tone: "bg-brand-50 text-brand-600" },
  { href: "/weather", icon: "cloud", label: "날씨", desc: "내 농장 10일 예보", tone: "bg-sky-50 text-sky-600" },
  { href: "/pests", icon: "bug", label: "병해충·방제", desc: "증상·방제 요령·농약", tone: "bg-brand-50 text-brand-600" },
  { href: "/survey", icon: "chart", label: "과거 발생 현황", desc: "연도별 실제 예찰", tone: "bg-slate-100 text-slate-600" },
  { href: "/replay", icon: "trend", label: "예측과 실제", desc: "예측이 맞은 정도", tone: "bg-slate-100 text-slate-600" },
] as const;
const ALERT_RANK = gradeRank("주의보");
const WX_DAYS = 5; // 히어로에 보여 줄 예보 일수

/** 농장 작물의 병해충 중 오늘 가장 높은 등급(모두 '해당 없음'이면 null) */
function farmGrade(file: SpotFile | null | undefined, crop: string, pests: PestLite[]): Grade | null {
  if (!file) return null;
  let best: Grade | null = null;
  for (const p of pests) {
    if (p.crop !== crop) continue;
    const today = (file.series[p.pest_id] ?? []).find((x) => x.offset === 0);
    if (today?.index == null) continue;
    const g = gradeOf(today.index);
    if (gradeRank(g) > gradeRank(best)) best = g;
  }
  return best;
}

export default function MobileHome({ pests, issued, title, sub, shareText }: Props) {
  const [farms, setFarms] = useState<Farm[]>([]);
  const [files, setFiles] = useState<Record<string, SpotFile | null>>({}); // null = 불러오지 못함

  // 이 화면은 휴대폰 폭에서만 보인다(md:hidden) — 넓은 화면에서는 농장·지점 파일을 읽지 않는다
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const q = window.matchMedia?.("(max-width: 767px)");
    if (!q) return setNarrow(true);
    const sync = () => setNarrow(q.matches);
    sync();
    q.addEventListener("change", sync);
    return () => q.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (narrow) setFarms(loadFarms());
  }, [narrow]);

  useEffect(() => {
    let alive = true;
    for (const code of new Set(farms.map((f) => f.spot_code))) {
      fetch(`/data/spot/${encodeURIComponent(code)}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then((j: SpotFile | null) => alive && setFiles((prev) => ({ ...prev, [code]: j })));
    }
    return () => {
      alive = false;
    };
  }, [farms]);

  const view = useMemo(() => {
    if (farms.length === 0) return { headline: title, line: sub, alertFarms: 0 };
    if (!farms.every((f) => f.spot_code in files)) return { headline: "내 농장을 확인하는 중…", line: "", alertFarms: 0 };
    if (farms.every((f) => files[f.spot_code] == null)) return { headline: "내 농장 자료를 불러오지 못했어요", line: "잠시 뒤 다시 열어 주세요.", alertFarms: 0 };
    const grades = farms.map((f) => farmGrade(files[f.spot_code], f.crop, pests));
    const active = grades.filter((g): g is Grade => g != null); // 재배 시기인 농장만(해당 없음은 등급이 아니다)
    const alertFarms = active.filter((g) => gradeRank(g) >= ALERT_RANK).length;
    const headline =
      active.length === 0
        ? "지금은 내 농장 작물의 재배 시기가 아니에요"
        : alertFarms > 0
          ? `오늘 내 농장 ${alertFarms}곳 주의보 이상`
          : !active.every((g) => g === "정상")
            ? "오늘 내 농장에 주의보 이상은 없어요"
            : active.length === farms.length
              ? `오늘 내 농장 ${farms.length}곳 모두 정상`
              : `오늘 재배 중인 내 농장 ${active.length}곳 모두 정상`;
    return { headline, line: "", alertFarms };
  }, [farms, files, pests, title, sub]);

  // 첫 농장의 날씨: 닷새 치 최고·최저와 비 오는 날, 농작업 참고 한 줄(날짜 이름은 실제 오늘 기준 — lib/weather)
  const wx = useMemo(() => {
    const first = farms[0] ? files[farms[0].spot_code] : null;
    if (!first) return null;
    const today = localToday();
    const fc = splitWeather(first.weather, first.issued_date, today).forecast;
    const days = fc.filter((d) => d.tmax != null && d.tmin != null).slice(0, WX_DAYS);
    return days.length > 0 ? { today, days, tip: advice(fc, today)[0] ?? "" } : null;
  }, [farms, files]);

  return (
    <div className="space-y-3 md:hidden">
      <section className="hero-dark" aria-labelledby="m-today">
        <div className="relative px-5 py-4">
          <p className="text-xs text-white/65">
            <span className="num">기준일 {fmtDate(issued)}</span> {dow(issued)}요일{farms[0] && ` · ${farms[0].name}`}
          </p>
          <h1 id="m-today" className="mt-1 text-lg font-bold leading-snug tracking-tight">
            {view.headline}
          </h1>
          {view.line && <p className="mt-1.5 text-[13px] leading-relaxed text-white/80">{view.line}</p>}
          {wx && (
            <Link href="/weather" className="mt-3 block rounded-2xl border border-white/10 bg-white/[0.07] px-1.5 pb-2 pt-2.5 active:bg-white/[0.12]">
              <span className="sr-only">{farms[0]?.name} 날씨 자세히 보기. </span>
              <ol className="grid" style={{ gridTemplateColumns: `repeat(${wx.days.length}, minmax(0, 1fr))` }}>
                {wx.days.map((d) => {
                  const name = dayLabel(d, wx.today);
                  const wet = isWet(d);
                  return (
                    <li key={d.date} className="flex flex-col items-center gap-0.5 text-center">
                      <span className="sr-only">
                        {name} 최고 {Math.round(d.tmax!)}도 최저 {Math.round(d.tmin!)}도{d.rain == null ? "" : wet ? ", 비" : ", 비 없음"}.
                      </span>
                      <span aria-hidden="true" className="text-[11px] text-white/65">
                        {isNearName(name) ? name : dow(d.date)}
                      </span>
                      <span aria-hidden="true" className="grid h-4 place-items-center">
                        {wet ? <Icon name="rain" className="h-4 w-4 text-sky-200" /> : <span className="h-1 w-1 rounded-full bg-white/30" />}
                      </span>
                      <b aria-hidden="true" className="num text-sm font-semibold">
                        {Math.round(d.tmax!)}°
                      </b>
                      <span aria-hidden="true" className="num text-[11px] text-white/60">
                        {Math.round(d.tmin!)}°
                      </span>
                    </li>
                  );
                })}
              </ol>
              {wx.tip && <p className="mt-2 border-t border-white/10 px-2 pt-2 text-xs leading-relaxed text-amber-100">{wx.tip}</p>}
            </Link>
          )}
        </div>
      </section>

      <nav aria-label="메뉴">
        <ul className="grid grid-cols-2 gap-2.5">
          {MENU.map((m) => (
            <li key={m.href}>
              <Link href={m.href} className="card card-hover relative flex h-full items-center gap-3 px-3.5 py-4">
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${m.tone}`}>
                  <Icon name={m.icon} className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <b className="block truncate text-sm font-semibold text-slate-900">{m.label}</b>
                  <span className="block truncate text-[11px] text-slate-500">{m.desc}</span>
                </span>
                {m.href === "/farm" && view.alertFarms > 0 && (
                  <span className="num absolute right-2.5 top-2.5 grid h-5 min-w-5 place-items-center rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-slate-900">
                    <span className="sr-only">주의보 이상 </span>
                    {view.alertFarms}
                    <span className="sr-only">곳</span>
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex gap-2.5">
        <Link href="/farm" className="btn-secondary flex-1">
          <Icon name="bell" /> 알림 설정
        </Link>
        <ShareButton text={shareText} className="btn-secondary flex-1" />
      </div>
    </div>
  );
}
