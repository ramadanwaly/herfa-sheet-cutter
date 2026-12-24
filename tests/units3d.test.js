"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const UE = require("../js/units-engine.js");
const U3 = require("../js/units-3d.js");

const GS = { grooveDist: 1, grooveThick: 6 };

const SAMPLE_UNITS = [
  { id: "b", type: "base_cabinet", name: "سفلية 80", w: 80, h: 72, d: 56, doors: 2, shelves: 1 },
  { id: "u", type: "upper_cabinet", name: "علوية 80", w: 80, h: 72, d: 32, doors: 2, shelves: 1 },
  { id: "d", type: "drawer_unit", name: "أدراج 60", w: 60, h: 72, d: 56, drawerCount: 3 },
  { id: "s", type: "sink_cabinet", name: "تحت الحوض", w: 80, h: 72, d: 56, doors: 2 },
  { id: "o", type: "oven_unit", name: "وحدة فرن", w: 60, h: 72, d: 56 },
  { id: "t", type: "tall_cabinet", name: "دولاب طولي", w: 60, h: 210, d: 58, tallLayout: "pantry", lowerH: 72, doors: 2 },
  { id: "to", type: "tall_cabinet", name: "دولاب فرن", w: 60, h: 210, d: 58, tallLayout: "oven_tall", lowerH: 72, ovenH: 59, microH: 38, doors: 2 },
  { id: "tf", type: "tall_cabinet", name: "فوق الثلاجة", w: 90, h: 210, d: 60, tallLayout: "fridge", fridgeH: 175, doors: 2 },
  { id: "cl", type: "corner_l", name: "زاوية L", w: 90, wLeft: 90, h: 72, d: 56, dLeft: 56, doors: 2, shelves: 1 },
  { id: "cb", type: "corner_blind", name: "زاوية عمياء", w: 105, h: 72, d: 56, blindW: 60, fillerW: 5, doors: 1, shelves: 1 },
  { id: "w", type: "wardrobe", name: "دولاب ملابس", w: 160, h: 210, d: 60, baysCount: 2, doorType: "hinged", doors: 4, shelvesPerBay: 3, rodsCount: 1, internalDrawers: 2 },
  { id: "ws", type: "wardrobe", name: "دولاب سحاب", w: 160, h: 210, d: 60, baysCount: 2, doorType: "sliding", doors: 2, shelvesPerBay: 2, rodsCount: 1 },
  { id: "k", type: "chest_komod", name: "كومود", w: 100, h: 85, d: 45, openShelfH: 18, drawerCount: 3 },
  { id: "tv", type: "bookcase_tv", name: "مكتبة تلفزيون", w: 140, h: 55, d: 40, baysCount: 3, shelvesPerBay: 1, bottomDoors: 2, bottomDrawers: 2 }
];

function assertCleanSvg(svg) {
  assert.match(svg, /^<svg class="unit-3d-svg"/);
  assert.match(svg, /<\/svg>$/);
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
  assert.match(svg, /<g class="u3d-faces">/);
  assert.match(svg, /<g class="u3d-dims">/);
  assert.match(svg, /<polygon /);
}

const NO_DOOR_IDS = new Set(["d", "o", "k"]);

test("رسم ثلاثي الأبعاد: SVG صالح لكل أنواع الوحدات في وضعي الضلف", () => {
  SAMPLE_UNITS.forEach(unit => {
    const closed = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
    const open = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: true });
    assertCleanSvg(closed);
    assertCleanSvg(open);
    if (NO_DOOR_IDS.has(unit.id)) {
      assert.equal(closed, open, "وحدة بدون ضلف المفروض الرسم ما يتغيرش: " + unit.id);
    } else {
      assert.notEqual(closed, open, "الضلف المفتوحة لازم تغيّر الرسم: " + unit.id);
    }
  });
});

test("أبعاد الرسم: العرض والارتفاع والعمق بالسم", () => {
  const unit = { id: "b", type: "base_cabinet", name: "سفلية 80", w: 80, h: 72, d: 56, doors: 2, shelves: 1 };
  const svg = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, {});
  assert.match(svg, /العرض 80 سم/);
  assert.match(svg, /الارتفاع 72 سم/);
  assert.match(svg, /العمق 56 سم/);

  const v = UE.validateUnit(unit, UE.DEFAULT_WORKSHOP, GS);
  assert.deepEqual(U3.getDimensionRows(v.unit, v.dim), [
    { key: "w", name: "العرض", value: 80 },
    { key: "h", name: "الارتفاع", value: 72 },
    { key: "d", name: "العمق", value: 56 }
  ]);
});

test("أبعاد الرسم: الارتفاع الشامل والعمق الشامل يظهران بقيم الإدخال", () => {
  const unit = {
    id: "bt", type: "base_cabinet", name: "سفلية أرجل", w: 80, h: 90, d: 58,
    heightMode: "total", legHeight: 12, depthMode: "total", doors: 2, shelves: 1
  };
  const v = UE.validateUnit(unit, UE.DEFAULT_WORKSHOP, GS);
  assert.equal(v.ok, true);
  const svg = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, {});
  assert.match(svg, /الارتفاع 90 سم/);
  assert.match(svg, /العمق 58 سم/);
  const rows = U3.getDimensionRows(v.unit, v.dim);
  assert.equal(rows.find(r => r.key === "h").value, 90);
  assert.equal(rows.find(r => r.key === "d").value, 58);
});

test("زاوية L: العرض والشمال والارتفاع والعمقين", () => {
  const unit = SAMPLE_UNITS.find(u => u.id === "cl");
  const svg = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, {});
  assertCleanSvg(svg);
  ["العرض 90 سم", "الشمال 90 سم", "الارتفاع 72 سم", "عمق يمين 56 سم", "عمق شمال 56 سم"].forEach(label => {
    assert.ok(svg.includes(label), "ناقص: " + label);
  });
  const v = UE.validateUnit(unit, UE.DEFAULT_WORKSHOP, GS);
  const rows = U3.getDimensionRows(v.unit, v.dim);
  assert.deepEqual(rows.map(r => r.name), ["العرض", "الشمال", "الارتفاع", "عمق يمين", "عمق شمال"]);
  assert.deepEqual(rows.map(r => r.value), [90, 90, 72, 56, 56]);
});

test("وحدة غير صالحة: رسالة بديلة بدون SVG", () => {
  const out = U3.buildUnit3dSvg({ type: "base_cabinet", name: "غلط", w: 80, h: 5, d: 56 }, UE.DEFAULT_WORKSHOP, GS, {});
  assert.match(out, /unit-3d-empty/);
  assert.doesNotMatch(out, /<svg/);
});

test("الرسم 3D: خيارات العوارض وقصر الضلف تغيّر الشكل بدون أخطاء", () => {
  const base = { id: "b", type: "base_cabinet", name: "سفلية 80", w: 80, h: 72, d: 56, doors: 2, shelves: 1 };
  const def = U3.buildUnit3dSvg(base, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
  const variants = [
    { ...base, railOrient: "flat" },
    { ...base, frontRailMode: "inset", frontRailInset: 4 },
    { ...base, railOrient: "flat", frontRailMode: "inset", frontRailInset: 4 },
    { ...base, doorShortenMode: "handle" },
    { ...base, doorShortenMode: "handle", doorShortenCm: 5 }
  ];
  variants.forEach(unit => {
    const closed = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
    const open = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: true });
    assertCleanSvg(closed);
    assertCleanSvg(open);
    assert.notEqual(closed, def);
    assert.notEqual(closed, open);
  });

  const corner = {
    id: "cl", type: "corner_l", name: "زاوية L", w: 90, wLeft: 90, h: 72, d: 56, dLeft: 56,
    doors: 2, shelves: 1, railOrient: "flat", frontRailMode: "inset", frontRailInset: 3.5, doorShortenMode: "handle"
  };
  assertCleanSvg(U3.buildUnit3dSvg(corner, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false }));
  assertCleanSvg(U3.buildUnit3dSvg(corner, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: true }));
});

test("الرسم 3D: قصر وشوش الأدراج للمقبض البلتي في كل وحدات الأدراج", () => {
  const cases = [
    { id: "bd", type: "drawer_unit", name: "أدراج 78", w: 60, h: 78, d: 56, drawerCount: 3 },
    { id: "bk", type: "chest_komod", name: "كومود", w: 55, h: 60, d: 45, openShelfH: 10, drawerCount: 2 },
    { id: "bo", type: "oven_unit", name: "فرن", w: 60, h: 90, d: 56 },
    { id: "btv", type: "bookcase_tv", name: "مكتبة", w: 140, h: 55, d: 40, baysCount: 3, bottomDoors: 0, bottomDrawers: 2 }
  ];
  cases.forEach(unit => {
    const normal = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
    const builtIn = U3.buildUnit3dSvg({ ...unit, doorShortenMode: "handle" }, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
    const customShorten = U3.buildUnit3dSvg({ ...unit, doorShortenMode: "handle", doorShortenCm: 5 }, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
    assertCleanSvg(normal);
    assertCleanSvg(builtIn);
    assertCleanSvg(customShorten);
    assert.notEqual(builtIn, normal, "المفروض شكل الأدراج يتغير في وضع البلتي: " + unit.type);
    assert.notEqual(customShorten, builtIn, "المفروض مقدار القصر المخصص يغيّر الشكل: " + unit.type);
  });
});

test("الرسم 3D: زاوية العرض الافتراضية ولف المعاينة بالسحب", () => {
  const unit = SAMPLE_UNITS[0];
  assert.deepEqual(U3.DEFAULT_VIEW, { yaw: -35, pitch: 28 });
  const def = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, {});
  const explicit = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, { yaw: -35, pitch: 28 });
  assert.equal(def, explicit, "الزاوية الافتراضية لازم تطابق القيم الحالية -35 و28");

  const rotated = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, { yaw: 20, pitch: 45 });
  assertCleanSvg(rotated);
  assert.notEqual(rotated, def, "تغيير الزاوية لازم يغيّر الرسم");

  assert.deepEqual(U3.normalizeView(), { yaw: -35, pitch: 28 });
  assert.deepEqual(U3.normalizeView({ yaw: 400, pitch: 200 }), { yaw: 40, pitch: 80 });

  const h = U3.rotateViewByDrag(U3.DEFAULT_VIEW, 40, 0);
  assert.ok(Math.abs(h.yaw - (U3.DEFAULT_VIEW.yaw + 20)) < 1e-9);
  assert.equal(h.pitch, U3.DEFAULT_VIEW.pitch);

  const v = U3.rotateViewByDrag(U3.DEFAULT_VIEW, 0, 40);
  assert.equal(v.yaw, U3.DEFAULT_VIEW.yaw);
  assert.ok(Math.abs(v.pitch - (U3.DEFAULT_VIEW.pitch + 20)) < 1e-9);

  assert.equal(U3.rotateViewByDrag(U3.DEFAULT_VIEW, 0, 10000).pitch, 80);
  assert.equal(U3.rotateViewByDrag(U3.DEFAULT_VIEW, 0, -10000).pitch, 0);

  const wrapped = U3.rotateViewByDrag({ yaw: 175, pitch: 28 }, 40, 0);
  assert.ok(wrapped.yaw >= -180 && wrapped.yaw < 180);
  assert.ok(Math.abs(wrapped.yaw - (-165)) < 1e-9);

  const src = { yaw: -35, pitch: 28 };
  U3.rotateViewByDrag(src, 20, 20);
  assert.deepEqual(src, { yaw: -35, pitch: 28 }, "الدالة ما تعدّلش كائن الزاوية الأصلي");
});

test("الرسم 3D: القرصة الخارجية للكومود والمكتبة في التجميعين", () => {
  const cases = [
    {
      id: "ko", type: "chest_komod", name: "كومود قرصة", w: 100, h: 85, d: 45,
      topMode: "outside", frontOverhangCm: 3, sideOverhangCm: 2.5, backOverhangCm: 1.5,
      frontOverhangFrom: "face", topThicknessMm: 25, topEdge: "tl", backMode: "groove",
      openShelfH: 18, drawerCount: 3
    },
    {
      id: "ko-base", type: "chest_komod", name: "كومود قرصة سفلي", w: 90, h: 80, d: 50,
      assembly: "base", topType: "stretchers",
      topMode: "outside", frontOverhangCm: 2, sideOverhangCm: 1, backOverhangCm: 0.5,
      frontOverhangFrom: "face", topThicknessMm: 20, topEdge: "t", backMode: "groove",
      openShelfH: 0, drawerCount: 2
    },
    {
      id: "tvo", type: "bookcase_tv", name: "مكتبة قرصة", w: 140, h: 55, d: 40,
      topMode: "outside", frontOverhangCm: 2, sideOverhangCm: 1, backOverhangCm: 1,
      frontOverhangFrom: "face", topThicknessMm: 25, topEdge: "tr", backMode: "groove",
      baysCount: 3, shelvesPerBay: 1, bottomDoors: 2, bottomDrawers: 2
    },
    {
      id: "tvo-base", type: "bookcase_tv", name: "مكتبة قرصة سفلي", w: 120, h: 55, d: 40,
      assembly: "base", topType: "stretchers",
      topMode: "outside", frontOverhangCm: 1, sideOverhangCm: 0.5, backOverhangCm: 0.5,
      frontOverhangFrom: "carcass", topThicknessMm: 20, topEdge: "trl", backMode: "flush",
      baysCount: 2, shelvesPerBay: 0, bottomDoors: 0, bottomDrawers: 0
    }
  ];
  cases.forEach(unit => {
    const inside = U3.buildUnit3dSvg({ ...unit, topMode: "inside" }, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
    const closed = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: false });
    const open = U3.buildUnit3dSvg(unit, UE.DEFAULT_WORKSHOP, GS, { doorsOpen: true });
    assertCleanSvg(inside);
    assertCleanSvg(closed);
    assertCleanSvg(open);
    assert.notEqual(closed, inside, "القرصة الخارجية لازم تغيّر الرسم: " + unit.id);
    if (unit.type === "chest_komod" || !(unit.bottomDoors > 0)) {
      assert.equal(closed, open, "من غير ضلف الرسم ما يتغيرش: " + unit.id);
    } else {
      assert.notEqual(closed, open, "ضلف المكتبة تتفتح: " + unit.id);
    }
  });

  const bad = U3.buildUnit3dSvg({
    id: "bad", type: "chest_komod", w: 100, h: 10, d: 45,
    topMode: "outside", topThicknessMm: 120
  }, UE.DEFAULT_WORKSHOP, GS, {});
  assert.match(bad, /unit-3d-empty/);
  assert.doesNotMatch(bad, /<svg/);
});
