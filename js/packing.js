/* حاسبة تقطيع الألواح — حرفة
 * packing.js: خوارزمية التقطيع (Guillotine) + شجرة القص + تسلسل القص + تحليل الهدر.
 * دوال خالصة بدون DOM، عشان تتختبر في Node.
 */
(function (root, factory) {
  const U = (root.Herfa && root.Herfa.utils) || (typeof require === "function" ? require("./utils.js") : null);
  const api = factory(U);
  root.Herfa = root.Herfa || {};
  root.Herfa.packing = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (U) {
  "use strict";
  const EPS = 1e-6;
  // أقل من كده الشريحة بتعتبر رفيعة جدًا ومش تنفع فضلة
  const THIN_WASTE_CM = 2;
  const now = (typeof performance !== "undefined" && performance.now)
    ? () => performance.now() : () => Date.now();

  // ---------------------------------------------------------------------------
  // الاتجاهات والعرق
  // ---------------------------------------------------------------------------
  function pieceOrientations(piece, direction) {
    const mode = (piece.grain && piece.grain !== "auto") ? piece.grain : direction;
    if (mode === "length") return [[piece.l, piece.w, false]];
    if (mode === "width") return [[piece.w, piece.l, true]];
    if (piece.l === piece.w) return [[piece.l, piece.w, false]];
    return [[piece.l, piece.w, false], [piece.w, piece.l, true]];
  }

  function allowedOrientations(piece, sheetL, sheetW, direction) {
    return pieceOrientations(piece, direction)
      .filter(([a, b]) => a <= sheetL + EPS && b <= sheetW + EPS);
  }

  // ---------------------------------------------------------------------------
  // ترتيب القطع (الترتيب الصح للمساحة: b.l*b.w - a.l*a.w)
  // ---------------------------------------------------------------------------
  const SORTS = [
    { id: "area", label: "المساحة (الأكبر أولًا)", fn: (a, b) => b.l * b.w - a.l * a.w },
    { id: "maxSide", label: "أطول ضلع", fn: (a, b) => Math.max(b.l, b.w) - Math.max(a.l, a.w) || b.l * b.w - a.l * a.w },
    { id: "length", label: "الطول", fn: (a, b) => b.l - a.l || b.w - a.w },
    { id: "width", label: "العرض", fn: (a, b) => b.w - a.w || b.l - a.l },
    { id: "perimeter", label: "المحيط", fn: (a, b) => (b.l + b.w) - (a.l + a.w) || b.l * b.w - a.l * a.w },
    { id: "minSide", label: "أقصر ضلع", fn: (a, b) => Math.min(b.l, b.w) - Math.min(a.l, a.w) || b.l * b.w - a.l * a.w },
    { id: "maxThenMin", label: "أطول ثم أقصر ضلع", fn: (a, b) => Math.max(b.l, b.w) - Math.max(a.l, a.w) || Math.min(b.l, b.w) - Math.min(a.l, a.w) },
    { id: "areaThenLong", label: "المساحة ثم أطول ضلع", fn: (a, b) => b.l * b.w - a.l * a.w || Math.max(b.l, b.w) - Math.max(a.l, a.w) }
  ];

  // ---------------------------------------------------------------------------
  // قواعد اختيار المستطيل الحر (كل ما القيمة أقل، كان الاختيار أفضل)
  // ---------------------------------------------------------------------------
  const SCORES = [
    { id: "area", label: "أقل مساحة متبقية", fn: (fl, fw, a, b) => fl * fw - a * b },
    { id: "short", label: "أفضل ضلع قصير", fn: (fl, fw, a, b) => Math.min(fl - a, fw - b) },
    { id: "long", label: "أفضل ضلع طويل", fn: (fl, fw, a, b) => Math.max(fl - a, fw - b) },
    {
      id: "shortArea", label: "أفضل ضلع قصير ثم المساحة",
      fn: (fl, fw, a, b) => Math.min(fl - a, fw - b),
      tie: (fl, fw, a, b) => fl * fw - a * b
    },
    {
      id: "longArea", label: "أفضل ضلع طويل ثم المساحة",
      fn: (fl, fw, a, b) => Math.max(fl - a, fw - b),
      tie: (fl, fw, a, b) => fl * fw - a * b
    },
    {
      id: "areaShort", label: "أقل مساحة ثم أفضل ضلع قصير",
      fn: (fl, fw, a, b) => fl * fw - a * b,
      tie: (fl, fw, a, b) => Math.min(fl - a, fw - b)
    }
  ];

  // ---------------------------------------------------------------------------
  // طرق تقسيم المستطيل الحر بعد وضع القطعة:
  //   h  : قص أفقي أولًا (القديم) → يمين بطول القطعة + تحت بعرض المستطيل
  //   v  : قص رأسي أولًا → يمين بطول المستطيل + تحت بعرض القطعة
  //   sla: قص المحور صاحب الباقي الأقصر أولًا
  //   lla: قص المحور صاحب الباقي الأطول أولًا
  //   maxArea / minArea: القص اللي بيدي أكبر/أصغر مستطيل متبقي
  // ---------------------------------------------------------------------------
  const SPLIT_MODES = ["h", "v", "sla", "lla", "maxArea", "minArea"];

  function chooseSplit(mode, fl, fw, a, b, k) {
    if (mode === "h" || mode === "v") return mode;
    const rx = Math.max(0, fl - a - k), ry = Math.max(0, fw - b - k);
    if (mode === "sla") return ry <= rx + EPS ? "h" : "v";
    if (mode === "lla") return ry >= rx - EPS ? "h" : "v";
    const maxH = Math.max(rx * b, fl * ry);
    const maxV = Math.max(a * ry, rx * fw);
    if (mode === "maxArea") return maxV > maxH + EPS ? "v" : "h";
    return maxV < maxH - EPS ? "v" : "h"; // minArea
  }

  // ---------------------------------------------------------------------------
  // محاولة تقطيع واحدة بترتيب وقاعدة اختيار وطريقة تقسيم محددة
  // ---------------------------------------------------------------------------
  function packOnce(prepared, tooBig, sheetL, sheetW, kerf, sortDef, scoreDef, splitMode) {
    const items = prepared.slice().sort((x, y) => sortDef.fn(x.piece, y.piece));
    const sheets = [];

    for (const entry of items) {
      const p = entry.piece;
      const orients = entry.orients;
      let best = null;

      for (let si = 0; si < sheets.length; si++) {
        const free = sheets[si].free;
        for (let fi = 0; fi < free.length; fi++) {
          const f = free[fi];
          for (let oi = 0; oi < orients.length; oi++) {
            const [a, b, rot] = orients[oi];
            if (a <= f.l + EPS && b <= f.w + EPS) {
              const pv = scoreDef.fn(f.l, f.w, a, b);
              const tv = scoreDef.tie ? scoreDef.tie(f.l, f.w, a, b) : 0;
              if (!best || pv < best.pv - 1e-9
                || (Math.abs(pv - best.pv) <= 1e-9 && tv < best.tv - 1e-9)) {
                best = { si, fi, a, b, rot, pv, tv };
              }
            }
          }
        }
      }

      if (!best) {
        sheets.push({
          items: [],
          tree: null,
          free: [{ x: 0, y: 0, l: sheetL, w: sheetW, parent: null, slot: "tree" }]
        });
        const sheet = sheets[sheets.length - 1];
        sheet.free[0].parent = sheet;
        const [a, b, rot] = orients[0];
        best = { si: sheets.length - 1, fi: 0, a, b, rot };
      }

      const sheet = sheets[best.si];
      const freeEntry = sheet.free.splice(best.fi, 1)[0];
      placePiece(sheet, freeEntry, p, best.a, best.b, best.rot, entry.mode, kerf, splitMode);
    }

    return sheets;
  }

  function placePiece(sheet, f, p, a, b, rot, mode, k, splitMode) {
    const piece = {
      id: p.id, name: p.name, x: f.x, y: f.y, l: a, w: b, rot: !!rot,
      edge: p.edge || "", groove: p.groove || "", grain: p.grain || "auto", mode
    };
    sheet.items.push(piece);
    const pieceNode = { type: "piece", block: { x: f.x, y: f.y, l: a, w: b }, item: piece };
    const parentBlock = { x: f.x, y: f.y, l: f.l, w: f.w };
    const rx = f.l - a - k, ry = f.w - b - k;
    const hasRight = rx > EPS, hasBottom = ry > EPS;
    const split = chooseSplit(splitMode, f.l, f.w, a, b, k);

    if (split === "h") {
      // قص أفقي أولًا: فوق (قطعة + يمين) / تحت (بعرض المستطيل)
      const topBlock = hasBottom
        ? { x: f.x, y: f.y, l: f.l, w: b }
        : parentBlock;
      let topNode = pieceNode;
      if (hasRight) {
        const rightBlock = { x: f.x + a + k, y: f.y, l: rx, w: b };
        const rightNode = { type: "waste", block: rightBlock };
        topNode = {
          type: "cut", axis: "v", pos: f.x + a, kerf: k, block: topBlock,
          cutLength: topBlock.w, childA: pieceNode, childB: rightNode
        };
        // placeholder in free list gets replaced when/if this rectangle is used
        const freeRight = { ...rightBlock, parent: topNode, slot: "childB" };
        topNode._pendingFree = freeRight;
      }
      let rootNode = topNode;
      let bottomNode = null, bottomBlock = null;
      if (hasBottom) {
        bottomBlock = { x: f.x, y: f.y + b + k, l: f.l, w: ry };
        bottomNode = { type: "waste", block: bottomBlock };
        rootNode = {
          type: "cut", axis: "h", pos: f.y + b, kerf: k, block: parentBlock,
          cutLength: parentBlock.l, childA: topNode, childB: bottomNode
        };
      }
      f.parent[f.slot] = rootNode;
      if (topNode._pendingFree) {
        const fr = topNode._pendingFree;
        delete topNode._pendingFree;
        fr.parent = topNode;
        sheet.free.push(fr);
      }
      if (bottomNode) sheet.free.push({ ...bottomBlock, parent: rootNode, slot: "childB" });
      return;
    }

    // قص رأسي أولًا: يسار (قطعة + تحت) / يمين (بطول المستطيل كله)
    if (hasRight && hasBottom) {
      const rightBlock = { x: f.x + a + k, y: f.y, l: rx, w: f.w };
      const bottomBlock = { x: f.x, y: f.y + b + k, l: a, w: ry };
      const bottomNode = { type: "waste", block: bottomBlock };
      const rightNode = { type: "waste", block: rightBlock };
      const leftBlock = { x: f.x, y: f.y, l: a, w: f.w };
      const innerH = {
        type: "cut", axis: "h", pos: f.y + b, kerf: k, block: leftBlock,
        cutLength: leftBlock.l, childA: pieceNode, childB: bottomNode
      };
      const rootV = {
        type: "cut", axis: "v", pos: f.x + a, kerf: k, block: parentBlock,
        cutLength: parentBlock.w, childA: innerH, childB: rightNode
      };
      f.parent[f.slot] = rootV;
      sheet.free.push({ ...rightBlock, parent: rootV, slot: "childB" });
      sheet.free.push({ ...bottomBlock, parent: innerH, slot: "childB" });
      return;
    }
    if (hasRight) {
      const rightBlock = { x: f.x + a + k, y: f.y, l: rx, w: f.w };
      const rightNode = { type: "waste", block: rightBlock };
      const rootV = {
        type: "cut", axis: "v", pos: f.x + a, kerf: k, block: parentBlock,
        cutLength: parentBlock.w, childA: pieceNode, childB: rightNode
      };
      f.parent[f.slot] = rootV;
      sheet.free.push({ ...rightBlock, parent: rootV, slot: "childB" });
      return;
    }
    if (hasBottom) {
      const bottomBlock = { x: f.x, y: f.y + b + k, l: f.l, w: ry };
      const bottomNode = { type: "waste", block: bottomBlock };
      const rootH = {
        type: "cut", axis: "h", pos: f.y + b, kerf: k, block: parentBlock,
        cutLength: parentBlock.l, childA: pieceNode, childB: bottomNode
      };
      f.parent[f.slot] = rootH;
      sheet.free.push({ ...bottomBlock, parent: rootH, slot: "childB" });
      return;
    }
    f.parent[f.slot] = pieceNode;
  }

  // ---------------------------------------------------------------------------
  // إحصائيات الشجرة
  // ---------------------------------------------------------------------------
  function treeStats(tree) {
    const out = { cutCount: 0, cutLength: 0, wasteCount: 0, wasteArea: 0, maxFree: 0, thinWaste: 0 };
    if (!tree) return out;
    const stack = [tree];
    while (stack.length) {
      const node = stack.pop();
      if (node.type === "cut") {
        out.cutCount++;
        out.cutLength += node.cutLength;
        stack.push(node.childA, node.childB);
      } else if (node.type === "waste") {
        const area = node.block.l * node.block.w;
        out.wasteCount++;
        out.wasteArea += area;
        if (area > out.maxFree) out.maxFree = area;
        if (Math.min(node.block.l, node.block.w) < THIN_WASTE_CM - 1e-9) out.thinWaste++;
      }
    }
    return out;
  }

  // عدد مرات تغيير اتجاه القص (طولي ↔ عرضي) في تسلسل التنفيذ لكل لوح.
  // كل تغيير معناه إن الصنايعي بيلف اللوح أو بيغيّر وضع المسطرة.
  function axisFlipCount(tree) {
    if (!tree) return 0;
    let flips = 0, prev = null;
    const stack = [tree];
    while (stack.length) {
      const node = stack.pop();
      if (node.type !== "cut") continue;
      if (prev && prev !== node.axis) flips++;
      prev = node.axis;
      stack.push(node.childB, node.childA); // ترتيب التنفيذ: الفرع الأول ثم التاني
    }
    return flips;
  }

  function resultMetrics(sheets) {
    let maxFree = 0, freeCount = 0, cutCount = 0, cutLength = 0, thinWaste = 0, axisFlips = 0;
    for (const sheet of sheets) {
      const st = treeStats(sheet.tree);
      if (st.maxFree > maxFree) maxFree = st.maxFree;
      freeCount += st.wasteCount;
      cutCount += st.cutCount;
      cutLength += st.cutLength;
      thinWaste += st.thinWaste;
      axisFlips += axisFlipCount(sheet.tree);
    }
    return { sheetCount: sheets.length, maxFree, freeCount, thinWaste, axisFlips, cutCount, cutLength };
  }

  // مقارنة نتيجة بأخرى. الترتيب الافتراضي:
  // ألواح أقل ← أكبر فضلة ← عدد فضلات أقل ← أقل شرائح رفيعة ← أقل تقليب ← قصات أقل ← طول قص أقل.
  // objective بيغيّر الأولويات بعد عدد الألواح: "cuts" (أقل قصات)، "waste" (أقل هالك)،
  // أو "bestWaste" (أكبر مساحة فضلة نافعة ← أكبر قطعة فضلة ← أقل عدد قطع فضلة).
  const METRIC_ORDERS = {
    sheets: ["maxFree", "freeCount", "thinWaste", "axisFlips", "cutCount", "cutLength"],
    cuts: ["cutCount", "axisFlips", "maxFree", "freeCount", "thinWaste", "cutLength"],
    waste: ["thinWaste", "maxFree", "freeCount", "cutCount", "axisFlips", "cutLength"],
    bestWaste: ["usefulWasteArea", "largestWasteArea", "wastePieceCount"]
  };
  // المقاييس اللي القيمة الأكبر فيها أفضل (الباقي الأقل فيه أفضل).
  const HIGHER_IS_BETTER = { maxFree: true, usefulWasteArea: true, largestWasteArea: true };
  const DEFAULT_MIN_OFFCUT_CM = 15;

  function compareMetrics(a, b, objective) {
    if (a.sheetCount !== b.sheetCount) return a.sheetCount - b.sheetCount;
    const order = METRIC_ORDERS[objective] || METRIC_ORDERS.sheets;
    for (const key of order) {
      const av = a[key] || 0, bv = b[key] || 0;
      if (Math.abs(av - bv) > 1e-6) return HIGHER_IS_BETTER[key] ? bv - av : av - bv;
    }
    return 0;
  }

  // مستطيلات الفضلة من شجرة القص.
  function wasteRectsOf(tree) {
    const rects = [];
    if (!tree) return rects;
    const stack = [tree];
    while (stack.length) {
      const node = stack.pop();
      if (node.type === "cut") stack.push(node.childA, node.childB);
      else if (node.type === "waste") {
        const b = node.block;
        rects.push({ x: b.x, y: b.y, l: b.l, w: b.w, area: b.l * b.w });
      }
    }
    return rects;
  }

  // جودة الفضلة لخيار «أفضل فضلة»:
  // مساحة الفضلة النافعة (بحد الورشة) ← أكبر قطعة فضلة ← عدد قطع الفضلة.
  function wasteQualityMetrics(sheets, minOffcutCm) {
    const n = Number(minOffcutCm);
    const min = isFinite(n) && n > 0 ? n : DEFAULT_MIN_OFFCUT_CM;
    let usefulWasteArea = 0, largestWasteArea = 0, wastePieceCount = 0;
    (sheets || []).forEach(sheet => {
      const rects = wasteRectsOf(sheet && sheet.tree);
      const cls = classifyWaste(rects, min);
      usefulWasteArea += cls.usefulArea;
      wastePieceCount += rects.length;
      rects.forEach(r => {
        if (r.area > largestWasteArea) largestWasteArea = r.area;
      });
    });
    return { usefulWasteArea, largestWasteArea, wastePieceCount };
  }

  function metricsFor(sheets, objective, minOffcutCm) {
    const metrics = resultMetrics(sheets);
    if (objective === "bestWaste") Object.assign(metrics, wasteQualityMetrics(sheets, minOffcutCm));
    return metrics;
  }

  // ---------------------------------------------------------------------------
  // قائمة المحاولات: أول 12 محاولة هي محاولات الخوارزمية القديمة (بعد تصحيح
  // ترتيب المساحة) عشان النتيجة الجديدة ما تكونش أسوأ من القديمة أبدًا.
  // ---------------------------------------------------------------------------
  let CANDIDATES = null;
  function candidates() {
    if (CANDIDATES) return CANDIDATES;
    const legacySorts = ["area", "maxSide", "length", "width"];
    const legacyScores = ["area", "short", "long"];
    const seen = new Set();
    const list = [];
    const add = (sortId, scoreId, splitId) => {
      const key = sortId + "|" + scoreId + "|" + splitId;
      if (seen.has(key)) return;
      seen.add(key);
      list.push({ sortId, scoreId, splitId, legacy: splitId === "h" && legacySorts.includes(sortId) && legacyScores.includes(scoreId) });
    };
    legacySorts.forEach(s => legacyScores.forEach(sc => add(s, sc, "h")));
    SORTS.forEach(s => SCORES.forEach(sc => SPLIT_MODES.forEach(sp => add(s.id, sc.id, sp))));
    CANDIDATES = list;
    return list;
  }

  function getSort(id) { return SORTS.find(s => s.id === id); }
  function getScore(id) { return SCORES.find(s => s.id === id); }

  function defaultMaxAttempts(n) {
    if (n <= 120) return 288;       // كل المحاولات
    if (n <= 260) return 144;
    if (n <= 550) return 72;
    if (n <= 1200) return 30;
    if (n <= 2200) return 12;       // على الأقل محاولات القديم
    return 12;
  }

  // ---------------------------------------------------------------------------
  // الدالة الرئيسية: تجرب المحاولات وترجّع الأفضل. options للاختبارات فقط.
  // ---------------------------------------------------------------------------
  function pack(pieces, sheetL, sheetW, kerf, direction, options) {
    options = options || {};
    const prepared = [];
    const tooBig = [];
    for (const piece of pieces) {
      const p = {
        id: piece.id, name: piece.name, l: piece.l, w: piece.w,
        grain: piece.grain || "auto", edge: piece.edge || "", groove: piece.groove || ""
      };
      const mode = (p.grain !== "auto") ? p.grain : direction;
      const orients = allowedOrientations(p, sheetL, sheetW, direction);
      if (!orients.length) {
        const anyFits = (p.l <= sheetL + EPS && p.w <= sheetW + EPS)
          || (p.w <= sheetL + EPS && p.l <= sheetW + EPS);
        tooBig.push({
          id: p.id, name: p.name, l: p.l, w: p.w,
          reason: anyFits ? "اتجاه العرق المحدد مش بيسمح بتدويرها لمقاس اللوح" : "أكبر من المقاس الصافي للوح"
        });
      } else {
        prepared.push({ piece: p, mode, orients });
      }
    }

    const list = candidates();
    const maxAttempts = options.maxAttempts || defaultMaxAttempts(pieces.length);
    const timeLimit = options.timeLimitMs === undefined ? 900 : options.timeLimitMs;
    const objective = options.objective || "sheets";
    const minOffcutCm = options.minOffcutCm;
    const start = now();
    let best = null, runs = 0;

    for (const cand of list) {
      if (runs >= maxAttempts) break;
      if (runs >= 12 && now() - start > timeLimit) break;
      const sheets = packOnce(prepared, tooBig, sheetL, sheetW, kerf,
        getSort(cand.sortId), getScore(cand.scoreId), cand.splitId);
      runs++;
      const metrics = metricsFor(sheets, objective, minOffcutCm);
      if (!best || compareMetrics(metrics, best.metrics, objective) < 0) {
        best = { sheets, metrics, strategy: cand };
      }
    }

    if (!best) {
      best = { sheets: [], metrics: metricsFor([], objective, minOffcutCm), strategy: null };
    }

    const sheets = best.sheets.map(sh => ({
      items: sh.items, tree: sh.tree
    }));
    return {
      sheets,
      tooBig,
      runs,
      strategy: best.strategy,
      metrics: best.metrics
    };
  }

  // ---------------------------------------------------------------------------
  // تسلسل القص: ترتيب تنفيذ القصات (Preorder على شجرة القص).
  // القص الطولي = خط أفقي موازي لطول اللوح (بيقسم العرض).
  // القص العرضي = خط رأسي موازي لعرض اللوح (بيقسم الطول).
  // ---------------------------------------------------------------------------
  function collectInfo(node, cache) {
    if (cache.has(node)) return cache.get(node);
    let info;
    if (node.type === "piece") {
      const it = node.item;
      info = {
        pieceCount: 1, wasteCount: 0,
        names: [it.name], single: { name: it.name, l: it.l, w: it.w },
        area: it.l * it.w
      };
    } else if (node.type === "waste") {
      info = {
        pieceCount: 0, wasteCount: 1, names: [], single: null,
        area: node.block.l * node.block.w
      };
    } else {
      const a = collectInfo(node.childA, cache);
      const b = collectInfo(node.childB, cache);
      const names = a.names.concat(b.names).slice(0, 3);
      info = {
        pieceCount: a.pieceCount + b.pieceCount,
        wasteCount: a.wasteCount + b.wasteCount,
        names,
        single: (a.pieceCount === 1 && b.pieceCount === 0 && a.wasteCount === 0 && b.wasteCount === 0) ? a.single
          : (b.pieceCount === 1 && a.pieceCount === 0 && a.wasteCount === 0 && b.wasteCount === 0) ? b.single
          : null,
        area: a.area + b.area
      };
    }
    cache.set(node, info);
    return info;
  }

  function sideSummary(info, block) {
    return {
      pieceCount: info.pieceCount,
      wasteCount: info.wasteCount,
      names: info.names.slice(),
      single: info.single ? { ...info.single } : null,
      l: block.l, w: block.w
    };
  }

  function sequenceForSheet(sheet) {
    if (!sheet || !sheet.tree) return null;
    const steps = [];
    const cache = new Map();
    function walk(node) {
      if (!node || node.type !== "cut") return;
      const infoA = collectInfo(node.childA, cache);
      const infoB = collectInfo(node.childB, cache);
      const block = node.block;
      steps.push({
        no: steps.length + 1,
        axis: node.axis, // h = قص طولي (خط أفقي) | v = قص عرضي (خط رأسي)
        kind: node.axis === "h" ? "length" : "width",
        pos: node.pos,
        offset: node.axis === "h" ? node.pos - block.y : node.pos - block.x,
        cutLength: node.cutLength,
        kerf: node.kerf,
        block: { x: block.x, y: block.y, l: block.l, w: block.w },
        sideA: sideSummary(infoA, node.childA.block),
        sideB: sideSummary(infoB, node.childB.block)
      });
      walk(node.childA);
      walk(node.childB);
    }
    walk(sheet.tree);
    const lengthCuts = steps.filter(s => s.axis === "h").length;
    return {
      steps,
      cutCount: steps.length,
      totalCutLength: steps.reduce((sum, s) => sum + s.cutLength, 0),
      lengthCuts,
      widthCuts: steps.length - lengthCuts
    };
  }

  // تحليل لوح كامل: مساحة القطع، الفضلات، القصات. بيرجع null للقصات لو مفيش شجرة.
  function analyzeSheet(sheet, group) {
    const pieceArea = sheet.items.reduce((sum, p) => sum + p.l * p.w, 0);
    let wasteRects = null, cutCount = null, cutLength = null, wasteArea = null;
    if (sheet.tree) {
      wasteRects = [];
      cutCount = 0; cutLength = 0; wasteArea = 0;
      const stack = [sheet.tree];
      while (stack.length) {
        const node = stack.pop();
        if (node.type === "cut") {
          cutCount++;
          cutLength += node.cutLength;
          stack.push(node.childA, node.childB);
        } else if (node.type === "waste") {
          const b = node.block;
          wasteRects.push({ x: b.x, y: b.y, l: b.l, w: b.w, area: b.l * b.w });
          wasteArea += b.l * b.w;
        }
      }
      wasteRects.sort((a, b) => b.area - a.area);
    }
    const fullArea = group ? group.sheetL * group.sheetW : null;
    const totalWasteArea = fullArea === null ? null : Math.max(0, fullArea - pieceArea);
    return {
      pieceArea, wasteRects, wasteCount: wasteRects ? wasteRects.length : null,
      wasteArea, cutCount, cutLength, totalWasteArea,
      largestWaste: wasteRects && wasteRects.length ? wasteRects[0] : null
    };
  }

  // تصنيف الفضلات: «تنفع» لو أصغر ضلع فيها أكبر من أو يساوي الحد الأدنى،
  // والباقي هالك فعلي. الحد بييجي من إعدادات الورشة.
  function classifyWaste(rects, minSideCm) {
    const min = isFinite(minSideCm) && minSideCm > 0 ? minSideCm : 0;
    const useful = [], waste = [];
    (rects || []).forEach(r => {
      const small = Math.min(r.l, r.w);
      if (min > 0 && small + 1e-9 >= min) useful.push(r);
      else waste.push(r);
    });
    const areaOf = list => list.reduce((sum, r) => sum + (r.area !== undefined ? r.area : r.l * r.w), 0);
    return { useful, waste, usefulArea: areaOf(useful), wasteArea: areaOf(waste), minSideCm: min };
  }

  // احتياطي للترتيب اليدوي (بدون شجرة): أكبر مستطيلات فاضية متصلة بحرف اللوح.
  function computeOffcuts(items, group) {
    const L = group.usableL, W = group.usableW, k = group.kerf || 0, eps = 0.001;
    const xs = [...new Set([0, L, ...items.map(p => p.x), ...items.map(p => p.x + p.l)])]
      .filter(x => x >= -eps && x <= L + eps).sort((a, b) => a - b);
    const raw = [];
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
      const x1 = xs[i], x2 = xs[j];
      if (x2 - x1 <= eps) continue;
      const blocked = items.filter(p => p.x < x2 - eps && p.x + p.l > x1 + eps)
        .map(p => [p.y, p.y + p.w]).sort((a, b) => a[0] - b[0]);
      const segs = []; let cur = 0;
      blocked.forEach(([y1, y2]) => {
        if (y1 > cur + eps) segs.push([cur, y1]);
        cur = Math.max(cur, y2);
      });
      if (cur < W - eps) segs.push([cur, W]);
      segs.forEach(([y1, y2]) => {
        const lx = x1 > eps ? k : 0, rx = x2 < L - eps ? k : 0;
        const ty = y1 > eps ? k : 0, by = y2 < W - eps ? k : 0;
        const ox = x1 + lx, oy = y1 + ty, ol = (x2 - rx) - (x1 + lx), ow = (y2 - by) - (y1 + ty);
        if (ol > eps && ow > eps) raw.push({ x: ox, y: oy, l: ol, w: ow, area: ol * ow });
      });
    }
    const touchesEdge = r => r.x <= eps || r.y <= eps || r.x + r.l >= L - eps || r.y + r.w >= W - eps;
    let big = raw.filter(r => touchesEdge(r) && r.l >= 4 && r.w >= 4)
      .sort((a, b) => b.l * b.w - a.l * a.w);
    if (!big.length) big = raw.filter(r => touchesEdge(r) && r.l >= 2 && r.w >= 2)
      .sort((a, b) => b.l * b.w - a.l * a.w).slice(0, 1);
    const picked = [];
    for (const r of big) {
      const overlaps = picked.some(q => r.x < q.x + q.l - eps && r.x + r.l > q.x + eps
        && r.y < q.y + q.w - eps && r.y + r.w > q.y + eps);
      if (!overlaps) picked.push(r);
      if (picked.length >= 8) break;
    }
    return picked;
  }

  return {
    EPS, THIN_WASTE_CM, SORTS, SCORES, SPLIT_MODES, candidates, getSort, getScore,
    pieceOrientations, allowedOrientations,
    pack, packOnce: (pieces, sheetL, sheetW, kerf, direction, sortId, scoreId, splitId) => {
      const prep = pieces.map(p => ({ piece: p, mode: (p.grain && p.grain !== "auto") ? p.grain : direction, orients: allowedOrientations(p, sheetL, sheetW, direction) }))
        .filter(x => x.orients.length);
      const too = pieces.filter(p => !allowedOrientations(p, sheetL, sheetW, direction).length)
        .map(p => ({ id: p.id, name: p.name, l: p.l, w: p.w }));
      const sheets = packOnce(prep, too, sheetL, sheetW, kerf, getSort(sortId), getScore(scoreId), splitId).map(sh => ({ items: sh.items, tree: sh.tree }));
      return { sheets, tooBig: too, metrics: resultMetrics(sheets) };
    },
    treeStats, axisFlipCount, resultMetrics, compareMetrics,
    wasteQualityMetrics, sequenceForSheet, analyzeSheet, classifyWaste, computeOffcuts
  };
});
