"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../js/utils.js");

// السيناريو المرجعي: 4 ألواح 244×122، مساحة قطع 80904 سم²،
// فضلة تنفع 32731.5 سم²، هالك فعلي 5436.5 سم².
const REF = { totalArea: 80904, totalFullArea: 119072, usefulOffcut: 32731.5, actualWaste: 5436.5 };

test("نسبة الهالك الفعلي = الهالك الفعلي ÷ مساحة الألواح الكلية (مش 100 − الاستغلال)", () => {
  const m = U.wasteMetrics(REF.totalArea, REF.totalFullArea, REF.usefulOffcut, REF.actualWaste);
  assert.equal(m.utilizationPct.toFixed(1), "67.9", "الاستغلال");
  assert.ok(Math.abs(m.actualWastePct - 4.5657) < 0.001, "نسبة الهالك الخام");
  assert.equal(m.actualWastePctDisplay.toFixed(1), "4.5", "النسبة المعروضة متوافقة مع 0.54 ÷ 11.91");
  assert.equal(m.remainingPct.toFixed(1), "32.1", "نسبة الباقي الكلي منفصلة");
  assert.ok(Math.abs(m.remainingArea - 38168) < 1e-6);
});

test("النسبة المعروضة للأرقام بالمتر المربع: فضلة 3.27 + هالك 0.54 = باقي 3.81", () => {
  const m = U.wasteMetrics(REF.totalArea, REF.totalFullArea, REF.usefulOffcut, REF.actualWaste);
  assert.equal(m.displayActualM2.toFixed(2), "0.54");
  assert.equal(m.displayUsefulM2.toFixed(2), "3.27");
  assert.equal(m.displayFullM2.toFixed(2), "11.91");
  assert.equal(m.displayRemainingM2.toFixed(2), "3.81");
  assert.notEqual(m.actualWastePct.toFixed(1), "32.1", "التسمية القديمة الغلط اتشالت");
});

test("حالة صفر ألواح: كل النسب = 0 بدون قسمة على صفر", () => {
  const m = U.wasteMetrics(100, 0, 0, 0);
  assert.equal(m.utilizationPct, 0);
  assert.equal(m.actualWastePct, 0);
  assert.equal(m.actualWastePctDisplay, 0);
  assert.equal(m.remainingPct, 0);
  assert.equal(m.remainingArea, 0);
});
