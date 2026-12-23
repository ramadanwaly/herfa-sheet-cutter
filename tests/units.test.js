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

test("قصر وشوش الأدراج للمقبض البلتي: 3.5 سم، معادلة الصندوق، والقيم القابلة للتعديل", () => {
  const base = {
    id: "du", type: "drawer_unit", name: "أدراج 78", qty: 1,
    w: 60, h: 78, d: 56, drawerCount: 3
  };
  const res = UE.generateUnitPieces({ ...base, doorShortenMode: "handle" }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(res.errors.length, 0);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.dim.doorShorten, 3.5);

  // وش الدرج: 26 - 3.5 - 0.4 = 22.1 سم
  const fronts = res.pieces.filter(p => p.name.startsWith("وش درج"));
  assert.equal(fronts.length, 3);
  fronts.forEach(f => {
    assert.equal(f.l, 59.6);
    assert.equal(f.w, 22.1);
    assert.match(f.note, /مقصور 3.5 سم للمقبض البلتي/);
  });

  // صندوق الدرج التلقائي: ((78 - 1.8) ÷ 3) - 7 - 2.5 - 0.4 = 15.5 سم
  const boxSides = res.pieces.filter(p => p.name.startsWith("جنب صندوق درج"));
  const boxFrontBack = res.pieces.filter(p => p.name.startsWith("أمام وخلف صندوق درج"));
  assert.equal(boxSides.length, 3);
  boxSides.forEach(p => assert.equal(p.w, 15.5));
  boxFrontBack.forEach(p => assert.equal(p.w, 15.5));

  // الإكسسوارات: مفيش مقابض عادية، ومقبض بلت إن بطول مجموع عرض الأوشحة
  assert.equal(res.accessories.handles, 0);
  assert.equal(res.accessories.builtInHandleCm, 178.8);
  assert.equal(res.accessories.runners.length, 3);

  // مقدار قصر مخصص يغيّر الوش فقط، والصندوق يفضل على معادلة البلتي
  const customShorten = UE.generateUnitPieces({
    ...base, doorShortenMode: "handle", doorShortenCm: 5
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(customShorten.errors.length, 0);
  const customFronts = customShorten.pieces.filter(p => p.name.startsWith("وش درج"));
  customFronts.forEach(f => {
    assert.equal(f.w, 20.6);
    assert.match(f.note, /مقصور 5 سم للمقبض البلتي/);
  });
  customShorten.pieces.filter(p => p.name.startsWith("جنب صندوق درج")).forEach(p => assert.equal(p.w, 15.5));

  // ارتفاع صندوق مخصص لا يتأثر بالقصر/المعادلة
  const customBox = UE.generateUnitPieces({
    ...base, doorShortenMode: "handle", drawerBoxHMode: "custom", drawerBoxH: 12
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(customBox.errors.length, 0);
  customBox.pieces.filter(p => p.name.startsWith("جنب صندوق درج")).forEach(p => assert.equal(p.w, 12));
  customBox.pieces.filter(p => p.name.startsWith("وش درج")).forEach(p => assert.equal(p.w, 22.1));

  // قيم القطاع والمجرى والخلوص الافتراضية وقابليتها للتعديل من إعدادات الورشة
  assert.equal(UE.DEFAULT_WORKSHOP.drawerHandleProfileCm, 7);
  assert.equal(UE.DEFAULT_WORKSHOP.drawerRunnerHeightCm, 2.5);
  assert.equal(UE.DEFAULT_WORKSHOP.drawerHandleGapCm, 0.4);
  const ws = UE.normalizeWorkshop({
    ...UE.DEFAULT_WORKSHOP, drawerHandleProfileCm: 6, drawerRunnerHeightCm: 2, drawerHandleGapCm: 0.5
  });
  assert.equal(ws.drawerHandleProfileCm, 6);
  assert.equal(ws.drawerRunnerHeightCm, 2);
  assert.equal(ws.drawerHandleGapCm, 0.5);
  const wsRes = UE.generateUnitPieces({ ...base, doorShortenMode: "handle" }, ws, GS);
  assert.equal(wsRes.errors.length, 0);
  // 26 - 0.6 - 6 - 2 - 0.5 = 16.9 سم
  wsRes.pieces.filter(p => p.name.startsWith("جنب صندوق درج")).forEach(p => assert.equal(p.w, 16.9));
});

test("قصر الأوشحة يطبق على الكومود ودرج الفرن وأدراج المكتبة ولا يمس الأدراج الداخلية للدولاب", () => {
  // كومود: مساحة الأدراج = 60 - 10 - 1.8 = 48.2؛ كل درج 24.1
  const chest = UE.generateUnitPieces({
    id: "k", type: "chest_komod", name: "كومود", qty: 1,
    w: 55, h: 60, d: 45, openShelfH: 10, drawerCount: 2, doorShortenMode: "handle"
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(chest.errors.length, 0);
  const chestFronts = chest.pieces.filter(p => p.name.startsWith("وش درج"));
  assert.equal(chestFronts.length, 2);
  chestFronts.forEach(f => {
    assert.equal(f.l, 54.6);
    assert.equal(f.w, 20.2); // 24.1 - 3.5 - 0.4
    assert.match(f.note, /مقصور 3.5 سم/);
  });
  // 24.1 - 0.9 - 7 - 2.5 - 0.4 = 13.3
  chest.pieces.filter(p => p.name.startsWith("جنب صندوق درج")).forEach(p => {
    assert.equal(p.w, 13.3);
    assert.equal(p.n, 2);
  });
  assert.equal(chest.accessories.handles, 0);
  assert.equal(chest.accessories.builtInHandleCm, 109.2);

  // درج أسفل الفرن: 90 - 3.6 - 59 = 27.4
  const oven = UE.generateUnitPieces({
    id: "o", type: "oven_unit", name: "فرن", qty: 1,
    w: 60, h: 90, d: 56, doorShortenMode: "handle"
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(oven.errors.length, 0);
  const ovenFront = oven.pieces.find(p => p.name === "أسفل الفرن — وش درج");
  assert.ok(ovenFront);
  assert.equal(ovenFront.l, 59.6);
  assert.equal(ovenFront.w, 23.5); // 27.4 - 3.5 - 0.4
  assert.match(ovenFront.note, /مقصور 3.5 سم للمقبض البلتي/);
  // 27.4 - 1.8 - 7 - 2.5 - 0.4 = 15.7
  assert.equal(oven.pieces.find(p => p.name === "أسفل الفرن — جنب صندوق درج").w, 15.7);
  assert.equal(oven.accessories.handles, 0);
  assert.equal(oven.accessories.builtInHandleCm, 59.6);

  // أدراج مكتبة TV السفلية (بدون ضلف سفلية): 55 ÷ 2 = 27.5
  const tv = UE.generateUnitPieces({
    id: "tv", type: "bookcase_tv", name: "مكتبة", qty: 1,
    w: 140, h: 55, d: 40, baysCount: 3, bottomDoors: 0, bottomDrawers: 2, doorShortenMode: "handle"
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(tv.errors.length, 0);
  const tvFronts = tv.pieces.filter(p => p.name.startsWith("وش درج"));
  assert.equal(tvFronts.length, 2);
  tvFronts.forEach(f => {
    assert.equal(f.l, 139.6);
    assert.equal(f.w, 23.6); // 27.5 - 3.5 - 0.4
    assert.match(f.note, /مقصور 3.5 سم/);
  });
  // 27.5 - 0.9 - 7 - 2.5 - 0.4 = 16.7
  tv.pieces.filter(p => p.name.startsWith("جنب صندوق درج")).forEach(p => assert.equal(p.w, 16.7));
  assert.equal(tv.accessories.handles, 0);
  assert.equal(tv.accessories.builtInHandleCm, 279.2);

  // الأدراج الداخلية في الدولاب ورا الضلف لا تتأثر بالقصر ولا تدخل في مقبض البلت إن
  const wardrobe = UE.generateUnitPieces({
    id: "w", type: "wardrobe", name: "دولاب", qty: 1,
    w: 160, h: 210, d: 60, baysCount: 2, doorType: "hinged", doors: 2, internalDrawers: 2,
    doorShortenMode: "handle"
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(wardrobe.errors.length, 0);
  const internalFronts = wardrobe.pieces.filter(p => p.name.startsWith("داخلي — وش درج"));
  assert.equal(internalFronts.length, 2);
  internalFronts.forEach(f => {
    assert.equal(f.w, 17.6); // 18 - 0.4 زي ما هو
    assert.equal(f.note, "");
  });
  wardrobe.pieces.filter(p => p.name.startsWith("داخلي — جنب صندوق درج")).forEach(p => {
    assert.equal(p.w, 14); // 18 - 4 زي ما هو
  });
  assert.equal(wardrobe.accessories.handles, 2); // مقابض الأدراج الداخلية فقط
  assert.equal(wardrobe.accessories.builtInHandleCm, 159.2); // الضلف فقط
});

test("تحقق قصر الأوشحة: رفض وش أو صندوق تلقائي غير صالح وتحذير أقل من 8 سم", () => {
  // وش درج يختفي بعد القصر
  const badFront = UE.validateUnit({
    id: "d1", type: "drawer_unit", w: 60, h: 78, d: 56, drawerCount: 3,
    doorShortenMode: "handle", doorShortenCm: 30
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(badFront.ok, false);
  assert.ok(badFront.errors.some(e => e.includes("قصر وشوش الأدراج")));

  // صندوق تلقائي بالسالب: 42 ÷ 6 = 7؛ 7 - 0.3 - 7 - 2.5 - 0.4 = -3.2
  const tooSmallBoxUnit = {
    id: "d2", type: "drawer_unit", w: 60, h: 42, d: 56, drawerCount: 6, doorShortenMode: "handle"
  };
  const tooSmallBox = UE.validateUnit(tooSmallBoxUnit, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(tooSmallBox.ok, false);
  assert.ok(tooSmallBox.errors.some(e => e.includes("صندوق الدرج")));

  // نفس الوحدة مع صندوق مخصص تفضل صالحة
  const customBox = UE.validateUnit({
    ...tooSmallBoxUnit, drawerBoxHMode: "custom", drawerBoxH: 10
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(customBox.ok, true);
  assert.ok(!customBox.warnings.some(w => w.includes("صندوق الدرج")));

  // تحذير أقل من 8 سم بدون منع: 72 ÷ 4 = 18؛ 18 - 0.45 - 7 - 2.5 - 0.4 = 7.65
  const low = UE.validateUnit({
    id: "d3", type: "drawer_unit", w: 60, h: 72, d: 56, drawerCount: 4, doorShortenMode: "handle"
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(low.ok, true);
  assert.ok(low.warnings.some(w => w.includes("صندوق الدرج") && w.includes("8")));
});

test("معاينة 2D: وش الدرج يظهر مقصوصًا وفوقه شريط ألومنيوم بدل المقبض العادي", () => {
  const base = {
    id: "d2d", type: "drawer_unit", w: 60, h: 78, d: 56, drawerCount: 3
  };
  const normal = UE.buildUnitSvg(base, UE.DEFAULT_WORKSHOP, GS);
  const builtIn = UE.buildUnitSvg({ ...base, doorShortenMode: "handle" }, UE.DEFAULT_WORKSHOP, GS);
  assert.match(normal, /^<svg /);
  assert.match(builtIn, /^<svg /);
  assert.notEqual(normal, builtIn);
  assert.equal((normal.match(/stroke="#4C2D17" stroke-width="2\.4"/g) || []).length, 3);
  assert.doesNotMatch(builtIn, /stroke="#4C2D17" stroke-width="2\.4"/);
  assert.equal((builtIn.match(/fill="#BFC2C6"/g) || []).length, 3);
  assert.doesNotMatch(normal, /fill="#BFC2C6"/);
  assert.doesNotMatch(builtIn, /NaN|undefined|Infinity/);

  const chest = UE.buildUnitSvg({
    id: "k2d", type: "chest_komod", w: 55, h: 60, d: 45, openShelfH: 10,
    drawerCount: 2, doorShortenMode: "handle"
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal((chest.match(/fill="#BFC2C6"/g) || []).length, 2);
  assert.doesNotMatch(chest, /NaN|undefined|Infinity/);
});

test("القرصة: الوضع الداخلي والشغلانات القديمة بدون الحقول الجديدة زي الأصل", () => {
  const oldChest = {
    id: "k0", type: "chest_komod", w: 100, h: 85, d: 45,
    openShelfH: 18, drawerCount: 3, backMode: "groove"
  };
  const norm = UE.normalizeUnit(oldChest, UE.DEFAULT_WORKSHOP);
  assert.equal(norm.topMode, "inside");
  assert.equal(norm.frontOverhangCm, 0);
  assert.equal(norm.sideOverhangCm, 0);
  assert.equal(norm.backOverhangCm, 0);
  assert.equal(norm.frontOverhangFrom, "face");
  assert.equal(norm.topThicknessMm, "");
  assert.equal(norm.topEdge, "trl");

  const oldRes = UE.generateUnitPieces(oldChest, UE.DEFAULT_WORKSHOP, GS);
  const insideRes = UE.generateUnitPieces({
    ...oldChest, topMode: "inside", frontOverhangCm: 5, sideOverhangCm: 4,
    backOverhangCm: 3, topThicknessMm: 25, topEdge: "b"
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(oldRes.errors.length, 0);
  assert.deepEqual(oldRes.pieces, insideRes.pieces);
  assert.equal(oldRes.dim.sideH, 85);
  assert.equal(oldRes.dim.innerH, 81.4);
  assert.equal(oldRes.pieces.find(p => p.name === "جنب").l, 85);
  const top = oldRes.pieces.find(p => p.name === "سقف");
  assert.ok(top);
  assert.equal(top.l, 96.4);
  assert.equal(top.w, 45);
  assert.equal(top.edge, "t");
  assert.equal(top.groove, "b");
  assert.equal(top.note, "");
  assert.equal(oldRes.pieces.find(p => p.name === "ضهر").l, 83.1);
  const front = oldRes.pieces.find(p => p.name.startsWith("وش درج"));
  assert.equal(front.l, 99.6);
  assert.equal(front.w, 21.33); // (85 - 18 - 1.8) ÷ 3 = 21.73 - 0.4

  const oldTv = {
    id: "tv0", type: "bookcase_tv", w: 140, h: 55, d: 40,
    baysCount: 3, shelvesPerBay: 1, bottomDoors: 2, bottomDrawers: 2
  };
  const tvOld = UE.generateUnitPieces(oldTv, UE.DEFAULT_WORKSHOP, GS);
  const tvInside = UE.generateUnitPieces({
    ...oldTv, topMode: "inside", sideOverhangCm: 5, frontOverhangCm: 4, topThicknessMm: 30
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(tvOld.errors.length, 0);
  assert.deepEqual(tvOld.pieces, tvInside.pieces);
  const tvTop = tvOld.pieces.find(p => p.name === "سقف");
  assert.equal(tvTop.l, 136.4);
  assert.equal(tvTop.w, 40);
  assert.equal(tvOld.pieces.find(p => p.name === "ضلفة").l, 54.6);
});

test("القرصة الخارجية: كومود بحساب من الوش وتخانة مختلفة ومفحار ورف مفتوح", () => {
  const res = UE.generateUnitPieces({
    id: "ko", type: "chest_komod", w: 100, h: 85, d: 45,
    topMode: "outside", frontOverhangCm: 3, sideOverhangCm: 2.5, backOverhangCm: 1.5,
    frontOverhangFrom: "face", topThicknessMm: 25, topEdge: "tl", backMode: "groove",
    openShelfH: 18, drawerCount: 3, drawerMode: "equal"
  }, UE.DEFAULT_WORKSHOP, GS);

  assert.equal(res.errors.length, 0);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.dim.tTop, 2.5);
  assert.equal(res.dim.sideH, 82.5); // 85 - 2.5
  assert.equal(res.dim.innerH, 80.7); // 85 - 2.5 - 1.8
  assert.equal(res.dim.topL, 105); // 100 + 2 × 2.5
  assert.equal(res.dim.topW, 51.5); // 45 + 1.5 + 3 + 1.8 + 0.2
  assert.equal(res.dim.topGrooveDist, 2.5); // 1 + 1.5

  const side = res.pieces.find(p => p.name === "جنب");
  assert.equal(side.l, 82.5);
  assert.equal(side.w, 45);
  assert.equal(side.n, 2);
  assert.equal(side.edge, "tl");
  assert.equal(side.groove, "b");

  const base = res.pieces.find(p => p.name === "قاعدة");
  assert.equal(base.l, 96.4);
  assert.equal(base.w, 45);
  assert.equal(base.edge, "t");
  assert.equal(base.groove, "b");

  assert.equal(res.pieces.some(p => p.name === "سقف"), false);
  assert.equal(res.pieces.some(p => p.name.includes("عارضة")), false);
  const top = res.pieces.find(p => p.name === "قرصة");
  assert.ok(top);
  assert.equal(top.l, 105);
  assert.equal(top.w, 51.5);
  assert.equal(top.n, 1);
  assert.equal(top.edge, "tl");
  assert.equal(top.groove, "b");
  assert.equal(top.note, "المفحار على بُعد 2.5 سم من الحرف الخلفي");

  const back = res.pieces.find(p => p.name === "ضهر");
  assert.equal(back.l, 82.4); // 80.7 + 2×0.9 - 0.1
  assert.equal(back.w, 98.1); // 96.4 + 1.8 - 0.1

  const shelf = res.pieces.find(p => p.name === "رف فاصل علوي");
  assert.equal(shelf.l, 96.4);
  assert.equal(shelf.w, 45);

  const fronts = res.pieces.filter(p => p.name.startsWith("وش درج"));
  assert.equal(fronts.length, 3);
  fronts.forEach(f => {
    assert.equal(f.l, 99.6);
    assert.equal(f.w, 21.1); // (85 - 2.5 - 18) ÷ 3 = 21.5 - 0.4
  });
  res.pieces.filter(p => p.name.startsWith("جنب صندوق درج")).forEach(p => assert.equal(p.w, 17.5));
  assert.equal(res.accessories.handles, 3);
});

test("القرصة الخارجية: البروز من حرف العلبة والتخانة الافتراضية وتحذير عدم ظهور البروز", () => {
  const base = {
    id: "kc", type: "chest_komod", w: 100, h: 85, d: 45,
    topMode: "outside", frontOverhangCm: 1.5, sideOverhangCm: 0, backOverhangCm: 0,
    frontOverhangFrom: "carcass", topThicknessMm: "", topEdge: "trl", backMode: "groove",
    openShelfH: 18, drawerCount: 3
  };
  const res = UE.generateUnitPieces(base, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(res.errors.length, 0);
  assert.equal(res.dim.tTop, 1.8);
  assert.equal(res.dim.topW, 46.5); // 45 + 1.5 بدون تخانة وش
  assert.equal(res.dim.sideH, 83.2);
  assert.equal(res.dim.innerH, 81.4);
  assert.equal(res.dim.topGrooveDist, 1);
  const top = res.pieces.find(p => p.name === "قرصة");
  assert.equal(top.l, 100);
  assert.equal(top.w, 46.5);
  assert.equal(top.edge, "trl");
  assert.equal(top.note, "المفحار على بُعد 1 سم من الحرف الخلفي");
  assert.equal(res.pieces.find(p => p.name === "ضهر").l, 83.1);
  assert.ok(res.warnings.some(w => w.includes("البروز مش هيبان قدام الوش")
    && w.includes("البروز الأمامي (1.5 سم)") && w.includes("2 سم")));

  // أقل من أو يساوي تخانة الوش + الخلوص (2 سم) يحذر
  const equal = UE.validateUnit({ ...base, frontOverhangCm: 2 }, UE.DEFAULT_WORKSHOP, GS);
  assert.ok(equal.warnings.some(w => w.includes("البروز مش هيبان قدام الوش")));

  // أكبر من 2 سم: البروز يظهر قدام الوش ومفيش تحذير
  const larger = UE.generateUnitPieces({ ...base, frontOverhangCm: 2.1 }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(larger.errors.length, 0);
  assert.equal(larger.warnings.length, 0);
  assert.equal(larger.dim.topW, 47.1); // 45 + 2.1
  assert.equal(larger.pieces.find(p => p.name === "قرصة").w, 47.1);

  // من الوش: مفيش تحذير حتى لو البروز الرقمي صغير
  const fromFace = UE.validateUnit({ ...base, frontOverhangFrom: "face" }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(fromFace.warnings.length, 0);
  // مكتبة TV بدون ضلف/أدراج أمامية: مفيش تحذير
  const tvNoFronts = UE.validateUnit({
    id: "tvnf", type: "bookcase_tv", w: 140, h: 55, d: 40,
    topMode: "outside", frontOverhangCm: 1, frontOverhangFrom: "carcass", bottomDoors: 0, bottomDrawers: 0
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(tvNoFronts.ok, true);
  assert.equal(tvNoFronts.warnings.length, 0);
});

test("القرصة الخارجية: تعديلات التجميع السفلي والعوارض وشريط الأجناب التلقائي واليدوي", () => {
  const baseUnit = {
    id: "kb", type: "chest_komod", w: 90, h: 80, d: 50,
    assembly: "base", topType: "stretchers", stretcherW: 100, railOrient: "flat",
    topMode: "outside", frontOverhangCm: 2, sideOverhangCm: 1, backOverhangCm: 0.5,
    frontOverhangFrom: "face", topThicknessMm: 20, topEdge: "t", sideEdgeMode: "auto",
    backMode: "groove", drawerCount: 2
  };
  const res = UE.generateUnitPieces(baseUnit, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(res.errors.length, 0); // تحقق العوارض يتجاهل في الوضع الخارجي
  assert.equal(res.dim.sideH, 76.2); // التجميع السفلي: 80 - 2 - 1.8
  assert.equal(res.dim.innerH, 76.2);
  assert.equal(res.dim.tTop, 2);
  const side = res.pieces.find(p => p.name === "جنب");
  assert.equal(side.l, 76.2);
  assert.equal(side.edge, "t"); // تلقائي للتجميع السفلي
  assert.equal(side.groove, "b");
  assert.equal(res.pieces.find(p => p.name === "قاعدة").l, 90);
  assert.equal(res.pieces.find(p => p.name === "قاعدة").edge, "trl");
  const top = res.pieces.find(p => p.name === "قرصة");
  assert.equal(top.l, 92);
  assert.equal(top.w, 54.5); // 50 + 0.5 + 2 + 1.8 + 0.2
  assert.equal(top.edge, "t");
  assert.equal(top.note, "المفحار على بُعد 1.5 سم من الحرف الخلفي");
  assert.equal(res.pieces.find(p => p.name === "ضهر").l, 77.9);
  assert.equal(res.pieces.some(p => p.name.includes("عارضة")), false);
  assert.equal(res.pieces.some(p => p.name === "سقف"), false);

  // نفس الوحدة داخليًا: العارضة الأعرض من العمق تترفض
  const insideBad = UE.validateUnit({ ...baseUnit, topMode: "inside" }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(insideBad.ok, false);
  assert.ok(insideBad.errors.some(e => e.includes("عرض العارضة")));

  // التجميع العلوي: الجنب 80 - 2 = 78، والقاعدة بين الجنبين
  const upper = UE.generateUnitPieces({ ...baseUnit, id: "ku", assembly: "upper" }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(upper.errors.length, 0);
  assert.equal(upper.dim.sideH, 78);
  assert.equal(upper.dim.innerH, 76.2);
  const upperSide = upper.pieces.find(p => p.name === "جنب");
  assert.equal(upperSide.l, 78);
  assert.equal(upperSide.edge, "tl"); // تلقائي للتجميع العلوي
  assert.equal(upper.pieces.find(p => p.name === "قاعدة").l, 86.4);

  // الاختيار اليدوي لشريط الأجناب ما يتغيرش في الوضع الخارجي
  const manualTop = UE.generateUnitPieces({ ...upper, sideEdgeMode: "front_top" }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(manualTop.pieces.find(p => p.name === "جنب").edge, "tr");
  const manualBoth = UE.generateUnitPieces({ ...upper, sideEdgeMode: "front_top_bottom" }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(manualBoth.pieces.find(p => p.name === "جنب").edge, "trl");
  const manualFront = UE.generateUnitPieces({ ...upper, sideEdgeMode: "front" }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(manualFront.pieces.find(p => p.name === "جنب").edge, "t");
});

test("القرصة الخارجية: مكتبة TV بضلف وأدراج سفلية", () => {
  const res = UE.generateUnitPieces({
    id: "tvo", type: "bookcase_tv", w: 140, h: 55, d: 40,
    topMode: "outside", frontOverhangCm: 2, sideOverhangCm: 1, backOverhangCm: 1,
    frontOverhangFrom: "face", topThicknessMm: 25, topEdge: "tr", backMode: "groove",
    baysCount: 3, shelvesPerBay: 1, bottomDoors: 2, bottomDrawers: 2
  }, UE.DEFAULT_WORKSHOP, GS);

  assert.equal(res.errors.length, 0);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.dim.tTop, 2.5);
  assert.equal(res.dim.sideH, 52.5); // 55 - 2.5
  assert.equal(res.dim.innerH, 50.7); // 55 - 2.5 - 1.8
  assert.equal(res.dim.topL, 142); // 140 + 2 × 1
  assert.equal(res.dim.topW, 45); // 40 + 1 + 2 + 1.8 + 0.2
  assert.equal(res.dim.topGrooveDist, 2); // 1 + 1

  assert.equal(res.pieces.some(p => p.name === "سقف"), false);
  const top = res.pieces.find(p => p.name === "قرصة");
  assert.ok(top);
  assert.equal(top.l, 142);
  assert.equal(top.w, 45);
  assert.equal(top.edge, "tr");
  assert.equal(top.groove, "b");
  assert.equal(top.note, "المفحار على بُعد 2 سم من الحرف الخلفي");

  const side = res.pieces.find(p => p.name === "جنب");
  assert.equal(side.l, 52.5);
  assert.equal(side.w, 40);
  assert.equal(side.edge, "tl"); // تلقائي علوي خارجي
  const divider = res.pieces.find(p => p.name === "قاطوع رأسي");
  assert.equal(divider.l, 50.7);
  assert.equal(divider.n, 2);
  const back = res.pieces.find(p => p.name === "ضهر");
  assert.equal(back.l, 52.4); // 50.7 + 1.8 - 0.1
  assert.equal(back.w, 138.1);
  const shelf = res.pieces.find(p => p.name === "رف");
  assert.equal(shelf.l, 44.07);
  assert.equal(shelf.w, 36.5);
  assert.equal(shelf.n, 3);

  // الضلف السفلية على ارتفاع netH - tTop = 52.5
  const doors = res.pieces.find(p => p.name === "ضلفة");
  assert.ok(doors);
  assert.equal(doors.l, 52.1); // 52.5 - 0.4
  assert.equal(doors.n, 2);
  // الأدراج السفلية: مساحة 52.5 ÷ 2 = 26.25؛ عرض الوش 44.27 - 0.4 = 43.87
  const fronts = res.pieces.filter(p => p.name.startsWith("وش درج"));
  assert.equal(fronts.length, 2);
  fronts.forEach(f => {
    assert.equal(f.l, 43.87);
    assert.equal(f.w, 25.85);
  });
  res.pieces.filter(p => p.name.startsWith("جنب صندوق درج")).forEach(p => assert.equal(p.w, 22.25));
});

test("تحقق القرصة الخارجية: رفض البروز السالب والتخانة غير الصالحة والهندسة الصغيرة", () => {
  const base = { id: "v", type: "chest_komod", w: 100, h: 85, d: 45, topMode: "outside" };

  [
    ["frontOverhangCm", "البروز الأمامي"],
    ["sideOverhangCm", "البروز الجانبي"],
    ["backOverhangCm", "البروز الخلفي"]
  ].forEach(([key, label]) => {
    const bad = UE.validateUnit({ ...base, [key]: "-1" }, UE.DEFAULT_WORKSHOP, GS);
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some(e => e.includes(label) && e.includes("0")));
  });

  ["0", "-5", "abc"].forEach(v => {
    const bad = UE.validateUnit({ ...base, topThicknessMm: v }, UE.DEFAULT_WORKSHOP, GS);
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some(e => e.includes("تخانة القرصة")), "لازم يرفض التخانة: " + v);
  });

  const emptyThickness = UE.validateUnit({ ...base, topThicknessMm: "" }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(emptyThickness.ok, true);

  const thick = UE.validateUnit({ ...base, h: 10, topThicknessMm: 120 }, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(thick.ok, false);
  assert.ok(thick.errors.some(e => e.includes("ارتفاع الجنب")));
  assert.ok(thick.errors.some(e => e.includes("الارتفاع الداخلي")));
});

test("معاينة 2D: القرصة الخارجية تظهر فوق الأجناب وتختلف عن الداخلية", () => {
  const base = {
    id: "k2de", type: "chest_komod", w: 100, h: 85, d: 45,
    openShelfH: 18, drawerCount: 3, backMode: "groove"
  };
  const inside = UE.buildUnitSvg(base, UE.DEFAULT_WORKSHOP, GS);
  const outside = UE.buildUnitSvg({
    ...base, topMode: "outside", frontOverhangCm: 3, sideOverhangCm: 2,
    frontOverhangFrom: "face", topThicknessMm: 25, topEdge: "tl"
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.match(outside, /^<svg /);
  assert.doesNotMatch(outside, /NaN|undefined|Infinity/);
  assert.notEqual(outside, inside);
  assert.match(outside, /rx="1\.5" fill="#EBD7B8"/); // لوح القرصة الخارجية
  assert.doesNotMatch(inside, /rx="1\.5" fill="#EBD7B8"/);

  const baseBase = { ...base, assembly: "base", topType: "stretchers" };
  const insideBase = UE.buildUnitSvg(baseBase, UE.DEFAULT_WORKSHOP, GS);
  const outsideBase = UE.buildUnitSvg({
    ...baseBase, topMode: "outside", sideOverhangCm: 1, topThicknessMm: 20
  }, UE.DEFAULT_WORKSHOP, GS);
  assert.match(insideBase, /fill="#D9B88C"/);
  assert.doesNotMatch(outsideBase, /fill="#D9B88C"/);
  assert.doesNotMatch(outsideBase, /NaN|undefined|Infinity/);
});
