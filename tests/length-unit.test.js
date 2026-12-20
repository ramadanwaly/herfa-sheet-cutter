"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../js/utils.js");

// مفتاح سم/مم: القيم الداخلية دايمًا بالسنتيمتر، والتحويل عند الإدخال والعرض بس.
test("وحدة الطول: القيمة الداخلية سم والتحويل للعرض والإدخال", () => {
  U.setLengthUnit("cm", { persist: false });
  assert.equal(U.lengthUnitLabel(), "سم");
  assert.equal(U.fromDisplayLength("120,5"), 120.5);
  assert.equal(U.fmtLength(120.5), "120.5");
  assert.equal(U.toDisplayLength(120.5), 120.5);

  U.setLengthUnit("mm", { persist: false });
  assert.equal(U.lengthUnitLabel(), "مم");
  assert.equal(U.fromDisplayLength("1205"), 120.5, "الإدخال بالمم يتحول سم");
  assert.equal(U.fmtLength(120.5), "1205", "العرض بالمم");
  assert.equal(U.toDisplayLength(120.5), 1205);
  assert.equal(U.fmtDownLength(81.449), "814.4"); // بتنزل لأسفل في العرض

  U.setLengthUnit("cm", { persist: false });
  assert.equal(U.lengthUnitLabel(), "سم");
});
