"""규칙형(기상 조건) 모델이 아직 없는 병해충의 자리 모델.

예찰 자료는 있지만 담당 연구자가 감염조건형(A)·적산온도형(B) 파라미터를 근거와 함께 정하지 않은 병해충에 쓴다.
모든 날 위험지수 0(정상)을 내며, 역할은 두 가지다.
- 병해충 폴더의 기본 모델 자리(registry 가 <작물>/<병해충>/model.yaml 을 요구) — 서비스 기본 모델은 model.yaml 의
  default_variant(예찰 학습형 앙상블)로 지정한다.
- 예찰 학습 검증(pipeline/survey_train·survey_ml)의 '기본 모델(규칙형)' 기준선 — 규칙형이 없으므로 AUC 0.5 로 나온다.
파라미터를 만들지 않기 위한 장치이므로, 근거 있는 규칙형이 정해지면 models._base 의 해당 클래스로 교체한다.
"""
from __future__ import annotations

from typing import Optional, Sequence

from .interface import BaseModel, DailyWeather, RiskPoint


class PlaceholderModel(BaseModel):
    type_code = "C"

    def predict(self, weather: Sequence[DailyWeather], history: Optional[list] = None) -> list[RiskPoint]:
        return [self.point(w.date, 0.0, {"rule_model": "none"}, is_forecast=w.is_forecast)
                for w in sorted(weather, key=lambda x: x.date)]
