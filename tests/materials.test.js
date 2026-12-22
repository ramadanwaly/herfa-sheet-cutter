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

test("كشف أزواج الخامات المتشابهة: بدون تكرار وبترتيب الظهور", () => {
  const pairs = U.findSimilarMaterialPairs([
    "كونتر 18 مم", "كونتر 18مم", "ضلف 18مم", "كونتر 18 مم", "", "كونتر 12مم"
  ]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].a, "كونتر 18 مم");
  assert.equal(pairs[0].b, "كونتر 18مم");
  assert.equal(pairs[0].key, U.materialPairKey("كونتر 18 مم", "كونتر 18مم"));

  // المفتاح ما بيفرقش بالترتيب، وبيفرق لو الاسم/الرقم اتغير
  assert.equal(U.materialPairKey("كونتر 18مم", "كونتر 18 مم"), U.materialPairKey("كونتر 18 مم", "كونتر 18مم"));
  assert.notEqual(U.materialPairKey("كونتر 18 مم", "كونتر 18مم"), U.materialPairKey("كونتر 12مم", "كونتر 12 مم"));

  // ثلاثة أسماء متشابهة = ثلاث أزواج مستقلة
  const three = U.findSimilarMaterialPairs(["كونتر 18 مم", "كونتر 18مم", "كنتر 18مم"]);
  assert.equal(three.length, 3);

  assert.deepEqual(U.findSimilarMaterialPairs(["كونتر 12مم", "كونتر 18مم", "ضهر 5مم"]), []);
  assert.deepEqual(U.findSimilarMaterialPairs([]), []);
  assert.deepEqual(U.findSimilarMaterialPairs(null), []);
});
