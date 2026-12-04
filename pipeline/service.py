"""서비스 노출 기준 — 예찰로 검증한 정확도가 기준을 넘는 병해충만 일반 화면에 보인다.

기준 1 — 자료 완비: 그 병해충의 첫 조사 연도부터 마지막으로 끝난 시즌(11월부터는 올해)까지 예찰 자료가 한 해도 빠짐없이
  있고, 모두 합쳐 MIN_YEARS(5)년 이상이어야 한다(학습 4년 + 시험 1년). 자료는 data/survey/ncpms_<pest>_sigungu.csv,
  정답 항목은 pipeline/survey_trend.ITEMS. 첫 조사 연도는 병해충마다 다르다(사과·고추 2015, 배 일부 항목·포도 2021 …).
  2026.12.03. 결정: 2015 고정 시작에서 병해충별 시작 연도로 바꿈 — 학습은 시작~직전 해, 시험은 마지막 끝난 시즌 한 해(pipeline/retrain.window).
기준 2 — 정확도(기본 모델의 eval.json, 학습에 쓰지 않은 시험 연도):
- 예찰 검증(status = survey_evaluated)이 있어야 한다. 규칙형만 있고 예찰로 맞춰 보지 못했으면 '검증 전'.
- AUC ≥ MIN_AUC (어디가 더 위험한지 가리는 힘)
- 재현율(실제 발생 중 위험지수 50 이상으로 미리 알린 비율) ≥ MIN_RECALL — 대부분 '정상'으로 보이는 모델 방지
공개 보류(HOLD): 기준을 넘어도 정답 자료 확인이 필요한 병해충은 decide_public 이 일반 화면에서 뺀다.
기준에 못 미치는 병해충도 배치는 계속 계산하고(관리자 '모델 검증'에서 보임), 예찰이 쌓여 모델이 다시 만들어지거나
정확도가 오르면 다음 배치부터 자동으로 서비스 목록에 나온다(scripts/auto_models.py 주간 실행).
"""
from __future__ import annotations

import csv
from datetime import date
from functools import lru_cache

from . import config

MIN_AUC = 0.75
MIN_RECALL = 0.40
MIN_YEARS = 5  # 첫 조사 연도~끝난 시즌이 이보다 짧으면 서비스하지 않는다(학습 4년 + 시험 1년)

# 공개 보류: 위 기준은 넘지만 정답 자료 자체를 믿기 어려워 일반 화면에 내지 않는 병해충 → 이유(관리자 '모델 검증'에 표시).
# 배치는 계속 계산하고 재학습 교체 판정(decide)에는 영향이 없다. 확인이 끝나면 해당 줄을 지우면 다음 배치부터 공개된다.
_TRAP_HOLD = ("예찰 정답 확인 필요 — 트랩 포획 수가 시군마다 '시즌 내내 0' 아니면 '거의 매번 포획'으로 갈린다. "
              "0이 '안 잡힘'인지 '트랩 미운영'인지 담당 연구자 확인 전까지 공개 보류(2026.12.04.)")
HOLD: dict[str, str] = {
    "apple_leaf_miner": _TRAP_HOLD,
    "apple_plum_fruit_moth": _TRAP_HOLD,
    "apple_asiatic_leafroller": _TRAP_HOLD,
    "apple_summer_fruit_tortrix": _TRAP_HOLD,
}


def last_season(today: date) -> int:
    return today.year if today.month >= 11 else today.year - 1


@lru_cache(maxsize=None)
def survey_years(pest_id: str) -> frozenset[int]:
    from .survey_items import combine
    from .survey_trend import ITEMS

    p = config.DATA_DIR / "survey" / f"ncpms_{pest_id}_sigungu.csv"
    if pest_id not in ITEMS or not p.exists():
        return frozenset()
    with p.open(encoding="utf-8") as f:
        return frozenset(int(r["year"]) for r in combine(csv.DictReader(f), ITEMS[pest_id][0]))


def first_year(pest_id: str) -> int | None:
    """그 병해충 예찰의 첫 조사 연도(없으면 None)."""
    have = survey_years(pest_id)
    return min(have) if have else None


def missing_years(pest_id: str, today: date) -> list[int]:
    """첫 조사 연도부터 끝난 시즌까지 빠진 해. 예찰이 하나도 없으면 끝난 시즌 한 해만 돌려준다."""
    have = survey_years(pest_id)
    last = last_season(today)
    if not have:
        return [last]
    return [y for y in range(min(have), last + 1) if y not in have]


def short_history(pest_id: str, today: date) -> int:
    """첫 조사 연도~끝난 시즌이 MIN_YEARS보다 짧으면 그 햇수, 충분하면 0."""
    first = first_year(pest_id)
    if first is None:
        return 0
    n = last_season(today) - first + 1
    return n if n < MIN_YEARS else 0


def decide(ev: dict | None, pest_id: str = "", today: date | None = None) -> dict:
    ev = ev or {}
    if pest_id:
        miss = missing_years(pest_id, today or date.today())
        if miss:
            span = f"{miss[0]}" if len(miss) == 1 else f"{miss[0]}~{miss[-1]}" if miss == list(range(miss[0], miss[-1] + 1)) else ", ".join(map(str, miss))
            return {"listed": False, "reason": f"예찰 자료 미완비({span}년 없음)", "auc": None, "recall": None, "missing_years": miss}
        short = short_history(pest_id, today or date.today())
        if short:
            return {"listed": False, "reason": f"예찰 자료 {short}년(첫 조사 {first_year(pest_id)}년) — 최소 {MIN_YEARS}년 필요",
                    "auc": None, "recall": None, "first_year": first_year(pest_id)}
    if ev.get("status") != "survey_evaluated" or not isinstance(ev.get("test"), dict):
        return {"listed": False, "reason": "예찰 검증 전(검증할 예찰 자료가 아직 부족)", "auc": None, "recall": None}
    t = ev["test"]
    auc = (t.get("auc") or {}).get("survey_logit")
    recall = ((t.get("classification") or {}).get("survey_logit") or {}).get("recall")
    out = {"auc": auc, "recall": recall, "min_auc": MIN_AUC, "min_recall": MIN_RECALL}
    if auc is None or auc < MIN_AUC:
        return {**out, "listed": False, "reason": f"정확도(AUC {auc}) 기준 {MIN_AUC} 미만"}
    if recall is None or recall < MIN_RECALL:
        return {**out, "listed": False, "reason": f"실제 발생을 미리 알린 비율 {recall} — 기준 {MIN_RECALL} 미만"}
    return {**out, "listed": True, "reason": "예찰 검증 통과"}


def decide_public(ev: dict | None, pest_id: str = "", today: date | None = None) -> dict:
    """일반 화면 노출 판정 = decide + 공개 보류(HOLD). 기준 미달이면 그 이유를 그대로 둔다."""
    d = decide(ev, pest_id, today)
    if d["listed"] and pest_id in HOLD:
        return {**d, "listed": False, "hold": True, "reason": HOLD[pest_id]}
    return d
