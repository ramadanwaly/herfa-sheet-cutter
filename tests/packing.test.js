"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../js/packing.js");
const { oldPack } = require("./legacy-baseline.js");

const EPS = 1e-5;
const close = (a, b, eps = 1e-4) => Math.abs(a - b) <= eps;
const near = (a, b) => Math.abs(a - b) <= EPS;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function samplePieces(n, seed, opts = {}) {
  const r = rng(seed);
  const pieces = [];
  for (let i = 0; i < n; i++) {
    const l = opts.minL + Math.floor(r() * (opts.maxL - opts.minL + 1));
    const w = opts.minW + Math.floor(r() * (opts.maxW - opts.minW + 1));
    const grainRoll = r();
    const grain = grainRoll < 0.6 ? "auto" : grainRoll < 0.8 ? "length" : "width";
    pieces.push({
      id: "p" + (i + 1), name: "قطعة " + (i + 1), l, w, grain,
      edge: r() < 0.3 ? ["t", "b", "r", "l", "tb", "rl"][Math.floor(r() * 6)] : "",
      groove: r() < 0.2 ? ["t", "b", "r", "l"][Math.floor(r() * 4)] : ""
    });
  }
  return pieces;
}

// يتأكد إن الشجرة قصّات guillotine صحيحة: كل قص بيقسم البلوك لاتنين بمسافة الشفرة.
function checkTree(node, parent, k, sink) {
  if (!node) return;
  assert.ok(node.block, "كل عقدة لازم يكون ليها بلوك");
  assert.ok(node.block.l > 0 && node.block.w > 0, "أبعاد البلوك موجبة");
  if (node.type === "piece") {
    const b = node.block, it = node.item;
    assert.ok(close(b.x, it.x) && close(b.y, it.y) && close(b.l, it.l) && close(b.w, it.w), "بلوك القطعة مطابق لمكانها");
    sink.pieces.push(it.id);
    return;
  }
  if (node.type === "waste") {
    sink.wasteCount++;
    return;
  }
  assert.equal(node.type, "cut");
  const b = node.block, A = node.childA, B = node.childB;
  assert.ok(A && B, "عقدة القص ليها فرعين");
  for (const child of [A, B]) {
    const cb = child.block;
    assert.ok(cb.x >= b.x - 1e-3 && cb.y >= b.y - 1e-3
      && cb.x + cb.l <= b.x + b.l + 1e-3 && cb.y + cb.w <= b.y + b.w + 1e-3,
      "الفرع جوه البلوك الأب");
  }
  sink.cutCount++;
  sink.cutLength += node.cutLength;
  if (node.axis === "h") {
    assert.ok(close(A.block.y, b.y), "الفرع الأول فوق");
    assert.ok(close(A.block.y + A.block.w, node.pos), "نهاية الفرع الأول عند خط القص");
    assert.ok(close(B.block.y, node.pos + k), "الفرع التاني بعد سمك الشفرة");
    assert.ok(close(node.cutLength, b.l), "طول القص الأفقي = طول البلوك");
  } else {
    assert.equal(node.axis, "v");
    assert.ok(close(A.block.x, b.x), "الفرع الأول شمال");
    assert.ok(close(A.block.x + A.block.l, node.pos), "نهاية الفرع الأول عند خط القص");
    assert.ok(close(B.block.x, node.pos + k), "الفرع التاني بعد سمك الشفرة");
    assert.ok(close(node.cutLength, b.w), "طول القص الرأسي = عرض البلوك");
  }
  checkTree(A, node, k, sink);
  checkTree(B, node, k, sink);
}

function validateResult(pieces, res, L, W, k, direction) {
  const byId = new Map(pieces.map(p => [p.id, p]));
  const seen = new Set();
  const tooIds = new Set(res.tooBig.map(p => p.id));
  // القطع الكبيرة أو الممنوعة بالعرق لازم تظهر في tooBig، والباقي موزّع مرة واحدة.
  for (const p of pieces) {
    const allowed = P.allowedOrientations(p, L, W, direction);
    if (!allowed.length) assert.ok(tooIds.has(p.id), "القطعة اللي مش داخلة لازم تتسجل: " + p.id);
    else assert.ok(!tooIds.has(p.id), "القطعة اللي بتدخل مش المفروض تتسجل كغير موزعة: " + p.id);
  }
  for (const sh of res.sheets) {
    const items = sh.items;
    assert.ok(sh.tree, "اللوح له شجرة قص");
    for (const it of items) {
      assert.ok(!seen.has(it.id), "مفيش قطعة مكررة: " + it.id);
      seen.add(it.id);
      const orig = byId.get(it.id);
      assert.ok(orig, "القطعة معروفة");
      const allowed = P.allowedOrientations(orig, L, W, direction);
      const match = allowed.find(o => near(o[0], it.l) && near(o[1], it.w) && (orig.l === orig.w || !!o[2] === !!it.rot));
      assert.ok(match, "الاتجاه والعرق محترمين: " + it.id + " " + it.l + "x" + it.w);
      assert.equal(it.edge, orig.edge);
      assert.equal(it.groove, orig.groove);
      assert.ok(it.x >= -EPS && it.y >= -EPS && it.x + it.l <= L + EPS && it.y + it.w <= W + EPS, "القطعة جوه المساحة الصافية");
    }
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      const separated = a.x + a.l + k <= b.x + EPS || b.x + b.l + k <= a.x + EPS
        || a.y + a.w + k <= b.y + EPS || b.y + b.w + k <= a.y + EPS;
      assert.ok(separated, "مفيش تداخل ومسافة الشفرة محفوظة بين " + a.id + " و" + b.id);
    }
    const sink = { pieces: [], cutCount: 0, cutLength: 0, wasteCount: 0 };
    checkTree(sh.tree, null, k, sink);
    assert.deepEqual(sink.pieces.slice().sort(), items.map(p => p.id).sort(), "أوراق الشجرة هي القطع بالضبط");
    const seq = P.sequenceForSheet(sh);
    assert.equal(seq.cutCount, sink.cutCount, "عدد خطوات التسلسل = عدد القصات");
    assert.ok(close(seq.totalCutLength, sink.cutLength), "إجمالي طول القص متسق");
    assert.ok(seq.lengthCuts + seq.widthCuts === seq.cutCount);
    seq.steps.forEach((st, i) => {
      assert.equal(st.no, i + 1);
      assert.ok(st.cutLength > 0);
      assert.ok(st.offset >= -EPS && st.offset <= (st.axis === "h" ? st.block.w : st.block.l) + EPS);
      assert.ok(st.sideA && st.sideB);
    });
  }
  assert.equal(seen.size + tooIds.size, pieces.length, "كل القطع إما موزعة أو مسجلة كغير موزعة");
  return seen;
}

test("الترتيب «الأكبر مساحة» اتصلح", () => {
  const areaSort = P.getSort("area");
  const a = { l: 100, w: 10 };  // مساحة 1000
  const b = { l: 50, w: 50 };   // مساحة 2500
  const sorted = [a, b].sort(areaSort.fn);
  assert.equal(sorted[0], b, "الأكبر مساحة يتقدم");
  const c = { l: 40, w: 50 };   // 2000
  const d = { l: 100, w: 15 };  // 1500
  assert.ok(areaSort.fn(c, d) < 0, "المقارنة بالمساحة مش بالطول");
});

test("المثال الافتراضي: كل القطع موزعة، مفيش تداخل، والشجرة متسقة", () => {
  const defs = [
    ["جنب", 80, 55, 2, "", "auto", "", "t"],
    ["قاعدة", 76, 55, 1, "", "auto", "", "t"],
    ["رف", 76, 52, 2, "", "auto", "", ""],
    ["ضلفة", 78, 38, 2, "", "auto", "tbrl", ""],
    ["ضهر", 80, 80, 1, "", "auto", "", ""]
  ];
  const pieces = [];
  defs.forEach((d, i) => {
    for (let k = 0; k < d[3]; k++) pieces.push({
      id: "d" + (i + 1) + "-" + (k + 1), name: d[0], l: d[1], w: d[2],
      grain: d[5], edge: d[6], groove: d[7]
    });
  });
  const res = P.pack(pieces, 242, 120, 0.3, "auto");
  validateResult(pieces, res, 242, 120, 0.3, "auto");
  assert.equal(res.sheets.length, 2);
  assert.equal(res.tooBig.length, 0);
  assert.ok(res.runs > 12, "الخوارزمية الجديدة بتجرب أكتر من 12 محاولة");
});

test("العروق: اتجاه الطول/العرض العام وعرق القطعة", () => {
  const pieces = [
    { id: "a", name: "a", l: 100, w: 40, grain: "auto", edge: "", groove: "" },
    { id: "b", name: "b", l: 120, w: 60, grain: "auto", edge: "", groove: "" },
    { id: "c", name: "c", l: 100, w: 40, grain: "width", edge: "", groove: "" },
    { id: "d", name: "d", l: 100, w: 40, grain: "length", edge: "", groove: "" }
  ];
  for (const direction of ["auto", "length", "width"]) {
    const res = P.pack(pieces, 242, 120, 0.3, direction);
    validateResult(pieces, res, 242, 120, 0.3, direction);
  }
});

test("القطع الأكبر من اللوح أو الممنوعة بالعرق تظهر في tooBig بسبب واضح", () => {
  const pieces = [
    { id: "big", name: "كبيرة", l: 300, w: 50, grain: "auto", edge: "", groove: "" },
    { id: "grain", name: "عرق", l: 110, w: 150, grain: "length", edge: "", groove: "" },
    { id: "ok", name: "عادية", l: 50, w: 50, grain: "auto", edge: "", groove: "" }
  ];
  const res = P.pack(pieces, 242, 120, 0.3, "auto");
  validateResult(pieces, res, 242, 120, 0.3, "auto");
  assert.equal(res.sheets.length, 1);
  assert.deepEqual(res.tooBig.map(p => p.id).sort(), ["big", "grain"]);
  assert.match(res.tooBig.find(p => p.id === "big").reason, /أكبر من المقاس/);
  assert.match(res.tooBig.find(p => p.id === "grain").reason, /اتجاه العرق/);
});

test("نتائج عشوائية: كل الحالات سليمة ومش أسوأ من الخوارزمية القديمة", () => {
  const configs = [
    { L: 242, W: 120, k: 0.3, direction: "auto" },
    { L: 242, W: 120, k: 0, direction: "length" },
    { L: 278, W: 208, k: 0.5, direction: "width" },
    { L: 242, W: 181, k: 0.3, direction: "auto" },
    { L: 120, W: 242, k: 0.3, direction: "auto" }
  ];
  let cases = 0, strictlyBetter = 0;
  for (let ci = 0; ci < configs.length; ci++) {
    const cfg = configs[ci];
    for (let t = 0; t < 4; t++) {
      const seed = 1000 + ci * 100 + t;
      const n = 14 + (t * 5);
      const pieces = samplePieces(n, seed, { minL: 15, maxL: 105, minW: 12, maxW: 75 });
      const res = P.pack(pieces, cfg.L, cfg.W, cfg.k, cfg.direction);
      validateResult(pieces, res, cfg.L, cfg.W, cfg.k, cfg.direction);
      const old = oldPack(pieces, cfg.L, cfg.W, cfg.k, cfg.direction);
      const newer = res.metrics;
      const older = old.metrics;
      assert.ok(newer.sheetCount <= older.sheetCount, "عدد الألواح مش أكبر من القديم (حالة " + seed + ")");
      if (newer.sheetCount === older.sheetCount) {
        const betterOrEqual = newer.maxFree > older.maxFree + 1e-6
          || (Math.abs(newer.maxFree - older.maxFree) <= 1e-6 && newer.freeCount <= older.freeCount);
        assert.ok(betterOrEqual, "نفس عدد الألواح: أكبر فضلة/عدد الفضلات مش أسوأ من القديم (حالة " + seed + ")");
      }
      const compare = older.sheetCount !== newer.sheetCount
        ? newer.sheetCount - older.sheetCount
        : (Math.abs(newer.maxFree - older.maxFree) > 1e-6 ? older.maxFree - newer.maxFree : newer.freeCount - older.freeCount);
      if (compare < 0) strictlyBetter++;
      cases++;
    }
  }
  assert.equal(cases, 20);
  assert.ok(strictlyBetter > 0, "الخوارزمية الجديدة حسّنت نتائج فعلية مش مجرد نسخة من القديمة");
});

test("الأداء: 300 قطعة تخلص في وقت معقول", () => {
  const pieces = samplePieces(300, 77, { minL: 15, maxL: 110, minW: 10, maxW: 80 });
  const t0 = performance.now();
  const res = P.pack(pieces, 242, 120, 0.3, "auto");
  const dt = performance.now() - t0;
  validateResult(pieces, res, 242, 120, 0.3, "auto");
  assert.ok(dt < 2500, "الوقت " + dt.toFixed(0) + "ms أقل من الحد");
});

test("تحليل اللوح: مساحة الهدر وعدد الفضلات والقصات", () => {
  const pieces = [
    { id: "a", name: "a", l: 100, w: 48.5, grain: "length", edge: "", groove: "" },
    { id: "b", name: "b", l: 100, w: 48.5, grain: "length", edge: "", groove: "" }
  ];
  const res = P.pack(pieces, 242, 120, 0.3, "auto");
  validateResult(pieces, res, 242, 120, 0.3, "auto");
  const sh = res.sheets[0];
  assert.equal(res.sheets.length, 1);
  const an = P.analyzeSheet(sh, { sheetL: 244, sheetW: 122 });
  assert.ok(an.wasteRects && an.wasteRects.length >= 1);
  assert.equal(an.wasteCount, an.wasteRects.length);
  assert.ok(Math.abs(an.totalWasteArea - (244 * 122 - 100 * 48.5 * 2)) < 1e-6);
  assert.ok(an.cutCount >= 3);
  const sumWaste = an.wasteRects.reduce((s, r) => s + r.l * r.w, 0);
  assert.ok(Math.abs(an.wasteArea - sumWaste) < 1e-6);
  assert.ok(an.largestWaste && an.largestWaste.area === an.wasteRects[0].area);
});

test("تصنيف الفضلات: الفضلة المفيدة حسب أصغر ضلع والباقي هالك", () => {
  const rects = [
    { l: 80, w: 40, area: 3200 }, // تنفع
    { l: 60, w: 15, area: 900 },  // تنفع عند حد 15 بالظبط
    { l: 100, w: 8, area: 800 },  // شريط رفيع → هالك
    { l: 10, w: 10, area: 100 }   // صغيرة → هالك
  ];
  const r = P.classifyWaste(rects, 15);
  assert.equal(r.useful.length, 2);
  assert.equal(r.waste.length, 2);
  assert.equal(r.usefulArea, 4100);
  assert.equal(r.wasteArea, 900);
  const none = P.classifyWaste(rects, 0);
  assert.equal(none.useful.length, 0);
  assert.equal(none.wasteArea, 5000);
});

test("مقاييس الجودة: الشرائح الرفيعة وتقليب اللوح", () => {
  const wasteThin = { type: "waste", block: { l: 0.4, w: 10 } };
  const wasteFat = { type: "waste", block: { l: 5, w: 5 } };
  const tree = {
    type: "cut", axis: "h",
    childA: { type: "cut", axis: "v", childA: wasteThin, childB: wasteFat },
    childB: { type: "cut", axis: "h", childA: wasteFat, childB: wasteThin }
  };
  const st = P.treeStats(tree);
  assert.equal(st.thinWaste, 2, "شرائح أقل من 2 سم بتتحسب رفيعة");
  assert.equal(st.wasteCount, 4);
  assert.equal(P.axisFlipCount(tree), 2, "h→v→h = تقليبين");

  const base = { sheetCount: 1, maxFree: 1000, freeCount: 3, thinWaste: 1, axisFlips: 2, cutCount: 5, cutLength: 50 };
  assert.ok(P.compareMetrics({ ...base, thinWaste: 0 }, base) < 0, "بدون شرائح رفيعة أفضل");
  assert.ok(P.compareMetrics({ ...base, axisFlips: 1 }, base) < 0, "تقليب أقل أفضل");
  assert.ok(P.compareMetrics({ ...base, cutCount: 4 }, base) < 0, "قصات أقل أفضل عند التساوي");
  assert.ok(P.compareMetrics({ ...base, sheetCount: 2 }, base) > 0, "عدد الألواح أهم من الكل");
});

test("خيار الأولوية: أقل قصات / أقل هالك من غير زيادة الألواح", () => {
  const pieces = samplePieces(24, 4242, { minL: 20, maxL: 90, minW: 15, maxW: 60 });
  const def = P.pack(pieces, 242, 120, 0.3, "auto");
  const cuts = P.pack(pieces, 242, 120, 0.3, "auto", { objective: "cuts" });
  const waste = P.pack(pieces, 242, 120, 0.3, "auto", { objective: "waste" });
  assert.equal(cuts.sheets.length, def.sheets.length);
  assert.equal(waste.sheets.length, def.sheets.length);
  assert.ok(cuts.metrics.cutCount <= def.metrics.cutCount, "أقل قصات مش أكتر");
  assert.ok(waste.metrics.thinWaste <= def.metrics.thinWaste, "شرائح رفيعة مش أكتر");
});

test("خيار الحالي: اختيار sheets مطابق للافتراضي", () => {
  const pieces = samplePieces(18, 911, { minL: 20, maxL: 90, minW: 15, maxW: 60 });
  const def = P.pack(pieces, 242, 120, 0.3, "auto");
  const current = P.pack(pieces, 242, 120, 0.3, "auto", { objective: "sheets" });
  assert.deepEqual(current.sheets, def.sheets);
  assert.deepEqual(current.metrics, def.metrics);
});

test("خيار أفضل فضلة: ما بيزودش الألواح ولا بيقلل مساحة الفضلة النافعة", () => {
  [4242, 2025, 77].forEach(seed => {
    const pieces = samplePieces(24, seed, { minL: 20, maxL: 90, minW: 15, maxW: 60 });
    const minOffcut = 15;
    const current = P.pack(pieces, 242, 120, 0.3, "auto", { objective: "sheets", minOffcutCm: minOffcut });
    const best = P.pack(pieces, 242, 120, 0.3, "auto", { objective: "bestWaste", minOffcutCm: minOffcut });
    assert.ok(best.sheets.length <= current.sheets.length,
      "أفضل فضلة زوّد الألواح: " + best.sheets.length + " > " + current.sheets.length + " (seed " + seed + ")");
    const qCurrent = P.wasteQualityMetrics(current.sheets, minOffcut);
    const qBest = P.wasteQualityMetrics(best.sheets, minOffcut);
    assert.ok(qBest.usefulWasteArea + 1e-6 >= qCurrent.usefulWasteArea,
      "أفضل فضلة قلّل مساحة الفضلة النافعة (seed " + seed + ")");
    assert.ok(Math.abs(best.metrics.usefulWasteArea - qBest.usefulWasteArea) < 1e-6);
    const placed = best.sheets.reduce((n, sh) => n + sh.items.length, 0);
    assert.equal(placed, pieces.length, "كل القطع اتحطت");
  });
});

test("ترتيب أفضل فضلة: مساحة نافعة ثم أكبر قطعة ثم أقل عدد قطع", () => {
  const base = { sheetCount: 1, usefulWasteArea: 100, largestWasteArea: 40, wastePieceCount: 2 };
  assert.ok(P.compareMetrics({ ...base, sheetCount: 2 }, base, "bestWaste") > 0, "عدد الألواح أولًا");
  assert.ok(P.compareMetrics({ ...base, usefulWasteArea: 120 }, base, "bestWaste") < 0, "مساحة الفضلة النافعة أكبر");
  assert.ok(P.compareMetrics({ ...base, largestWasteArea: 45 }, base, "bestWaste") < 0, "أكبر قطعة فضلة");
  assert.ok(P.compareMetrics({ ...base, wastePieceCount: 1 }, base, "bestWaste") < 0, "عدد قطع الفضلة أقل");
  assert.equal(P.compareMetrics({ ...base }, { ...base }, "bestWaste"), 0);
});

test("السيناريو المرجعي ثابت تحت كل أولويات التوزيع", () => {
  const pieces = [];
  [["جنب", 200, 60, 2], ["رف", 116, 55, 3], ["ضلفة", 198, 59, 2], ["سقف وقاعدة", 120, 60, 2]]
    .forEach(([name, l, w, n], ri) => {
      for (let k = 0; k < n; k++) pieces.push({ id: "p" + (ri + 1) + "-" + (k + 1), name, l, w, grain: "auto", edge: "", groove: "" });
    });
  for (const objective of ["sheets", "cuts", "waste"]) {
    const res = P.pack(pieces, 242, 120, 0.3, "auto", { objective });
    const placed = res.sheets.reduce((n, sh) => n + sh.items.length, 0);
    assert.equal(res.sheets.length, 4, "4 ألواح (" + objective + ")");
    assert.equal(placed, 9, "9/9 قطع (" + objective + ")");
  }
});
