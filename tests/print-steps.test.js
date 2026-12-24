"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../js/packing.js");
const Print = require("../js/print.js");

function makePlan(l, w, n) {
  const rows = [{
    id: "p1", name: "جنب", l, w, n, mat: "بدن", grain: "auto",
    edge: "tr", groove: "b", edgeType: "body", note: "ملاحظة طويلة شوية للاختبار"
  }];
  const pieces = rows.flatMap(r => Array.from({ length: r.n }, (_, k) => ({ ...r, id: r.id + "-" + (k + 1) })));
  const packed = P.pack(pieces, 242, 120, 0.3, "auto");
  return {
    sheetL: 244, sheetW: 122, trim: 1, usableL: 242, usableW: 120,
    price: null, kerf: 0.3, grooveDist: 1, grooveThick: 0.6, direction: "auto",
    rows,
    groups: [{
      name: "بدن", sheetL: 244, sheetW: 122, trim: 1, usableL: 242, usableW: 120,
      price: null, kerf: 0.3, sheets: packed.sheets, tooBig: packed.tooBig
    }]
  };
}

function assertEveryStepHasCheck(html) {
  const steps = html.split('<div class="pp-step">').slice(1);
  assert.ok(steps.length > 0, "لازم يكون فيه خطوات قص مطبوعة");
  steps.forEach(block => {
    assert.match(block,
      /^<span class="pp-step-no">\d+<\/span><span class="pp-step-check" aria-hidden="true"><\/span><div class="pp-step-text">/,
      "كل خطوة لازم يكون جنبها مربع تأشير فاضي");
  });
  return steps.length;
}

function boardPages(html) {
  return html.split('<section class="print-page pp-board-page">').slice(1);
}

test("تسلسل القص المطبوع: مربع تأشير فاضي جنب كل خطوة", () => {
  const plan = makePlan(40, 30, 12);
  const html = Print.buildPlanHtml(plan, { mode: "full" });
  const seq = P.sequenceForSheet(plan.groups[0].sheets[0]);
  const stepCount = assertEveryStepHasCheck(html);
  assert.equal(stepCount, seq.cutCount);
  assert.equal((html.match(/class="pp-step-check"/g) || []).length, seq.cutCount);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

test("تسلسل القص المطبوع: مربعات التأشير تكمل على صفحات التكملة", () => {
  const plan = makePlan(30, 20, 30);
  const html = Print.buildPlanHtml(plan, { mode: "full" });
  const seq = P.sequenceForSheet(plan.groups[0].sheets[0]);
  const pages = boardPages(html);
  assert.ok(pages.length > 1, "المفروض التسلسل الطويل يكمل على أكتر من صفحة");
  assert.match(html, /pp-cont-head/);
  assert.equal(assertEveryStepHasCheck(html), seq.cutCount);
  assert.equal((html.match(/class="pp-step-check"/g) || []).length, seq.cutCount);
  const lastPage = pages[pages.length - 1];
  assert.match(lastPage, /<span class="pp-step-check" aria-hidden="true"><\/span>/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

test("وضع رسمة الألواح فقط: مفيش تسلسل قص ولا مربعات تأشير", () => {
  const plan = makePlan(40, 30, 12);
  const html = Print.buildPlanHtml(plan, { mode: "sheets_only" });
  assert.match(html, /pp-sheets-only-page/);
  assert.doesNotMatch(html, /class="pp-step"/);
  assert.doesNotMatch(html, /pp-step-check/);
});

test("عدد صفحات تسلسل القص ما زادش بعد إضافة مربعات التأشير", () => {
  const shortPlan = makePlan(40, 30, 12);
  const shortHtml = Print.buildPlanHtml(shortPlan, { mode: "full" });
  assert.ok(boardPages(shortHtml).length <= 3);
  assert.ok((shortHtml.match(/<section class="print-page/g) || []).length <= 4);

  const longPlan = makePlan(30, 20, 30);
  const longHtml = Print.buildPlanHtml(longPlan, { mode: "full" });
  assert.ok(boardPages(longHtml).length <= 5);
  assert.ok((longHtml.match(/<section class="print-page/g) || []).length <= 6);

  const xlongPlan = makePlan(15, 15, 60);
  const xlongHtml = Print.buildPlanHtml(xlongPlan, { mode: "full" });
  assert.ok(boardPages(xlongHtml).length <= 9);
  assert.ok((xlongHtml.match(/<section class="print-page/g) || []).length <= 10);
});
