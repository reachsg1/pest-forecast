"""병해충별 연도별 발생 추이 — NCPMS 시군 예찰 조사값(scripts/fetch_survey.py 결과 CSV)을 연도·회차별로 요약한다.

    python -m pipeline.survey_trend            # 자료가 있는 병해충 모두

- 입력: data/survey/ncpms_<pest_id>_sigungu.csv (조사 항목은 아래 ITEMS의 정확한 이름만 사용)
- 출력: data/trend/<pest_id>.json (커밋) → 배치 publish 가 apps/web/public/data/trend/ 로 복사
- '발생'은 조사값 > 0. 시군 수·회차 수가 해마다 다르므로 평균값과 함께 조사 규모를 같이 싣는다.
"""
from __future__ import annotations

import csv
import json
from collections import defaultdict
from datetime import date
from statistics import mean

from . import config, survey_items

# pest_id → (NCPMS 조사 항목 정확한 이름, 화면 단위 설명)
ITEMS: dict[str, tuple[str, str]] = {
    "pepper_anthracnose": ("탄저병(피해과율)", "피해과율(%)"),
    "pepper_phytophthora": ("역병(피해주율)", "피해주율(%)"),
    "pepper_oriental_tobacco_budworm": ("담배나방(피해과율)", "피해과율(%)"),
    "apple_anthracnose": ("탄저병(피해과율)", "피해과율(%)"),
    "apple_oriental_fruit_moth": ("복숭아순나방(피해신초율)", "피해신초율(%)"),
    # 2026.12.02. 추가(사과 2016~·2021~, 노지고추 2015~ 예찰 원자료가 캐시에 있어 학습) — 단위는 NCPMS 항목명의 괄호 그대로
    "apple_marssonina_blotch": ("갈색무늬병(피해잎율)", "피해잎율(%)"),
    "apple_alternaria_blotch": ("점무늬낙엽병(피해잎율)", "피해잎율(%)"),
    "apple_white_rot": ("겹무늬썩음병(피해과율)", "피해과율(%)"),
    "apple_valsa_canker": ("부란병(피해주율)", "피해주율(%)"),
    "apple_peach_fruit_moth": ("복숭아심식나방(피해과율)", "피해과율(%)"),
    # 고추 바이러스 항목명은 원자료가 2015년부터 "노지고추 - 바이러스(병든주율)" — fetch.survey.normalize_item 이 접두어를 뗀다
    "pepper_virus": ("바이러스(병든주율)", "병든주율(%)"),
    # 벼(논벼 예찰): 발생면적율 = 시군 논 면적 중 발생 면적 비율. 피해율(정도 가중)·감수율(피해율×고정계수)은 같은 조사에서 파생
    # 근거·비교: docs/rice-survey-items.md. 벼멸구류는 날아오는 두 종(벼멸구·흰등멸구) 중 하나라도 발생 = 발생(애멸구 제외)
    "rice_leaf_blast": ("잎도열병(발생면적율)", "발생면적율(%)"),
    "rice_sheath_blight": ("잎집무늬마름병(발생면적율)", "발생면적율(%)"),
    "rice_planthoppers": ("벼멸구(발생면적율)|흰등멸구(발생면적율)", "발생면적율(%)"),
    # 2026.12.04. 추가 — NCPMS 예측모형이 있는 병해충 중 예찰이 첫 조사 연도~2026 빠짐없이 5년 이상 있는 것
    "rice_bacterial_grain_rot": ("세균벼알마름병(발생면적율)", "발생면적율(%)"),
    # 사과 나방 4종은 2026년까지 이어지는 항목이 성충 트랩 포획 수뿐이다(피해과율·640잎당마리수는 2025년까지) — 발생 = 트랩에 한 마리 이상
    "apple_leaf_miner": ("사과굴나방(트랩마리수)", "트랩마리수(마리)"),
    "apple_plum_fruit_moth": ("복숭아순나방붙이(트랩마리수)", "트랩마리수(마리)"),
    "apple_asiatic_leafroller": ("사과무늬잎말이나방(트랩마리수)", "트랩마리수(마리)"),
    "apple_summer_fruit_tortrix": ("사과애모무늬잎말이나방(트랩마리수)", "트랩마리수(마리)"),
}

# 자동 확정된 항목(scripts/auto_models.py가 예찰 CSV에서 후보가 하나뿐일 때 기록) — 위 ITEMS에 없을 때만 쓴다
_AUTO = config.DATA_DIR / "survey" / "items_auto.json"
if _AUTO.exists():
    for _k, _v in json.loads(_AUTO.read_text(encoding="utf-8")).items():
        ITEMS.setdefault(_k, (_v[0], _v[1]))

SRC = config.DATA_DIR / "survey"
OUT = config.DATA_DIR / "trend"
OUT_VIEW = config.DATA_DIR / "surveyview"  # 예찰 탐색 화면용: 회차별 시군 조사값


def _num(v) -> float | None:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def build(pest_id: str) -> dict | None:
    item, unit = ITEMS[pest_id]
    path = SRC / f"ncpms_{pest_id}_sigungu.csv"
    if not path.exists():
        return None
    with path.open(encoding="utf-8") as f:
        picked = survey_items.combine(csv.DictReader(f), item)
    rows = [{"year": int(r["year"]), "date": r["survey_date"], "sgg": f"{r['sido']} {r['sigungu']}", "v": r["value"]} for r in picked]
    if not rows:
        return None
    by_year: dict[int, list[dict]] = defaultdict(list)
    for r in rows:
        by_year[r["year"]].append(r)

    years = []
    for y in sorted(by_year):
        rs = by_year[y]
        by_date: dict[str, list[float]] = defaultdict(list)
        for r in rs:
            by_date[r["date"]].append(r["v"])
        rounds = [
            {"date": d, "n": len(vs), "mean": round(mean(vs), 3), "occ_rate": round(sum(v > 0 for v in vs) / len(vs), 3), "max": max(vs)}
            for d, vs in sorted(by_date.items())
        ]
        sgg_max: dict[str, float] = defaultdict(float)
        for r in rs:
            sgg_max[r["sgg"]] = max(sgg_max[r["sgg"]], r["v"])
        peak = max(rounds, key=lambda x: (x["mean"], x["occ_rate"]))
        years.append({
            "year": y,
            "n_records": len(rs),
            "n_rounds": len(rounds),
            "n_sigungu": len(sgg_max),
            "mean": round(mean(r["v"] for r in rs), 3),
            "occ_rate": round(sum(r["v"] > 0 for r in rs) / len(rs), 3),
            # 그해 한 번이라도 발생한 시군 비율
            "sgg_occ_rate": round(sum(v > 0 for v in sgg_max.values()) / len(sgg_max), 3),
            "max": max(r["v"] for r in rs),
            "peak_date": peak["date"],
            "top_sigungu": [{"sigungu": k, "max": v} for k, v in sorted(sgg_max.items(), key=lambda kv: -kv[1])[:5] if v > 0],
            "rounds": rounds,
        })
    return {
        "pest_id": pest_id,
        "generated": date.today().isoformat(),
        "source": "NCPMS 병해충 예찰 OpenAPI(SVC51~53) 시군구 조사값",
        "item": item,
        "unit": unit,
        "occurrence": "조사값 0 초과",
        "years": years,
    }


def build_view(pest_id: str) -> dict | None:
    """회차(조사일) → 시군별 조사값. 화면에서 날짜를 골라 지도·표로 본다."""
    item, unit = ITEMS[pest_id]
    path = SRC / f"ncpms_{pest_id}_sigungu.csv"
    if not path.exists():
        return None
    from . import regions

    by_date: dict[str, list] = defaultdict(list)
    with path.open(encoding="utf-8") as f:
        for r in survey_items.combine(csv.DictReader(f), item):
            by_date[r["survey_date"]].append([regions.key_of(r["sido"], r["sigungu"]), r["value"]])
    if not by_date:
        return None
    return {
        "pest_id": pest_id, "item": item, "unit": unit,
        "source": "NCPMS 병해충 예찰 OpenAPI(SVC51~53) 시군구 조사값",
        "rounds": [{"date": d, "rows": sorted(rows, key=lambda x: -x[1])} for d, rows in sorted(by_date.items())],
    }


def main(argv: list[str] | None = None) -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    OUT_VIEW.mkdir(parents=True, exist_ok=True)
    for pid in ITEMS:
        doc = build(pid)
        if doc is None:
            print(f"{pid}: 자료 없음(건너뜀)")
            continue
        (OUT / f"{pid}.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        view = build_view(pid)
        if view:
            (OUT_VIEW / f"{pid}.json").write_text(json.dumps(view, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        ys = [y["year"] for y in doc["years"]]
        print(f"{pid}: {ys[0]}~{ys[-1]}년 {len(ys)}개 연도 · 조사 {sum(y['n_records'] for y in doc['years'])}건")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
