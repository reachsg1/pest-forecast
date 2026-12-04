"""서비스 노출 기준 — 자료 완비(병해충별 첫 조사 연도 기준)와 정확도."""
from datetime import date

import pytest

from pipeline import service

TODAY = date(2026, 12, 3)  # 끝난 시즌 2026


def _years(monkeypatch, years):
    monkeypatch.setattr(service, "survey_years", lambda pest: frozenset(years))


def test_last_season_moves_in_november():
    assert service.last_season(date(2026, 10, 31)) == 2025
    assert service.last_season(date(2026, 11, 1)) == 2026


def test_complete_from_first_year_passes(monkeypatch):
    _years(monkeypatch, range(2021, 2027))  # 배 2021년 시작 항목: 6년
    assert service.missing_years("p", TODAY) == []
    assert service.short_history("p", TODAY) == 0
    assert service.first_year("p") == 2021


def test_gap_year_is_missing(monkeypatch):
    _years(monkeypatch, [2015, 2016, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026])
    assert service.missing_years("p", TODAY) == [2017]


def test_finished_season_not_yet_collected_is_missing(monkeypatch):
    _years(monkeypatch, range(2015, 2026))  # 2026 없음
    assert service.missing_years("p", TODAY) == [2026]


def test_no_survey_at_all(monkeypatch):
    _years(monkeypatch, [])
    assert service.missing_years("p", TODAY) == [2026]
    assert service.first_year("p") is None


@pytest.mark.parametrize("first,short", [(2021, 0), (2022, 0), (2023, 4), (2025, 2)])
def test_short_history_needs_five_years(monkeypatch, first, short):
    _years(monkeypatch, range(first, 2027))
    assert service.short_history("p", TODAY) == short


GOOD = {"status": "survey_evaluated", "test": {"auc": {"survey_logit": 0.88}, "classification": {"survey_logit": {"recall": 0.5}}}}


def test_decide_short_history_is_not_listed(monkeypatch):
    _years(monkeypatch, range(2023, 2027))  # 시설고추처럼 4년
    d = service.decide(GOOD, "p", TODAY)
    assert not d["listed"] and "최소 5년" in d["reason"] and d["first_year"] == 2023


def test_decide_missing_year_is_not_listed(monkeypatch):
    _years(monkeypatch, [2015, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026])
    d = service.decide(GOOD, "p", TODAY)
    assert not d["listed"] and "2016년 없음" in d["reason"]


def test_decide_metrics(monkeypatch):
    _years(monkeypatch, range(2021, 2027))
    assert service.decide(GOOD, "p", TODAY)["listed"]
    low_auc = {**GOOD, "test": {**GOOD["test"], "auc": {"survey_logit": 0.7}}}
    assert not service.decide(low_auc, "p", TODAY)["listed"]
    low_rec = {**GOOD, "test": {**GOOD["test"], "classification": {"survey_logit": {"recall": 0.3}}}}
    assert not service.decide(low_rec, "p", TODAY)["listed"]
    assert not service.decide({"status": "not_evaluated"}, "p", TODAY)["listed"]


def test_hold_keeps_passing_pest_off_public_screens(monkeypatch):
    # 기준은 넘지만 정답 자료 확인 전이라 공개를 미룬 병해충: 일반 화면에서 빠지고 이유·수치는 남는다
    _years(monkeypatch, range(2021, 2027))
    monkeypatch.setattr(service, "HOLD", {"p": "예찰 정답 확인 필요"})
    d = service.decide_public(GOOD, "p", TODAY)
    assert not d["listed"] and d["hold"] and d["reason"] == "예찰 정답 확인 필요" and d["auc"] == 0.88
    # 재학습 교체 판정(decide)은 보류와 무관하게 정확도만 본다
    assert service.decide(GOOD, "p", TODAY)["listed"]


def test_hold_does_not_change_other_pests_or_failing_reason(monkeypatch):
    _years(monkeypatch, range(2021, 2027))
    monkeypatch.setattr(service, "HOLD", {"p": "예찰 정답 확인 필요"})
    assert service.decide_public(GOOD, "q", TODAY)["listed"]
    low_auc = {**GOOD, "test": {**GOOD["test"], "auc": {"survey_logit": 0.7}}}
    d = service.decide_public(low_auc, "p", TODAY)
    assert not d["listed"] and "0.75" in d["reason"] and "hold" not in d


def test_hold_keys_are_real_pests():
    # 오타·이름 변경으로 보류하려던 병해충이 공개되는 일을 막는다
    from models._base.registry import discover

    pests = {m.card.pest_id for m in discover()}
    assert set(service.HOLD) <= pests
