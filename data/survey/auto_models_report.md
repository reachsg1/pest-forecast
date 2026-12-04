# 예찰 학습 모델 자동 추가 보고 (2026-11-23)

- pepper_anthracnose: 이미 학습 모델 있음(건너뜀)
- pepper_phytophthora: 이미 학습 모델 있음(건너뜀)
- pepper_oriental_tobacco_budworm: 이미 학습 모델 있음(건너뜀)
- apple_anthracnose: 자료 부족(학습 2년·시험 3년·1135건, 기준 3/2/400) — 백필 대기
- apple_oriental_fruit_moth: 이미 학습 모델 있음(건너뜀)
- rice_leaf_blast: 이미 학습 모델 있음(건너뜀)
- rice_planthoppers: 이미 학습 모델 있음(건너뜀)
- rice_sheath_blight: 이미 학습 모델 있음(건너뜀)

## 연례 재학습 점검 (2026-12-04, 창: 학습 첫 조사 연도~2025·시험 2026)

- apple_alternaria_blotch: 이전 모델 유지 — F1 하락 0.776→0.76
- apple_marssonina_blotch: 교체(학습 2015~2025·시험 2026) — AUC 0.833→0.84, F1 0.718→0.728, 미리 알림 0.792→0.766
- apple_oriental_fruit_moth: 교체(학습 2015~2025·시험 2026) — AUC 0.83→0.841, F1 0.709→0.708, 미리 알림 0.722→0.741
- apple_peach_fruit_moth: 교체(학습 2021~2025·시험 2026) — AUC 0.811→0.811, F1 0.4→0.667, 미리 알림 0.308→0.615 · 보정 적용(재현율 미달)
- apple_valsa_canker: 교체(학습 2021~2025·시험 2026) — AUC 0.858→0.873, F1 0.672→0.678, 미리 알림 0.619→0.635
- apple_white_rot: 교체(학습 2021~2025·시험 2026) — AUC 0.864→0.876, F1 0.577→0.6, 미리 알림 0.517→0.517
- pepper_anthracnose: 교체(학습 2015~2025·시험 2026) — AUC 0.843→0.844, F1 0.615→0.611, 미리 알림 0.548→0.532
- pepper_oriental_tobacco_budworm: 교체(학습 2015~2025·시험 2026) — AUC 0.852→0.856, F1 0.795→0.79, 미리 알림 0.84→0.832
- pepper_phytophthora: 교체(학습 2015~2025·시험 2026) — AUC 0.922→0.929, F1 0.625→0.625, 미리 알림 0.536→0.536
- pepper_virus: 건너뜀 — 예찰 미완비([2026])
- rice_leaf_blast: 교체(학습 2015~2025·시험 2026) — AUC 0.884→0.888, F1 0.588→0.631, 미리 알림 0.491→0.583
- rice_planthoppers: 이전 모델 유지 — F1 하락 0.636→0.62
- rice_sheath_blight: 교체(학습 2015~2025·시험 2026) — AUC 0.93→0.93, F1 0.63→0.644, 미리 알림 0.552→0.552
