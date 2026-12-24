"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../js/utils.js");
const V = require("../js/validation.js");

test("قراءة الأرقام: عربية/فارسية/لاتينية ورفض النصوص الزايدة", () => {
  assert.equal(U.num("٢٤٤"), 244);
  assert.equal(U.num("۱۲۲"), 122);
  assert.equal(U.num("١٢٫٥"), 12.5);
  assert.equal(U.num(" 3,5 "), 3.5);
  assert.ok(Number.isNaN(U.num("12abc")));
  assert.ok(Number.isNaN(U.num("")));
  assert.ok(Number.isNaN(U.num("١٢٣ سم")));
  assert.equal(U.isPosInt(2), true);
  assert.equal(U.isPosInt(2.5), false);
  assert.equal(U.isPosInt(0), false);
});

test("جهات الحواف: القراءة والتدوير والترتيب", () => {
  assert.equal(U.parseSides("فوق + شمال"), "tl");
  assert.equal(U.parseSides("all"), "tbrl");
  assert.equal(U.normSides("short"), "rl");
  assert.equal(U.sideNames("lt"), "فوق + شمال");
  assert.equal(U.rotateSides("t", true), "r");
  assert.equal(U.rotateSides("tbrl", true).split("").sort().join(""), "blrt".split("").sort().join(""));
  assert.equal(U.rotateSides("tb", false), "tb");
});

test("الإعدادات: القيم الصحيحة والرسائل الواضحة", () => {
  const raw = {
    sheetL: "٢٤٤", sheetW: "122", kerf: "3", trim: "1", price: "3500",
    grooveDist: "1", grooveThick: "6", direction: "auto"
  };
  const { s, errors } = V.parseSettings(raw);
  assert.deepEqual(errors, []);
  assert.equal(s.sheetL, 244);
  assert.equal(s.kerf, 0.3);
  assert.equal(s.grooveThick, 0.6);
  assert.equal(s.usableL, 242);
  assert.equal(s.usableW, 120);
  assert.equal(s.price, 3500);

  const bad = V.parseSettings({ sheetL: "244", sheetW: "122", kerf: "", trim: "1", price: "", grooveDist: "1", grooveThick: "6", direction: "x" });
  assert.ok(bad.errors.some(e => e.includes("سمك الشفرة")));
  assert.ok(bad.errors.some(e => e.includes("اتجاه التقطيع")));

  const bigTrim = V.parseSettings({ sheetL: "244", sheetW: "122", kerf: "3", trim: "200", price: "", grooveDist: "1", grooveThick: "6", direction: "auto" });
  assert.ok(bigTrim.errors.some(e => e.includes("تنظيف الحروف أكبر")));

  const emptyPrice = V.parseSettings({ ...raw, price: "" });
  assert.deepEqual(emptyPrice.errors, []);
  assert.equal(emptyPrice.s.price, null);
});

test("طريقة التوزيع: خياران فقط والافتراضي الحالي مع إبقاء إصدار الملف 4", () => {
  const raw = {
    sheetL: "244", sheetW: "122", kerf: "3", trim: "1", price: "",
    grooveDist: "1", grooveThick: "6", direction: "auto"
  };
  const def = V.parseSettings(raw);
  assert.deepEqual(def.errors, []);
  assert.equal(def.s.cutObjective, "sheets", "الافتراضي هو الحالي");

  const best = V.parseSettings({ ...raw, cutObjective: "bestWaste" });
  assert.deepEqual(best.errors, []);
  assert.equal(best.s.cutObjective, "bestWaste");

  ["cuts", "waste", "unknown", ""].forEach(value => {
    const bad = V.parseSettings({ ...raw, cutObjective: value });
    assert.ok(bad.errors.some(e => e.includes("طريقة التوزيع")), "لازم يرفض: " + value);
  });
  assert.deepEqual(V.CUT_OBJECTIVES, ["sheets", "bestWaste"]);
  assert.equal(V.PROJECT_VERSION, 4);
});

test("شغلانة قديمة من غير طريقة التوزيع تفتح بالحالي وتحفظ أفضل فضلة", () => {
  const base = {
    app: "herfa-sheet-cutter", v: 4, name: "قديمة",
    sheetL: "244", sheetW: "122", kerf: "3", trim: "1", price: "",
    direction: "auto", grooveDist: "1", grooveThick: "6",
    materialSettings: {}, rows: [["A", 50, 50, 1, "", "auto", "", ""]]
  };
  const old = V.validateProject(base);
  assert.equal(old.error, undefined);
  assert.equal(old.project.cutObjective, "sheets");

  const best = V.validateProject({ ...base, cutObjective: "bestWaste" });
  assert.equal(best.error, undefined);
  assert.equal(best.project.cutObjective, "bestWaste");

  const bad = V.validateProject({ ...base, cutObjective: "cuts" });
  assert.match(bad.error, /طريقة التوزيع/);

  const newer = V.validateProject({ ...base, v: 5 });
  assert.match(newer.error, /إصدار أحدث/);
});

test("إعدادات الخامات: override أوضح والتحقق من القيم", () => {
  const { s } = V.parseSettings({ sheetL: "244", sheetW: "122", kerf: "3", trim: "1", price: "", grooveDist: "1", grooveThick: "6", direction: "auto" });
  const ok = V.validateMaterialSettings({ "أبيض": { sheetL: "280", sheetW: "210", price: "4000" } }, s);
  assert.deepEqual(ok.errors, []);
  const prof = V.parseMaterialProfile("أبيض", ok.settings["أبيض"], s);
  assert.deepEqual(prof.errors, []);
  assert.equal(prof.profile.sheetL, 280);
  assert.equal(prof.profile.usableL, 278);
  assert.equal(prof.profile.price, 4000);

  const bad = V.validateMaterialSettings({ "MDF": { sheetL: "-5", sheetW: "122", price: "abc" } }, s);
  assert.equal(bad.errors.length, 2);
  const unknown = V.validateMaterialSettings({ "MDF": { sheetL: "244", foo: "1" } }, s);
  assert.ok(unknown.errors[0].includes("غير معروفة"));
});

test("فرد الصفوف: معرّفات ثابتة وتجميع حسب الخامة", () => {
  const rows = [
    ["ضلفة", 80, 40, 2, "", "auto", "t", ""],
    ["ظهر", 80, 50, 1, "MDF", "length", "", "t"],
    ["رف", 60, 30, 2, "", "auto", "", ""]
  ];
  const groups = V.expandRows(rows);
  assert.deepEqual(groups.map(g => g.name), ["بدون خامة", "MDF"]);
  const white = groups[0].pieces;
  assert.deepEqual(white.map(p => p.id), ["p1-1", "p1-2", "p3-1", "p3-2"]);
  assert.equal(groups[1].pieces[0].id, "p2-1");
  assert.equal(white[0].edge, "t");
});

test("ملف شغلانة قديم (v3) بترتيب يدوي صالح يُقبل", () => {
  const project = {
    app: "herfa-sheet-cutter", v: 3, name: "تجربة",
    sheetL: "244", sheetW: "122", kerf: "3", trim: "1", price: "",
    direction: "auto", grooveDist: "1", grooveThick: "6",
    materialSettings: {},
    rows: [["A", 50, 50, 2, "", "auto", "", ""]],
    manual: true,
    manualPlan: [{
      name: "بدون خامة",
      sheets: [{
        items: [
          { name: "A", id: "p1-1", x: 0, y: 0, l: 50, w: 50, rot: false, edge: "", groove: "", grain: "auto" },
          { name: "A", id: "p1-2", x: 50.3, y: 0, l: 50, w: 50, rot: false, edge: "", groove: "", grain: "auto" }
        ]
      }],
      tooBig: []
    }]
  };
  const { project: clean, error } = V.validateProject(JSON.parse(JSON.stringify(project)));
  assert.equal(error, undefined);
  assert.equal(clean.name, "تجربة");
  assert.equal(clean.manual, true);
  assert.equal(clean.manualPlan[0].sheets[0].items.length, 2);
  assert.equal(clean.manualPlan[0].sheets[0].tree, undefined);

  // تداخل بين قطعتين لازم يترفض
  const overlap = JSON.parse(JSON.stringify(project));
  overlap.manualPlan[0].sheets[0].items[1].x = 49;
  assert.match(V.validateProject(overlap).error, /متداخلة/);

  // قطعة ناقصة
  const missing = JSON.parse(JSON.stringify(project));
  missing.manualPlan[0].sheets[0].items.pop();
  assert.match(V.validateProject(missing).error, /ناقص/);

  // خارج حدود اللوح
  const outside = JSON.parse(JSON.stringify(project));
  outside.manualPlan[0].sheets[0].items[1].x = 195;
  assert.match(V.validateProject(outside).error, /بره حدود اللوح/);

  // ملف من إصدار أحدث
  const newer = { ...project, v: 99 };
  assert.match(V.validateProject(newer).error, /إصدار أحدث/);

  // ملف غلط
  assert.ok(V.validateProject(null).error);
  assert.ok(V.validateProject({ rows: "x" }).error);
});

test("الترتيب اليدوي: شجرة القص الزيادة بتتشال عند التنظيف", () => {
  const groups = V.sanitizeManualGroups([{
    name: "أبيض",
    sheets: [{ items: [{ name: "A", id: "p1-1", x: 0, y: 0, l: 50, w: 50, rot: false, edge: "", groove: "", grain: "auto" }], tree: { type: "cut" } }],
    tooBig: []
  }]);
  assert.ok(groups);
  assert.equal(groups[0].sheets[0].tree, undefined);
  assert.equal(V.sanitizeManualGroups("bad"), null);
  assert.equal(V.sanitizeManualGroups([{ name: "x", sheets: [{ items: [{ x: -1, y: 0, l: 5, w: 5 }] }] }]), null);
});

test("إحصائيات الشجرة: الطول والمساحة", () => {
  const tree = {
    type: "cut", axis: "h", pos: 50, kerf: 0.3, cutLength: 100,
    block: { x: 0, y: 0, l: 100, w: 100 },
    childA: { type: "piece", block: { x: 0, y: 0, l: 100, w: 50 }, item: {} },
    childB: { type: "waste", block: { x: 0, y: 50.3, l: 100, w: 49.7 } }
  };
  const st = require("../js/packing.js").treeStats(tree);
  assert.equal(st.cutCount, 1);
  assert.equal(st.cutLength, 100);
  assert.equal(st.wasteCount, 1);
  assert.ok(Math.abs(st.wasteArea - 4970) < 1e-6);
});

test("ملف شغلانة الإصدار 4 (v4) بالوحدات وإعدادات الورشة وأنواع شريط الحرف", () => {
  const project = {
    app: "herfa-sheet-cutter", v: 4, name: "مطبخ كامل",
    sheetL: "244", sheetW: "122", kerf: "3", trim: "1", price: "",
    direction: "auto", grooveDist: "1", grooveThick: "6",
    materialSettings: {},
    workshop: { tBodyMm: 18, backThickPreset: "8" },
    units: [{ id: "u1", type: "base_cabinet", name: "سفلية 80", w: 80, h: 72, d: 56, doors: 2, shelves: 1 }],
    showAccessories: true,
    rows: [
      ["قاعدة", 80, 56, 1, "بدن 18مم", "auto", "trl", "b", "body", "u1", ""],
      ["ضلفة", 71.6, 39.6, 2, "ضلف 18مم", "auto", "tbrl", "", "door", "u1", ""]
    ]
  };
  const { project: clean, error } = V.validateProject(project);
  assert.equal(error, undefined);
  assert.equal(clean.workshop.tBackMm, 8);
  assert.equal(clean.units.length, 1);
  assert.equal(clean.units[0].type, "base_cabinet");
  assert.equal(clean.showAccessories, true);
  assert.equal(clean.rows[0][8], "body");
  assert.equal(clean.rows[1][8], "door");

  const exp = V.expandRows(clean.rows);
  assert.equal(exp[0].pieces[0].edgeType, "body");
  assert.equal(exp[1].pieces[0].unitId, "u1");

  // رفض نوع شريط غير معروف أو وحدات تالفة
  const badEdge = JSON.parse(JSON.stringify(project));
  badEdge.rows[0][8] = "weird";
  assert.match(V.validateProject(badEdge).error, /نوع شريط الحرف/);

  const badUnits = JSON.parse(JSON.stringify(project));
  badUnits.units = "not-array";
  assert.match(V.validateProject(badUnits).error, /قائمة الوحدات/);
});
