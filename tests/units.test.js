"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../js/utils.js");
const P = require("../js/packing.js");
const UE = require("../js/units-engine.js");
const Print = require("../js/print.js");

const GS = { grooveDist: 1, grooveThick: 6 };

test("علبة سفلية قياسية: المقاسات والتخصيم وشريط الحرف والمفحار", () => {
  const res = UE.generateUnitPieces({
    id: "u1", type: "base_cabinet", name: "سفلية 80", qty: 1,
    w: 80, h: 72, d: 56, doors: 2, shelves: 1
  }, UE.DEFAULT_WORKSHOP, GS);

  assert.equal(res.errors.length, 0);
  const byName = name => res.pieces.find(p => p.name === name);

  // قاعدة بكامل العرض، وش + مخين، مفحار خلف
  const base = byName("قاعدة");
  assert.equal(base.l, 80);
  assert.equal(base.w, 56);
  assert.equal(base.n, 1);
  assert.equal(base.edge, "trl");
  assert.equal(base.groove, "b");
  assert.equal(base.edgeType, "body");

  // جنبين فوق القاعدة (72 - 1.8 = 70.2)، وش + مخ فوق
  const side = byName("جنب");
  assert.equal(side.l, 70.2);
  assert.equal(side.w, 56);
  assert.equal(side.n, 2);
  assert.equal(side.edge, "tr");
  assert.equal(side.groove, "b");

  // عوارض 8 سم بين الجنبين
  const str = byName("عارضة علوية (أمامية/خلفية)");
  assert.equal(str.l, 76.4);
  assert.equal(str.w, 8);
  assert.equal(str.n, 2);
  assert.equal(str.edge, "t");

  // ضهر بمفحار القاعدة والجنبين ويصل لآخر العلبة من فوق (70.2 + 0.9 - 0.1 = 71.0)
  const back = byName("ضهر");
  assert.equal(back.l, 71);
  assert.equal(back.w, 78.1);

  // رف (76.4 - 0.2 = 76.2)، عمق (56 - 1 - 0.5 - 2 = 52.5)
  const shelf = byName("رف");
  assert.equal(shelf.l, 76.2);
  assert.equal(shelf.w, 52.5);
  assert.equal(shelf.edge, "t");

  // ضلفتين بخلوص 2 مم من كل اتجاه (72 - 0.4 = 71.6 × 40 - 0.4 = 39.6)
  const door = byName("ضلفة");
  assert.equal(door.l, 71.6);
  assert.equal(door.w, 39.6);
  assert.equal(door.n, 2);
  assert.equal(door.edge, "tbrl");
  assert.equal(door.edgeType, "door");

  // إكسسوارات
  assert.equal(res.accessories.hinges, 4);
  assert.equal(res.accessories.legs, 4);
  assert.equal(res.accessories.handles, 2);
  assert.equal(res.accessories.shelfPins, 4);
});

test("علبة علوية قياسية: أجناب كاملة وقاعدة وسقف بداخلهم وضهر مفحار 4 جهات", () => {
  const res = UE.generateUnitPieces({
    id: "u2", type: "upper_cabinet", name: "علوية 80", qty: 1,
    w: 80, h: 72, d: 32, doors: 2, shelves: 1
  }, UE.DEFAULT_WORKSHOP, GS);

  assert.equal(res.errors.length, 0);
  const byName = name => res.pieces.find(p => p.name === name);

  // جنبين بكامل الارتفاع، وش + مخين
  const side = byName("جنب");
  assert.equal(side.l, 72);
  assert.equal(side.w, 32);
  assert.equal(side.edge, "trl");
  assert.equal(side.groove, "b");

  // قاعدة وسقف بين الجنبين، وش فقط
  const base = byName("قاعدة");
  const top = byName("سقف");
  assert.equal(base.l, 76.4);
  assert.equal(base.edge, "t");
  assert.equal(base.groove, "b");
  assert.equal(top.l, 76.4);
  assert.equal(top.edge, "t");
  assert.equal(top.groove, "b");

  // ضهر بمفحار 4 جهات: (72 - 3.6 + 1.8 - 0.1 = 70.1) × 78.1
  const back = byName("ضهر");
  assert.equal(back.l, 70.1);
  assert.equal(back.w, 78.1);
  assert.equal(res.accessories.legs, 0);
});

test("الارتفاع الشامل للأرجل والعمق الشامل للضلفة وتخانات الضهر المخصصة", () => {
  const ws = UE.normalizeWorkshop({ ...UE.DEFAULT_WORKSHOP, backThickPreset: "8", legHeight: 12, includeToeKick: true });
  assert.equal(ws.tBackMm, 8);

  const res = UE.generateUnitPieces({
    id: "u3", type: "base_cabinet", name: "سفلية بالوزرة", qty: 2,
    w: 60, h: 84, d: 58, heightMode: "total", depthMode: "total", doors: 1, shelves: 1
  }, ws, GS);

  assert.equal(res.errors.length, 0);
  assert.equal(res.dim.netH, 72);
  assert.equal(res.dim.netD, 56);
  const side = res.pieces.find(p => p.name === "جنب");
  assert.equal(side.l, 70.2);
  assert.equal(side.n, 4); // 2 × qty 2

  const kick = res.pieces.find(p => p.name === "وزرة أمامية");
  assert.ok(kick);
  assert.equal(kick.l, 60);
  assert.equal(kick.w, 11.7);
  assert.equal(kick.n, 2);
});

test("وحدة أدراج: مقاسات مخصصة وتلسكوبي مقابل مخفي", () => {
  const res = UE.generateUnitPieces({
    id: "u4", type: "drawer_unit", name: "أدراج 60", qty: 1,
    w: 60, h: 72, d: 56, drawerCount: 3, drawerMode: "custom", customHeights: "16, 28, 28",
    runnerPreset: "telescopic", drawerBoxDMode: "45", drawerBottomMode: "groove"
  }, UE.DEFAULT_WORKSHOP, GS);

  assert.equal(res.errors.length, 0);
  const f1 = res.pieces.find(p => p.name === "وش درج #1");
  const f2 = res.pieces.find(p => p.name === "وش درج #2");
  assert.equal(f1.l, 59.6);
  assert.equal(f1.w, 15.6);
  assert.equal(f2.w, 27.6);

  // عرض صندوق الدرج = 56.4 - 2.6 = 53.8؛ أمام/خلف = 53.8 - 3.6 = 50.2
  const frontBack = res.pieces.find(p => p.name === "أمام وخلف صندوق درج #1");
  assert.equal(frontBack.l, 50.2);
  assert.equal(frontBack.w, 12); // 16 - 4
  assert.equal(frontBack.groove, "b");

  const bot = res.pieces.find(p => p.name === "قاع درج #1");
  // 45 - 3.6 + 1.8 - 0.1 = 43.1؛ 50.2 + 1.8 - 0.1 = 51.9
  assert.equal(bot.l, 43.1);
  assert.equal(bot.w, 51.9);

  assert.equal(res.accessories.runners.length, 3);
  assert.equal(res.accessories.handles, 3);
});

test("الدولاب الطولي ودولاب الملابس والزاوية L والعمياء والكومود والمكتبة", () => {
  // دولاب طولي
  const tall = UE.generateUnitPieces({
    id: "t1", type: "tall_cabinet", w: 60, h: 210, d: 58, tallLayout: "pantry", lowerH: 72, doors: 2
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(tall.errors.length, 0);
  assert.equal(tall.pieces.find(p => p.name === "جنب").l, 210);
  assert.ok(tall.pieces.find(p => p.name === "سقف"));

  // زاوية L
  const cl = UE.generateUnitPieces({
    id: "c1", type: "corner_l", w: 90, wLeft: 90, h: 72, d: 56, dLeft: 56, doors: 2, shelves: 1
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(cl.errors.length, 0);
  const clBase = cl.pieces.find(p => p.name === "قاعدة زاوية L");
  assert.equal(clBase.l, 90);
  assert.equal(clBase.w, 90);
  assert.match(clBase.note, /تفريغ زاوية L/);
  assert.equal(clBase.edge, "tl");
  assert.ok(cl.accessories.cornerHinges > 0);
  assert.ok(cl.accessories.bifoldHinges > 0);

  // زاوية عمياء
  const cb = UE.generateUnitPieces({
    id: "c2", type: "corner_blind", w: 105, h: 72, d: 56, blindW: 60, fillerW: 5, doors: 1
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(cb.errors.length, 0);
  assert.equal(cb.pieces.find(p => p.name === "ضلفة زاوية عمياء").w, 39.6); // (105 - 60 - 5) - 0.4

  // دولاب ملابس بأدراج داخلية
  const wr = UE.generateUnitPieces({
    id: "w1", type: "wardrobe", w: 160, h: 210, d: 60, baysCount: 2, doorType: "hinged", doors: 4, internalDrawers: 2
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(wr.errors.length, 0);
  // عرض القسم = (156.4 - 1.8) / 2 = 77.3؛ وش الدرج الداخلي مع إبعاد 2.5 لكل ناحية = 77.3 - 5 - 0.4 = 71.9
  const intDrw = wr.pieces.find(p => p.name.startsWith("داخلي — وش درج"));
  assert.equal(intDrw.l, 71.9);

  // حوض + فرن + كومود + مكتبة
  const sink = UE.generateUnitPieces({ id: "s1", type: "sink_cabinet", w: 80, h: 72, d: 56 }, UE.DEFAULT_WORKSHOP, GS);
  const oven = UE.generateUnitPieces({ id: "o1", type: "oven_unit", w: 60, h: 72, d: 56 }, UE.DEFAULT_WORKSHOP, GS);
  const chest = UE.generateUnitPieces({ id: "k1", type: "chest_komod", w: 55, h: 55, d: 45, openShelfH: 15, drawerCount: 2 }, UE.DEFAULT_WORKSHOP, GS);
  const tv = UE.generateUnitPieces({ id: "tv1", type: "bookcase_tv", w: 140, h: 55, d: 40, baysCount: 3, bottomDoors: 2, bottomDrawers: 2 }, UE.DEFAULT_WORKSHOP, GS);

  [sink, oven, chest, tv].forEach(r => {
    assert.equal(r.errors.length, 0);
    assert.ok(r.pieces.length >= 4);
  });

  // معاينة SVG
  const svg = UE.buildUnitSvg({ type: "drawer_unit", w: 60, h: 72, d: 56, drawerCount: 3 }, UE.DEFAULT_WORKSHOP, GS);
  assert.match(svg, /^<svg /);
  assert.match(svg, /60 سم/);
});

test("تجميع الوحدات وحساب أمتار شريط البدن والضلف كل نوع لوحده", () => {
  const all = UE.generateAllUnits([
    { id: "u1", type: "base_cabinet", w: 80, h: 72, d: 56, doors: 2, shelves: 1 }
  ], UE.DEFAULT_WORKSHOP, GS);

  const parsedRows = all.rows.map(r => ({
    name: r[0], l: r[1], w: r[2], n: r[3], mat: r[4], grain: r[5], edge: r[6], groove: r[7], edgeType: r[8]
  }));
  const byType = U.edgeMetersByType(parsedRows);
  assert.ok(byType.body > 0);
  assert.ok(byType.door > 0);
  assert.ok(Math.abs(byType.total - (byType.body + byType.door + byType.other)) < 1e-6);
});

test("الطباعة: خيار رسمة الألواح فقط يطبع مخططات الألواح بدون ملخص أو جداول أو تسلسل قص", () => {
  const rows = [
    { id: "p1", name: "جنب", l: 70.2, w: 56, n: 2, mat: "بدن", grain: "auto", edge: "tr", groove: "b", edgeType: "body", note: "" },
    { id: "p2", name: "قاعدة", l: 80, w: 56, n: 1, mat: "بدن", grain: "auto", edge: "trl", groove: "b", edgeType: "body", note: "" }
  ];
  const pieces = rows.flatMap(r => Array.from({ length: r.n }, (_, k) => ({ ...r, id: r.id + "-" + (k + 1) })));
  const packed = P.pack(pieces, 242, 120, 0.3, "auto");
  const plan = {
    sheetL: 244, sheetW: 122, trim: 1, usableL: 242, usableW: 120,
    price: null, kerf: 0.3, grooveDist: 1, grooveThick: 0.6, direction: "auto",
    rows,
    groups: [{
      name: "بدن", sheetL: 244, sheetW: 122, trim: 1, usableL: 242, usableW: 120, price: null, kerf: 0.3,
      sheets: packed.sheets, tooBig: packed.tooBig
    }]
  };

  const fullHtml = Print.buildPlanHtml(plan, { mode: "full" });
  assert.match(fullHtml, /pp-summary-page/);
  assert.match(fullHtml, /pp-cut-table/);
  assert.match(fullHtml, /تسلسل القص/);

  const sheetsOnlyHtml = Print.buildPlanHtml(plan, { mode: "sheets_only", packMultiple: false });
  assert.match(sheetsOnlyHtml, /pp-sheets-only-page/);
  assert.match(sheetsOnlyHtml, /pp-board-svg/);
  assert.doesNotMatch(sheetsOnlyHtml, /pp-summary-page/);
  assert.doesNotMatch(sheetsOnlyHtml, /pp-cut-table/);
  assert.doesNotMatch(sheetsOnlyHtml, /تسلسل القص/);

  // اختبار تجميع لوحين 244×122 في صفحة واحدة عند تفعيل packMultiple
  const twoSheetsPlan = {
    ...plan,
    groups: [{ ...plan.groups[0], sheets: [packed.sheets[0], packed.sheets[0]] }]
  };
  const packedPages = Print.buildPlanHtml(twoSheetsPlan, { mode: "sheets_only", packMultiple: true });
  assert.equal((packedPages.match(/class="print-page /g) || []).length, 1);
  assert.equal((packedPages.match(/class="pp-sheet-only-block"/g) || []).length, 2);
});

test("العوارض: خيارات التجميع (واقفة/نايمة) وإزاحة العارضة الأمامية", () => {
  const base = {
    id: "u1", type: "base_cabinet", name: "سفلية 80", qty: 1,
    w: 80, h: 72, d: 56, doors: 2, shelves: 1
  };
  const def = UE.generateUnitPieces(base, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(def.dim.railFlat, false);
  assert.equal(def.dim.frontRailInset, 0);
  const defRail = def.pieces.find(p => p.name === "عارضة علوية (أمامية/خلفية)");
  assert.match(defRail.note, /واقفة/);
  assert.match(defRail.note, /متحدة مع الوش/);

  // نايمة: نفس مقاس القطعة لكن اتجاه التجميع يتغير
  const flat = UE.generateUnitPieces({ ...base, railOrient: "flat" }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(flat.errors.length, 0);
  assert.equal(flat.dim.railFlat, true);
  assert.equal(flat.dim.railDepth, 8);
  const flatRail = flat.pieces.find(p => p.name === "عارضة علوية (أمامية/خلفية)");
  assert.equal(flatRail.l, 76.4);
  assert.equal(flatRail.w, 8);
  assert.match(flatRail.note, /نايمة/);

  // العارضة الأمامية داخلة بمسافة اختيارية
  const inset = UE.generateUnitPieces({ ...base, frontRailMode: "inset", frontRailInset: 4 }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(inset.errors.length, 0);
  assert.equal(inset.dim.frontRailInset, 4);
  assert.match(inset.pieces.find(p => p.name === "عارضة علوية (أمامية/خلفية)").note, /داخلة 4 سم/);

  // المسافة الافتراضية عند اختيار داخلة = 3.5 سم
  const insetDefault = UE.validateUnit({ ...base, frontRailMode: "inset" }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(insetDefault.dim.frontRailInset, 3.5);

  // مسافة أكبر من عمق العلبة ترفض
  const bad = UE.validateUnit({ ...base, frontRailMode: "inset", frontRailInset: 60 }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some(e => e.includes("العارضة الأمامية")));
});

test("قصر الضلف للمقبض البلتي: 3.5 سم افتراضيًا وقابل للتعديل", () => {
  const base = {
    id: "u1", type: "base_cabinet", name: "سفلية 80", qty: 1,
    w: 80, h: 72, d: 56, doors: 2, shelves: 1
  };
  const res = UE.generateUnitPieces({ ...base, doorShortenMode: "handle" }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(res.errors.length, 0);
  assert.equal(res.dim.doorShorten, 3.5);
  const door = res.pieces.find(p => p.name === "ضلفة");
  assert.equal(door.l, 68.1); // 71.6 - 3.5
  assert.equal(door.w, 39.6);
  assert.match(door.note, /مقصور 3.5 سم/);
  assert.equal(res.accessories.handles, 0);
  assert.equal(res.accessories.builtInHandleCm, 79.2);

  const custom = UE.generateUnitPieces({ ...base, doorShortenMode: "handle", doorShortenCm: 5 }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(custom.dim.doorShorten, 5);
  assert.equal(custom.pieces.find(p => p.name === "ضلفة").l, 66.6);

  // ضلف قلاب: الضلفة العلوية فقط هي اللي تتقصر
  const flip = UE.generateUnitPieces({
    id: "u2", type: "upper_cabinet", name: "علوية قلاب", qty: 1,
    w: 80, h: 72, d: 32, doors: 2, shelves: 1, doorType: "flip", doorShortenMode: "handle"
  }, UE.DEFAULT_WORKSHOP, GS);
  const flipPieces = flip.pieces.filter(p => p.name === "ضلفة قلاب");
  assert.equal(flipPieces.length, 2);
  assert.equal(flipPieces.find(p => p.n === 1).w, 32.1);
  assert.equal(flipPieces.find(p => p.n === 1 && !/مقصور/.test(p.note)).w, 35.6);
  assert.equal(flip.accessories.handles, 1);
  assert.equal(flip.accessories.builtInHandleCm, 79.6);

  // ضلف جرار
  const slide = UE.generateUnitPieces({
    id: "u3", type: "wardrobe", name: "دولاب سحاب", qty: 1,
    w: 160, h: 210, d: 60, baysCount: 2, doorType: "sliding", doors: 2, shelvesPerBay: 2, rodsCount: 1,
    doorShortenMode: "handle"
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(slide.errors.length, 0);
  assert.equal(slide.pieces.find(p => p.name === "ضلفة جرار").l, 202.5); // 210 - 4 - 3.5

  // مقدار قصر أكبر من الارتفاع يرفض
  const bad = UE.validateUnit({ ...base, doorShortenMode: "handle", doorShortenCm: 80 }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some(e => e.includes("قصر الضلف")));
});
