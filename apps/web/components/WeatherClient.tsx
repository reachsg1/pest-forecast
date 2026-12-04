"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "./ui";
import { loadFarms, nearestSpot, type Farm } from "@/lib/farms";
import { fmtDate, fmtMD } from "@/lib/format";
import { advice, dayLabel, dow, isNearName, isWet, localToday, rainText, rnd, sourceOf, splitWeather, summarizeRecent, type Wx } from "@/lib/weather";
import type { Spot, SpotFile } from "@/lib/types";

/**
 * 날씨 메뉴: 등록한 내 농장(없으면 지역 검색·내 위치)에서 가장 가까운 관측지점의 예보와 최근 관측.
 * 발행 산출물(spot/<code>.json)만 읽는다. 위치·농장 목록은 이 기기에서만 쓰고 서버로 보내지 않는다.
 */
export type SpotLite = Pick<Spot, "spot_code" | "name" | "lat" | "lon" | "sigungu">;
type Sel = { kind: "farm"; id: string } | { kind: "spot"; code: string; km: number | null };

const MAX_MATCHES = 8;
const FROST_C = 0;
const chip = (on: boolean) =>
  `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm transition ${on ? "border-white bg-white font-semibold text-brand-700" : "border-white/20 bg-white/10 text-white/85 hover:bg-white/20"}`;
/** 정수 반올림(음수는 절대값 기준: -3.5 → -4) */
const int = (x: number) => Math.sign(x) * Math.round(Math.abs(x)) || 0;

export default function WeatherClient({ spots }: { spots: SpotLite[] }) {
  const [farms, setFarms] = useState<Farm[] | null>(null); // null = 아직 읽기 전
  const [sel, setSel] = useState<Sel | null>(null);
  const [file, setFile] = useState<SpotFile | null>(null);
  const [failed, setFailed] = useState(false);
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const list = loadFarms();
    setFarms(list);
    if (list[0]) setSel({ kind: "farm", id: list[0].id });
    else setSearching(true);
  }, []);

  const farm = sel?.kind === "farm" ? (farms?.find((f) => f.id === sel.id) ?? null) : null;
  const code = sel?.kind === "farm" ? farm?.spot_code : sel?.code;
  const km = sel?.kind === "farm" ? (farm?.distance_km ?? null) : (sel?.km ?? null);

  useEffect(() => {
    if (!code) return;
    let alive = true;
    setFile(null);
    setFailed(false);
    fetch(`/data/spot/${encodeURIComponent(code)}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: SpotFile) => alive && setFile(j))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [code]);

  const matches = useMemo(() => {
    const k = q.trim();
    return k ? spots.filter((s) => `${s.name} ${s.sigungu}`.includes(k)).slice(0, MAX_MATCHES) : [];
  }, [q, spots]);

  const pick = (s: SpotLite, dist: number | null) => {
    setSel({ kind: "spot", code: s.spot_code, km: dist });
    setSearching(false);
    setQ("");
    setMsg("");
  };

  const locate = () => {
    if (!navigator.geolocation) return setMsg("이 브라우저는 위치를 지원하지 않아요. 지역 이름으로 찾아 주세요.");
    setMsg("위치를 찾는 중…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const n = nearestSpot(spots, pos.coords.latitude, pos.coords.longitude);
        if (!n) return setMsg("가까운 관측지점을 찾지 못했어요.");
        pick(n.spot, Math.round(n.km * 10) / 10);
      },
      () => setMsg("위치 권한이 없어서 찾지 못했어요. 지역 이름으로 찾아 주세요."),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  };

  // 날짜 이름은 실제 오늘 기준(산출물이 묵었으면 지난 예보일은 빠진다). file 은 브라우저에서만 생기므로 서버 렌더와 어긋나지 않는다
  const today = useMemo(() => localToday(), [file]); // eslint-disable-line react-hooks/exhaustive-deps
  const { forecast, recent } = useMemo(() => (file ? splitWeather(file.weather, file.issued_date, today) : { forecast: [], recent: [] }), [file, today]);
  const tips = useMemo(() => advice(forecast, today), [forecast, today]);
  const rec = useMemo(() => summarizeRecent(recent), [recent]);
  const t = forecast[0];
  const tShort = t ? sourceOf(t) === "short" : false;
  const spotName = sel?.kind === "spot" ? (spots.find((s) => s.spot_code === sel.code)?.name ?? sel.code) : null;

  return (
    <div className="space-y-5">
      <section className="hero-dark" aria-labelledby="wx-title">
        <div className="relative px-5 py-5 sm:px-8 sm:py-6">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 id="wx-title" className="text-xl font-bold tracking-tight sm:text-2xl">
              날씨
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-emerald-100">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              기상청 단기·중기예보
            </span>
          </div>

          <div className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="장소 선택">
            {(farms ?? []).map((f) => {
              const on = sel?.kind === "farm" && sel.id === f.id;
              return (
                <button key={f.id} type="button" aria-pressed={on} onClick={() => setSel({ kind: "farm", id: f.id })} className={chip(on)}>
                  <Icon name="farm" className="h-3.5 w-3.5" />
                  {f.name}
                </button>
              );
            })}
            {spotName && (
              <span aria-current="true" className={chip(true)}>
                <Icon name="location" className="h-3.5 w-3.5" />
                {spotName}
              </span>
            )}
            <button type="button" aria-expanded={searching} aria-controls={searching ? "wx-search" : undefined} onClick={() => setSearching((v) => !v)} className={chip(false)}>
              <Icon name="search" className="h-3.5 w-3.5" />
              지역 검색
            </button>
          </div>

          {searching && (
            <div id="wx-search" className="mt-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3">
              <div className="flex flex-wrap gap-2">
                <label className="sr-only" htmlFor="wx-q">
                  시군·읍면 이름
                </label>
                <input id="wx-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="시군·읍면 이름(예: 안동, 청송)" className="field-glass min-w-0 flex-1" autoComplete="off" />
                <button type="button" onClick={locate} className="btn-glass px-3 py-1.5 text-sm">
                  <Icon name="location" /> 내 위치
                </button>
              </div>
              {matches.length > 0 && (
                <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                  {matches.map((s) => (
                    <li key={s.spot_code}>
                      <button type="button" onClick={() => pick(s, null)} className="flex w-full items-baseline justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-white/10">
                        <span className="truncate font-medium">{s.name}</span>
                        <span className="truncate text-xs text-white/50">{s.sigungu.split(" ").slice(0, 2).join(" ")}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-white/55" role="status">
                {msg || (q.trim() && matches.length === 0 ? "찾는 이름의 관측지점이 없어요. 시군 이름으로 다시 찾아 주세요." : "가장 가까운 농업기상 관측지점의 날씨를 보여 드려요. 위치는 이 기기에서만 써요.")}
              </p>
            </div>
          )}

          {farms !== null && !sel && !searching && <p className="mt-5 text-sm text-white/70">지역을 고르면 날씨를 보여 드려요.</p>}
          {sel && !file && !failed && (
            <div className="mt-5 h-24 animate-pulse rounded-2xl bg-white/10" role="status">
              <span className="sr-only">날씨를 불러오는 중</span>
            </div>
          )}
          {failed && (
            <p className="mt-5 text-sm text-amber-200" role="alert">
              날씨 자료를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.
            </p>
          )}

          {file && (!t || t.tmax == null || t.tmin == null) && <p className="mt-5 text-sm text-white/70">이 지점은 지금 예보 자료가 없어요.</p>}

          {file && t && t.tmax != null && t.tmin != null && (
            <div className="mt-5 grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end sm:gap-8">
              <div>
                <p className="text-xs font-medium text-emerald-200">
                  {isNearName(dayLabel(t, today)) ? `${dayLabel(t, today)} · ` : ""}<span className="num">{fmtMD(t.date)}</span> {dow(t.date)}요일
                </p>
                <p className="num mt-1.5 text-5xl font-bold leading-none tracking-tight">
                  {rnd(t.tmax)}°<span className="ml-2 text-xl font-medium text-white/60">/ {rnd(t.tmin)}°</span>
                </p>
                <p className="mt-2 text-xs text-white/60">
                  {file.spot.name} 관측지점{km != null && <span className="num"> · {km} km</span>}
                </p>
              </div>
              <dl className="grid grid-cols-4 gap-1.5 sm:max-w-md sm:gap-2">
                {[
                  { k: "강수", v: t.rain == null ? "–" : isWet(t) ? (tShort ? `${rnd(t.rain)}` : "비") : "없음", u: isWet(t) && tShort ? "mm" : "" },
                  { k: "강수확률", v: t.pop != null ? `${Math.round(t.pop)}` : "–", u: t.pop != null ? "%" : "" },
                  { k: "습도", v: tShort && t.rh != null ? `${Math.round(t.rh)}` : "–", u: tShort && t.rh != null ? "%" : "" },
                  { k: "잎젖음(추정)", v: tShort && t.lwd_hours != null ? `${rnd(t.lwd_hours)}` : "–", u: tShort && t.lwd_hours != null ? "h" : "" },
                ].map((x) => (
                  <div key={x.k} className="rounded-xl border border-white/10 bg-white/[0.08] px-2 py-2 text-center">
                    <dt className="truncate text-[10px] text-white/60 sm:text-[11px]">{x.k}</dt>
                    <dd className="num mt-0.5 text-sm font-bold sm:text-base">
                      {x.v}
                      {x.u && <span className="ml-0.5 text-[10px] font-medium text-white/60">{x.u}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </section>

      {file && (forecast.length > 0 || recent.length > 0) && (
        <div className={`grid items-start gap-5 ${forecast.length > 0 ? "lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" : ""}`}>
          {/* 예보가 모두 지난 날이어도(배치가 여러 날 멈춤) 최근 관측은 보여 준다 */}
          {forecast.length > 0 && (
          <section className="card card-pad" aria-labelledby="wx-fc">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="wx-fc" className="section-title">
                {forecast.length}일 예보
              </h2>
              <span className="num text-xs text-slate-400">기준일 {fmtDate(file.issued_date)}</span>
            </div>
            <ForecastStrip days={forecast} today={today} />
            <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
              점선 왼쪽은 단기예보(강수량 포함), 오른쪽은 중기예보로 최고·최저기온과 비 오는 날, 강수확률만 예보값이에요. 관측지점 기준이라 농장과 차이가 있을 수 있어요.
            </p>
          </section>
          )}

          <div className="space-y-5">
            {recent.length > 0 && (
              <section className="card card-pad" aria-labelledby="wx-recent">
                <h2 id="wx-recent" className="section-title">
                  최근 {recent.length}일 관측
                </h2>
                <dl className="mt-3 grid grid-cols-2 gap-2">
                  {[
                    { k: "강우", v: rec.rainSum != null ? `${rec.rainSum}` : "–", u: "mm", sub: rec.rainSum != null ? `${rec.rainDays}일` : "" },
                    { k: "평균기온", v: rec.tavg != null ? `${rec.tavg}` : "–", u: "℃" },
                    { k: "평균습도", v: rec.rh != null ? `${Math.round(rec.rh)}` : "–", u: "%" },
                    { k: "잎젖음(추정)", v: rec.lwd != null ? `${rec.lwd}` : "–", u: "h/일" },
                  ].map((x) => (
                    <div key={x.k} className="rounded-xl border border-slate-100 px-3 py-2">
                      <dt className="text-[11px] text-slate-400">{x.k}</dt>
                      <dd className="num mt-0.5 font-semibold text-slate-900">
                        {x.v}
                        <span className="ml-0.5 text-xs font-normal text-slate-400">{x.u}</span>
                        {x.sub && <span className="ml-1 text-xs font-normal text-slate-400">· {x.sub}</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {forecast.length > 0 && (
            <section className="card card-pad" aria-labelledby="wx-tips">
              <h2 id="wx-tips" className="section-title">
                농작업 참고
              </h2>
              {tips.length > 0 ? (
                <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-700">
                  {tips.map((x) => (
                    <li key={x} className="flex gap-2">
                      <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
                      <span>{x}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate-500">예보 기간에 서리·급강하·폭염·연속 비 안내는 없어요.</p>
              )}
              <p className="mt-3 text-[11px] text-slate-400">예보 기온과 비 오는 날에서 규칙으로 뽑은 참고 문장이에요.</p>
            </section>
            )}

            <Link href="/farm" className="card card-hover flex items-center justify-between gap-3 px-5 py-4 text-sm">
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
                  <Icon name="bell" />
                </span>
                <span className="min-w-0">
                  <b className="block font-semibold text-slate-900">매일 아침 날씨 알림</b>
                  <span className="block truncate text-xs text-slate-500">내 농장에서 농장별로 켤 수 있어요</span>
                </span>
              </span>
              <Icon name="arrow" className="h-4 w-4 shrink-0 text-slate-400" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

/** 가로 띠: 날짜별 최고~최저를 세로 막대로. 비 오는 날은 빗방울 아이콘 + 글자(색만으로 구분하지 않음) */
function ForecastStrip({ days, today }: { days: Wx[]; today: string }) {
  const temps = days.flatMap((d) => [d.tmin, d.tmax]).filter((x): x is number => x != null);
  const lo = temps.length ? Math.min(...temps) : 0;
  const hi = temps.length ? Math.max(...temps) : 1;
  const span = Math.max(1, hi - lo);
  const firstMid = days.findIndex((d) => sourceOf(d) !== "short");

  return (
    <ol className="mt-4 grid gap-0.5 sm:gap-1.5" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
      {days.map((d, i) => {
        const wet = isWet(d);
        const rain = rainText(d);
        const short = sourceOf(d) === "short";
        const name = dayLabel(d, today);
        const frost = d.tmin != null && d.tmin <= FROST_C;
        const said = `${fmtMD(d.date)} ${dow(d.date)}요일, 최고 ${d.tmax != null ? rnd(d.tmax) : "없음"}도 최저 ${d.tmin != null ? rnd(d.tmin) : "없음"}도, ${d.rain == null ? "강수 자료 없음" : rain ? (rain === "비" ? "비" : `비 ${rain}`) : "비 없음"}${d.pop != null ? `, 강수확률 ${Math.round(d.pop)}%` : ""}`;
        return (
          <li key={d.date} className={`relative flex min-w-0 flex-col items-center gap-1 rounded-xl py-2 ${wet ? "bg-sky-50" : ""}`}>
            <span className="sr-only">{said}</span>
            {i === firstMid && i > 0 && <span aria-hidden="true" className="absolute -left-px bottom-2 top-2 border-l border-dashed border-slate-300 sm:-left-[3.5px]" />}
            <span aria-hidden="true" className="text-center text-[11px] leading-tight text-slate-500">
              <b className="block font-semibold text-slate-900">{isNearName(name) ? name : dow(d.date)}</b>
              <span className="num">{Number(d.date.slice(8))}</span>
            </span>
            <span aria-hidden="true" className="grid h-5 place-items-center">
              {wet ? <Icon name="rain" className="h-[18px] w-[18px] text-sky-600" /> : <span className="h-1.5 w-1.5 rounded-full bg-slate-200" />}
            </span>
            <span aria-hidden="true" className="num text-xs font-bold text-slate-900 sm:text-sm">
              {d.tmax != null ? `${int(d.tmax)}°` : "–"}
            </span>
            <span aria-hidden="true" className="relative h-20 w-1.5 rounded-full bg-slate-100 sm:h-24">
              {d.tmax != null && d.tmin != null && (
                <span className="absolute inset-x-0 rounded-full bg-gradient-to-b from-orange-400 to-indigo-400" style={{ top: `${((hi - d.tmax) / span) * 100}%`, bottom: `${((d.tmin - lo) / span) * 100}%`, minHeight: 6 }} />
              )}
            </span>
            <span aria-hidden="true" className={`num text-[11px] sm:text-xs ${frost ? "font-semibold text-indigo-600" : "text-slate-500"}`}>
              {d.tmin != null ? `${int(d.tmin)}°` : "–"}
            </span>
            <span aria-hidden="true" className={`num h-4 text-[10px] ${short ? "font-semibold text-sky-700" : "font-medium text-slate-500"}`}>
              {rain}
            </span>
            <span aria-hidden="true" className="num h-3.5 text-[10px] text-slate-400">
              {d.pop != null ? `${Math.round(d.pop)}%` : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
