"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Print = require("../js/print.js");

const PLAN = {
  workshop: { minOffcutCm: 15 },
  groups: [{
    name: "بدون خامة",
    sheets: [
      { items: [{ id: "p1-1", name: "جنب", l: 200, w: 60, x: 0, y: 0, rot: false }, { id: "p2-1", name: "رف", l: 100, w: 50, x: 0, y: 61, rot: false }] },
      { items: [{ id: "p3-1", name: "ضلفة", l: 198, w: 59, x: 0, y: 0, rot: false }] }
    ]
  }]
};

test("الترقيم الموحّد: مرجع «لوح – قطعة» لكل قطعة موزعة", () => {
  const placements = Print.buildPlacements(PLAN);
  assert.deepEqual(placements["p1-1"], { sheet: 1, piece: 1 });
  assert.deepEqual(placements["p2-1"], { sheet: 1, piece: 2 });
  assert.deepEqual(placements["p3-1"], { sheet: 2, piece: 1 });

  const rows = [
    { name: "جنب", l: 200, w: 60, n: 1, grain: "auto", edge: "", groove: "" },
    { name: "رف", l: 100, w: 50, n: 2, grain: "auto", edge: "", groove: "" }
  ];
  const html = Print.buildLabelsHtml(rows, 1, 6, placements);
  assert.match(html, /لوح 1 – قطعة 1/, "ملصق القطعة الموزعة");
  assert.match(html, /لوح 1 – قطعة 2/);
  assert.match(html, /مش موزعة/, "النسخة اللي مش في الخطة");
  assert.match(html, /1 \/ 2/, "عدد النسخ لسه ظاهر");
});
