"use client";

import { useRef, useState } from "react";
import AddressSearch, { type GeoHit } from "./AddressSearch";
import { Icon } from "./ui";
import { pestShortName } from "@/lib/format";
import { NA, perfText } from "@/lib/grades";
import type { Grade, ModelLite } from "@/lib/types";

/**
 * 휴대폰 폭(md 미만) 전용 지도 조작부 — 넓은 화면의 조건 패널(MapView)은 지도를 절반 넘게 덮어서 따로 둔다.
 * - 위: 한 줄 요약 막대(작물 · 병해충). 누르면 작물·병해충·예측 모델을 고르는 패널이 펼쳐지고, 병해충을 고르면 바로 접힌다.
 *   돋보기는 주소 검색. 자주 바꾸지 않는 것(모델·검색)은 펼쳤을 때만 보인다.
 * - 아래: 날짜(앞뒤 단추 + 막대)와 범례를 한 덩어리로. 고른 지점이 있으면 그 지점 한 줄 + '자세히'.
 * 상태(작물·병해충·모델·날짜)는 MapView 가 URL 로 갖고 있고 여기서는 setParams 로만 바꾼다.
 */
export type MobileSelected = { name: string; index: number | null; grade: Grade | null; naShort: string | null };
type Props = {
  crops: { id: string; name: string }[];
  crop: string;
  cropPests: { pest_id: string; name_ko: string }[];
  pestId: string;
  pestName: string;
  models: ModelLite[];
  modelId: string;
  offset: number;
  horizon: number;
  dateText: string;
  view: "spot" | "sgg";
  counts: { name: Grade; color: string; n: number }[];
  naCount: number;
  /** 등급을 계산한 지점이 하나도 없을 때의 안내(재배 시기 아님 등). 없으면 null */
  emptyNote: string | null;
  sggAlert: { total: number; alert: number } | null;
  selected: MobileSelected | null;
  onDetail: () => void;
  setParams: (patch: Record<string, string | null>) => void;
  onPickAddress: (h: GeoHit) => void;
};

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-[13px] font-medium transition ${on ? "border-white bg-white text-slate-900" : "border-white/15 bg-white/5 text-white/80 active:bg-white/15"}`;
const step = (enabled: boolean) => `grid h-9 w-9 shrink-0 place-items-center rounded-xl ${enabled ? "bg-white/10 text-white active:bg-white/20" : "text-white/25"}`;

export default function MapMobileControls(p: Props) {
  const [open, setOpen] = useState<"pick" | "search" | null>(null);
  const [showModels, setShowModels] = useState(false);
  const cropName = p.crops.find((c) => c.id === p.crop)?.name ?? "";
  // "고추 · 고추 탄저병"처럼 작물 이름이 겹치지 않게 병해충 이름 앞의 작물 이름은 뗀다(홈 화면과 같은 방식)
  const short = (name: string) => pestShortName(cropName, name);
  const model = p.models.find((m) => m.model_id === p.modelId);
  const dayText = p.offset === 0 ? "오늘" : `+${p.offset}일`;
  const barRef = useRef<HTMLButtonElement | null>(null);
  const close = () => {
    setOpen(null);
    setShowModels(false);
  };
  // 고르거나 Esc 로 닫으면 패널이 사라지므로 포커스를 요약 막대로 돌려놓는다(키보드·화면 낭독기)
  const closeAndFocus = () => {
    close();
    barRef.current?.focus();
  };
  const move = (d: number) => {
    const next = Math.max(0, Math.min(p.horizon, p.offset + d));
    if (next !== p.offset) p.setParams({ d: String(next) });
  };

  return (
    <>
      <div className="glass-dark absolute left-3 right-14 top-3 md:hidden" role="group" aria-label="예측 조건" onKeyDown={(e) => e.key === "Escape" && open && closeAndFocus()}>
        <div className="flex items-stretch">
          <button ref={barRef} type="button" aria-expanded={open === "pick"} onClick={() => (open === "pick" ? close() : setOpen("pick"))} className="flex min-w-0 flex-1 items-center justify-between gap-2 py-2.5 pl-3.5 pr-2 text-left">
            <span className="min-w-0 truncate text-sm font-semibold">
              <span className="font-medium text-white/60">{cropName} · </span>
              {short(p.pestName)}
            </span>
            <span aria-hidden="true" className={`text-white/60 transition ${open === "pick" ? "rotate-180" : ""}`}>
              ▾
            </span>
            <span className="sr-only">작물·병해충·예측 모델 고르기</span>
          </button>
          <button type="button" aria-expanded={open === "search"} aria-label="주소·지명으로 이동" onClick={() => (open === "search" ? close() : setOpen("search"))} className="grid w-11 shrink-0 place-items-center border-l border-white/10 text-white/80">
            <Icon name={open === "search" ? "close" : "search"} className="h-4 w-4" />
          </button>
        </div>

        {open === "search" && (
          <div className="border-t border-white/10 p-3">
            <AddressSearch
              dark
              placeholder="주소·지명 (예: 영양군)"
              onPick={(h) => {
                p.onPickAddress(h);
                closeAndFocus();
              }}
            />
          </div>
        )}

        {open === "pick" && (
          <div className="max-h-[55vh] space-y-3 overflow-y-auto border-t border-white/10 p-3.5">
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-white/60">작물</p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="작물">
                {p.crops.map((c) => (
                  <button key={c.id} type="button" aria-pressed={c.id === p.crop} onClick={() => p.setParams({ crop: c.id, pest: null, model: null, spot: null })} className={chip(c.id === p.crop)}>
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-white/60">병해충</p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="병해충">
                {p.cropPests.map((x) => (
                  <button
                    key={x.pest_id}
                    type="button"
                    aria-pressed={x.pest_id === p.pestId}
                    onClick={() => {
                      p.setParams({ pest: x.pest_id, model: null });
                      closeAndFocus();
                    }}
                    className={chip(x.pest_id === p.pestId)}
                  >
                    {short(x.name_ko)}
                  </button>
                ))}
              </div>
            </div>
            {model && (
              <div className="border-t border-white/10 pt-2.5">
                {p.models.length > 1 ? (
                  <button type="button" aria-expanded={showModels} onClick={() => setShowModels((v) => !v)} className="flex w-full items-center justify-between gap-2 text-left text-[13px]">
                    <span className="shrink-0 whitespace-nowrap text-white/60">예측 모델</span>
                    <span className="min-w-0 truncate font-medium">
                      {model.label}
                      {model.is_default && <span className="font-normal text-white/50"> (기본)</span>}
                      <span aria-hidden="true" className={`ml-1 inline-block text-white/60 transition ${showModels ? "rotate-180" : ""}`}>
                        ▾
                      </span>
                    </span>
                  </button>
                ) : (
                  <p className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="shrink-0 whitespace-nowrap text-white/60">예측 모델</span>
                    <span className="min-w-0 truncate font-medium">{model.label}</span>
                  </p>
                )}
                {showModels && (
                  <div className="mt-2 space-y-1.5" role="group" aria-label="예측 모델">
                    {p.models.map((m) => (
                      <button
                        key={m.model_id}
                        type="button"
                        aria-pressed={m.model_id === p.modelId}
                        onClick={() => {
                          p.setParams({ model: m.is_default ? null : m.model_id });
                          closeAndFocus();
                        }}
                        className={`block w-full rounded-xl border px-3 py-2 text-left text-[13px] ${m.model_id === p.modelId ? "border-emerald-300/60 bg-emerald-400/20" : "border-white/10 bg-white/5 active:bg-white/10"}`}
                      >
                        <span className="block font-medium">
                          {m.label}
                          {m.is_default && <span className="font-normal text-white/50"> (기본)</span>}
                        </span>
                        <span className={`block text-[11px] ${m.perf ? "text-emerald-200" : "text-amber-200"}`}>{perfText(m.perf)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 위 패널이 펼쳐져 있는 동안은 숨긴다 — 작은 화면에서 병해충·모델 목록과 겹쳐 눌리지 않게 */}
      <div className={`glass-dark absolute inset-x-3 bottom-9 px-3 py-2.5 md:hidden ${open ? "hidden" : ""}`}>
        {p.selected && (
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-2 text-[13px]">
            <span className="min-w-0 truncate">
              <Icon name="location" className="mr-1 inline h-3.5 w-3.5 text-white/60" />
              <b className="font-semibold">{p.selected.name}</b>
              <span className="text-white/70">
                {" · "}
                {p.selected.grade ? `${p.selected.grade} ${p.selected.index == null ? "" : Math.round(p.selected.index)}` : (p.selected.naShort ?? NA.label)}
              </span>
            </span>
            <button type="button" onClick={p.onDetail} className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-900">
              자세히
            </button>
          </div>
        )}
        <div className="flex items-center gap-2">
          <button type="button" aria-label="하루 전" disabled={p.offset <= 0} onClick={() => move(-1)} className={step(p.offset > 0)}>
            <Icon name="arrow" className="h-4 w-4 rotate-180" />
          </button>
          <label className="min-w-0 flex-1">
            <span className="block text-center text-sm font-semibold">
              {dayText} <span className="num font-medium text-white/70">· {p.dateText}</span>
            </span>
            <input
              type="range"
              min={0}
              max={p.horizon}
              value={p.offset}
              onChange={(e) => p.setParams({ d: e.target.value })}
              aria-label="날짜"
              aria-valuetext={`${dayText} ${p.dateText}`}
              className="mt-0.5 block h-5 w-full accent-emerald-400"
            />
          </label>
          <button type="button" aria-label="하루 뒤" disabled={p.offset >= p.horizon} onClick={() => move(1)} className={step(p.offset < p.horizon)}>
            <Icon name="arrow" className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-1.5 text-[11px] text-white/75" role="group" aria-label="범례">
          {p.emptyNote ? (
            <p>
              {p.emptyNote}
              <span className="text-white/50"> · {NA.label} <b className="num text-white/70">{p.naCount}</b>곳</span>
            </p>
          ) : p.view === "sgg" ? (
            <p>
              시군 색 = 그 시군에서 가장 높은 위험
              {p.sggAlert && (
                <>
                  {" "}
                  · {p.sggAlert.total}곳 중 주의보 이상 <b className="num text-white">{p.sggAlert.alert}</b>
                </>
              )}
            </p>
          ) : (
            <ul className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              {p.counts.map((g) => (
                <li key={g.name} className="flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-full ring-1 ring-white/80" style={{ background: g.color }} aria-hidden="true" />
                  {g.name} <b className="num text-white">{g.n}</b>
                </li>
              ))}
              {p.naCount > 0 && (
                <li className="text-white/50">
                  {NA.label} <b className="num text-white/70">{p.naCount}</b>
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
