"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../js/utils.js");
const V = require("../js/validation.js");
const P = require("../js/packing.js");

// السيناريو المرجعي من اتفاق الشغل:
// لوح 244×122، شفرة 3مم، تنظيف حروف 1سم.
// جنب 200×60 ×2، رف 116×55 ×3، ضلفة 198×59 ×2، سقف وقاعدة 120×60 ×2.
// النتيجة الصح: 4 ألواح، 9/9 قطع، استغلال 67.9%.
const SETTINGS = {
  sheetL: "244", sheetW: "122", kerf: "3", trim: "1",
  price: "", grooveDist: "1", grooveThick: "6", direction: "auto"
};
const PIECES = [
  ["جنب", 200, 60, 2],
  ["رف", 116, 55, 3],
  ["ضلفة", 198, 59, 2],
  ["سقف وقاعدة", 120, 60, 2]
];

function expand(defs) {
  const pieces = [];
  defs.forEach(([name, l, w, n], ri) => {
    for (let k = 0; k < n; k++) pieces.push({
      id: "p" + (ri + 1) + "-" + (k + 1), name, l, w, grain: "auto", edge: "", groove: ""
    });
  });
  return pieces;
}

function packScenario(defs) {
  const { s, errors } = V.parseSettings(SETTINGS);
  assert.deepEqual(errors, []);
  const pieces = expand(defs);
  const res = P.pack(pieces, s.usableL, s.usableW, s.kerf, s.direction);
  const placed = res.sheets.reduce((n, sh) => n + sh.items.length, 0);
  const pieceArea = res.sheets.reduce((a, sh) => a + sh.items.reduce((x, p) => x + p.l * p.w, 0), 0);
  const fullArea = res.sheets.length * s.sheetL * s.sheetW;
  const usePct = fullArea > 0 ? 100 - (100 - pieceArea / fullArea * 100) : 0;
  return { s, pieces, res, placed, pieceArea, usePct };
}

test("السيناريو المرجعي: 4 ألواح، 9/9 قطع، استغلال 67.9%", () => {
  const { s, pieces, res, placed, usePct } = packScenario(PIECES);
  assert.equal(s.kerf, 0.3);
  assert.equal(s.usableL, 242);
  assert.equal(s.usableW, 120);
  assert.equal(pieces.length, 9);
  assert.equal(res.sheets.length, 4, "عدد الألواح");
  assert.equal(placed, 9, "كل القطع اتوزعت");
  assert.equal(res.tooBig.length, 0);
  assert.equal(usePct.toFixed(1), "67.9", "نسبة الاستغلال المعروضة");
});

test("السيناريو المرجعي: قطعة 300 سم تظهر «غير موزعة» وباقي الخطة يتحسب", () => {
  const defs = PIECES.concat([["ضلع كبير", 300, 50, 1]]);
  const { res, placed } = packScenario(defs);
  assert.equal(res.tooBig.length, 1);
  assert.equal(res.tooBig[0].name, "ضلع كبير");
  assert.match(res.tooBig[0].reason, /أكبر من المقاس/);
  assert.equal(res.sheets.length, 4, "باقي القطع لسه 4 ألواح");
  assert.equal(placed, 9, "التسعة قطع الأصلية اتوزعت");
});

test("إدخال 120,5 يتحول 120.5 (فاصلة عشرية عربية أو غربية)", () => {
  assert.equal(U.num("120,5"), 120.5);
  assert.equal(U.num("١٢٠٫٥"), 120.5);
  assert.equal(U.num("120.5"), 120.5);
  const { s, errors } = V.parseSettings({ ...SETTINGS, sheetL: "120,5" });
  assert.deepEqual(errors, []);
  assert.equal(s.sheetL, 120.5);
});
