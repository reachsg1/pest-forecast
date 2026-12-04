import assert from "node:assert/strict";
import { test } from "node:test";
import { LEGACY_UNIT, pestShortName, unitMark, unitName } from "./format.ts";

test("비율 단위는 값 뒤에 %를 붙인다", () => {
  assert.equal(unitMark("피해과율(%)"), "%");
  assert.equal(unitName("피해과율(%)"), "피해과율");
});

test("트랩 포획 수는 마리로 표시한다", () => {
  assert.equal(unitMark("트랩마리수(마리)"), "마리");
  assert.equal(unitName("트랩마리수(마리)"), "트랩마리수");
});

test("단위가 없거나 괄호가 없으면 표시를 붙이지 않고 이름은 조사값으로 둔다", () => {
  assert.equal(unitMark(undefined), "");
  assert.equal(unitMark(""), "");
  assert.equal(unitName(null), "조사값");
  assert.equal(unitMark("조사값"), "");
  assert.equal(unitName("조사값"), "조사값");
});

test("짧은 이름은 맨 앞의 작물명만 떼고 이름 안의 작물 글자는 그대로 둔다", () => {
  assert.equal(pestShortName("벼", "벼 잎도열병"), "잎도열병");
  assert.equal(pestShortName("고추", "고추 탄저병"), "탄저병");
  assert.equal(pestShortName("벼", "세균벼알마름병"), "세균벼알마름병");
  assert.equal(pestShortName("벼", "벼멸구·흰등멸구"), "벼멸구·흰등멸구");
  assert.equal(pestShortName("사과", "복숭아순나방"), "복숭아순나방");
  assert.equal(pestShortName("", "담배나방"), "담배나방");
});

test("단위 필드가 없는 옛 자료는 비율(%)로 본다", () => {
  const missing: string | undefined = [].at(0); // pests.json·과거 비교 파일에 단위 필드가 없는 경우
  assert.equal(unitName(missing ?? LEGACY_UNIT), "조사값");
  assert.equal(unitMark(missing ?? LEGACY_UNIT), "%");
});
