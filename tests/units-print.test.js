"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const UE = require("../js/units-engine.js");
const U3 = require("../js/units-3d.js");
const Print = require("../js/print.js");

const GS = { grooveDist: 1, grooveThick: 6 };

const SAMPLE_UNITS = [
  { id: "b", type: "base_cabinet", name: "سفلية 80", w: 80, h: 72, d: 56, doors: 2, shelves: 1 },
  { id: "d", type: "drawer_unit", name: "أدراج 60", w: 60, h: 72, d: 56, drawerCount: 3 },
  { id: "cl", type: "corner_l", name: "زاوية L", w: 90, wLeft: 90, h: 72, d: 56, dLeft: 56, doors: 2, shelves: 1 },
  { id: "w", type: "wardrobe", name: "دولاب ملابس", w: 160, h: 210, d: 60, baysCount: 2, doorType: "hinged", doors: 4, shelvesPerBay: 3, rodsCount: 1, internalDrawers: 2 }
];

test("طباعة الوحدة: الرسم يفضل بزاوية المعاينة الافتراضية", () => {
  const unit = SAMPLE_UNITS[0];
  const expectedSvg = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
  const html = Print.buildUnitPageHtml(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
  assert.ok(html.includes(expectedSvg), "رسم الطباعة لازم يطابق زاوية المعاينة الافتراضية");
  const withViewOpts = Print.buildUnitPageHtml(unit, UE.DEFAULT_WORKSHOP, GS, {
    doorsOpen: false, yaw: 70, pitch: 55
  });
  assert.equal(withViewOpts, html, "زاوية المعاينة المؤقتة مش المفروض تأثر على الطباعة");
});

test("بطاقة الوحدة: صفحة A4 برسم ثلاثي الأبعاد ومقاسات وجدول مختصر", () => {
  const unit = SAMPLE_UNITS[0];
  const html = Print.buildUnitPageHtml(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
  assert.match(html, /^<section class="print-page pp-unit-page">/);
  assert.match(html, /<\/section>$/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
  assert.match(html, /<svg class="unit-3d-svg"/);
  assert.match(html, /بطاقة وحدة — سفلية 80/);
  assert.match(html, /الضلف مغلقة/);
  assert.match(html, /pp-dim/);
  ["العرض", "الارتفاع", "العمق", "80", "72", "56"].forEach(txt => assert.ok(html.includes(txt), "ناقص: " + txt));
  assert.match(html, /القطع المطلوبة \(9 قطع\)/);
  assert.match(html, /pp-unit-table/);
  assert.match(html, /الإكسسوارات:/);
  assert.match(html, /مفصلات عادية/);
  assert.match(html, /أرجل مطبخ/);
  assert.match(html, /مقابض/);
  assert.match(html, /دعامات أرفف/);

  const openHtml = Print.buildUnitPageHtml(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: true });
  assert.match(openHtml, /الضلف مفتوحة/);
  assert.notEqual(html, openHtml);
});

test("تجميع قطع الأدراج: 16 قطعة تختصر لـ 8 صفوف بدون أرقام #N", () => {
  const unit = SAMPLE_UNITS[1];
  const res = UE.generateUnitPieces(unit, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(res.pieces.length, 16);
  const rows = Print.groupUnitPieces(res.pieces);
  assert.equal(rows.length, 8);
  const front = rows.find(r => r.name === "وش درج");
  assert.ok(front);
  assert.equal(front.n, 3);
  assert.equal(rows.find(r => r.name === "قاع درج").n, 3);
  const html = Print.buildUnitPageHtml(unit, UE.DEFAULT_WORKSHOP, GS, {});
  assert.ok(html.includes("وش درج"));
  assert.ok(!html.includes("#1"));
  assert.ok(!html.includes("#2"));
});

test("بطاقة زاوية L: خمس بطاقات مقاسات", () => {
  const unit = SAMPLE_UNITS[2];
  const html = Print.buildUnitPageHtml(unit, UE.DEFAULT_WORKSHOP, GS, {});
  const dimCount = (html.match(/class="pp-dim"/g) || []).length;
  assert.equal(dimCount, 5);
  ["العرض", "الشمال", "الارتفاع", "عمق يمين", "عمق شمال"].forEach(name => {
    assert.ok(html.includes("<span>" + name + "</span>"), "ناقص: " + name);
  });
  assert.match(html, /pp-unit-dense/);
});

test("طباعة كل الوحدات: صفحة مستقلة لكل وحدة", () => {
  const html = Print.buildUnitsPrintHtml(SAMPLE_UNITS, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: true });
  const pages = html.match(/<section class="print-page pp-unit-page/g) || [];
  assert.equal(pages.length, SAMPLE_UNITS.length);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
  SAMPLE_UNITS.forEach(u => assert.ok(html.includes(u.name), "ناقص: " + u.name));

  const empty = Print.buildUnitsPrintHtml([], UE.DEFAULT_WORKSHOP, GS, {});
  assert.match(empty, /مفيش وحدات مضافة للطباعة/);
});

test("وحدة طويلة الجدول: تكملة على صفحة تانية بدون قطع ناقصة", () => {
  const unit = {
    id: "dmax", type: "drawer_unit", name: "أدراج 8", w: 80, h: 90, d: 58,
    drawerCount: 8, drawerMode: "custom", customHeights: "9,10,11,12,13,14,15,16"
  };
  const res = UE.generateUnitPieces(unit, UE.DEFAULT_WORKSHOP, GS);
  const rows = Print.groupUnitPieces(res.pieces);
  assert.ok(rows.length > 18);
  const html = Print.buildUnitPageHtml(unit, UE.DEFAULT_WORKSHOP, GS, {});
  const pages = html.match(/<section class="print-page pp-unit-page/g) || [];
  assert.equal(pages.length, 2);
  assert.match(html, /pp-unit-cont-page/);
  assert.match(html, /تكملة جدول القطع في الصفحة التالية/);
  assert.equal((html.match(/<td><b>/g) || []).length, rows.length);
  assert.match(html, /الإكسسوارات:/);
  assert.ok(html.lastIndexOf("pp-unit-foot") > html.indexOf("pp-unit-cont-page"));
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

test("وحدة غير صالحة للطباعة: صفحة برسالة خطأ بدون SVG", () => {
  const html = Print.buildUnitPageHtml({ type: "base_cabinet", name: "غلط", w: 80, h: 5, d: 56 }, UE.DEFAULT_WORKSHOP, GS, {});
  assert.match(html, /^<section class="print-page pp-unit-page">/);
  assert.match(html, /مش ممكن نطبع الوحدة دي/);
  assert.doesNotMatch(html, /<svg/);
});

test("بطاقة الوحدة: تعكس خيار العارضة الأمامية وقصر الضلف للمقبض البلتي", () => {
  const unit = {
    id: "bh", type: "base_cabinet", name: "سفلية بلت إن", w: 80, h: 72, d: 56, doors: 2, shelves: 1,
    railOrient: "flat", frontRailMode: "inset", frontRailInset: 4, doorShortenMode: "handle"
  };
  const html = Print.buildUnitPageHtml(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
  assert.match(html, /داخلة 4 سم/);
  assert.match(html, /نايمة/);
  assert.match(html, /مقصور 3.5 سم للمقبض البلتي/);
  assert.match(html, /مقبض بلت إن ألومنيوم/);
  assert.doesNotMatch(html, /<span class="pp-chip">مقابض /);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

test("بطاقة الوحدة: أدراج المقبض البلتي تعرض ملاحظة القصر ومقبض بلت إن ألومنيوم بدون مقابض عادية", () => {
  const unit = {
    id: "dh", type: "drawer_unit", name: "أدراج بلت إن", w: 60, h: 78, d: 56,
    drawerCount: 3, doorShortenMode: "handle"
  };
  const html = Print.buildUnitPageHtml(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
  assert.match(html, /مقصور 3.5 سم للمقبض البلتي/);
  assert.match(html, /مقبض بلت إن ألومنيوم/);
  assert.doesNotMatch(html, /<span class="pp-chip">مقابض /);
  assert.match(html, /<svg class="unit-3d-svg"/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

test("بطاقة وحدة: القرصة الخارجية تعرض اسمها ومقاسها وملاحظة بُعد المفحار", () => {
  const unit = {
    id: "kp", type: "chest_komod", name: "كومود قرصة", w: 100, h: 85, d: 45,
    topMode: "outside", frontOverhangCm: 3, sideOverhangCm: 2.5, backOverhangCm: 1.5,
    frontOverhangFrom: "face", topThicknessMm: 25, topEdge: "tl", backMode: "groove",
    openShelfH: 18, drawerCount: 3
  };
  const html = Print.buildUnitPageHtml(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
  assert.match(html, /<svg class="unit-3d-svg"/);
  assert.match(html, /قرصة/);
  assert.ok(html.includes("المفحار على بُعد 2.5 سم من الحرف الخلفي"));
  assert.ok(html.includes("105"));
  assert.ok(html.includes("51.5"));
  assert.ok(html.includes("مفحار: تحت"));
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});
