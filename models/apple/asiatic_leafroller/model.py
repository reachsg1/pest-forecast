"""사과무늬잎말이나방 기본 모델 자리 — models._base.placeholder.PlaceholderModel(모든 날 위험지수 0).

규칙형(감염조건형·적산온도형) 파라미터가 근거와 함께 정해지면 해당 클래스로 교체한다.
서비스 기본 모델은 예찰 학습형 앙상블(variants/survey_ens, model.yaml default_variant).
"""
from models._base.placeholder import PlaceholderModel


class Model(PlaceholderModel):
    pass
