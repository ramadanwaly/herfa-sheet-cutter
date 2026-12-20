"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../js/utils.js");

test("تطبيع اسم الخامة: مسافات وأرقام عربية/غربية ووحدات وحروف", () => {
  assert.equal(U.normalizeMaterialName("كونتر  18 مم"), U.normalizeMaterialName("كونتر 18مم"));
  assert.equal(U.normalizeMaterialName("كونتر ١٨مم"), U.normalizeMaterialName("كونتر 18مم"));
  assert.equal(U.normalizeMaterialName("MDF أبيض"), U.normalizeMaterialName("mdf ابيض"));
  assert.equal(U.normalizeMaterialName("ضلفة 18 مم"), U.normalizeMaterialName("ضلفه 18مم"));
  assert.equal(U.normalizeMaterialName("  كونتر 18مم  "), "كونتر 18مم");
});

test("التشابه: المسافات وشكل الأرقام وفروق الحروف الطفيفة فقط", () => {
  assert.ok(U.materialsSimilar("كونتر 18مم", "كونتر 18 مم"));
  assert.ok(U.materialsSimilar("كونتر ١٨مم", "كونتر 18مم"));
  assert.ok(U.materialsSimilar("كنتر 18مم", "كونتر 18مم"));
  assert.ok(U.materialsSimilar("MDF أبيض", "MDF ابيض"));
});

test("قاعدة حاسمة: اختلاف الرقم (التخانة) = مش متشابهين أبدًا", () => {
  assert.ok(!U.materialsSimilar("كونتر 12مم", "كونتر 18مم"));
  assert.ok(!U.materialsSimilar("ضهر 5مم", "ضهر 8مم"));
  assert.ok(!U.materialsSimilar("كونتر 18مم", "كونتر"));
  assert.ok(!U.materialsSimilar("كونتر 18مم", "كونتر 18مم 18مم"));
});

test("أسماء مختلفة فعليًا مش بتعتبر متشابهة", () => {
  assert.ok(!U.materialsSimilar("ضلف 18مم", "ضهر 18مم"));
  assert.ok(!U.materialsSimilar("MDF أبيض", "كونتر 18مم"));
  assert.ok(!U.materialsSimilar("", "كونتر 18مم"));
});
