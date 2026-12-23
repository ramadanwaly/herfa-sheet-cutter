/* حاسبة تقطيع الألواح — حرفة
 * units-engine.js: محرك الحساب الهندسي للوحدات (مطابخ، دواليب، موبيليا)
 * دوال خالصة (بدون DOM) لتوليد قوائم القطع، شريط الحرف، المفحار، الإكسسوارات، والمعاينة 2D.
 */
(function (root, factory) {
  const U = (root.Herfa && root.Herfa.utils) || (typeof require === "function" ? require("./utils.js") : null);
  const api = factory(U);
  root.Herfa = root.Herfa || {};
  root.Herfa.unitsEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (U) {
  "use strict";

  const num = U ? U.num : v => parseFloat(v);
  const isPosInt = U ? U.isPosInt : n => Number.isInteger(n) && n > 0;
  const esc = U ? U.esc : s => String(s == null ? "" : s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const parseSides = U && U.parseSides ? U.parseSides : v => String(v == null ? "" : v);
  const orderedSides = U && U.orderedSides ? U.orderedSides : s => ["t", "b", "r", "l"].filter(c => String(s || "").includes(c)).join("");

  function r2(v) { return Math.round((v + Number.EPSILON) * 100) / 100; }
  function fmt1(v) { return Math.round(v * 10) / 10; }
  function iso(s) { return "\u2066" + s + "\u2069"; }

  const BACK_THICK_PRESETS = ["5", "8", "custom"];
  const RUNNER_PRESETS = {
    telescopic: { label: "تلسكوبي جانبي (خصم 26 مم)", deductionMm: 26 },
    tandem: { label: "مخفي تندم / سوفت كلوز (خصم 10 مم)", deductionMm: 10 },
    custom: { label: "مقاس مخصص", deductionMm: 26 }
  };

  const DEFAULT_WORKSHOP = {
    tBodyMm: 18,
    tDoorMm: 18,
    backThickPreset: "5",
    tBackMm: 5,
    drawerBottomPreset: "5",
    tDrawerBottomMm: 5,
    grooveDepthMm: 9,
    backClearanceMm: 1,
    stretcherW: 8,
    legHeight: 10,
    doorGapMm: 2,
    shelfWidthGapMm: 2,
    shelfDepthSetback: 2,
    drawerRunnerPreset: "telescopic",
    drawerRunnerDeductionMm: 26,
    drawerBoxBackGap: 2,
    drawerBoxHeightClearance: 4,
    drawerHandleProfileCm: 7,
    drawerRunnerHeightCm: 2.5,
    drawerHandleGapCm: 0.4,
    matBody: "بدن 18مم",
    matDoor: "ضلف 18مم",
    matBack: "ضهر 5مم",
    bodyEdgeLabel: "شريط بدن 0.4مم",
    doorEdgeLabel: "شريط ضلف 2مم",
    grainMode: "auto",
    includeToeKick: false,
    // أقل مقاس (أصغر ضلع) للفضلة اللي تنفع تعتبر مخزون مفيد مش هالك
    minOffcutCm: 15
  };

  const UNIT_CATALOG = {
    base_cabinet: {
      id: "base_cabinet", category: "kitchen", label: "علبة سفلية (مطبخ)", short: "سفلية",
      defaultName: "علبة سفلية",
      defaults: { w: 80, h: 72, d: 56, heightMode: "net", depthMode: "carcass", assembly: "base", topType: "stretchers", stretcherW: "", backMode: "groove", doors: 2, shelves: 1 }
    },
    upper_cabinet: {
      id: "upper_cabinet", category: "kitchen", label: "علبة علوية (مطبخ)", short: "علوية",
      defaultName: "علبة علوية",
      defaults: { w: 80, h: 72, d: 32, heightMode: "net", depthMode: "carcass", assembly: "upper", topType: "full", backMode: "groove", doors: 2, doorType: "hinged", shelves: 1 }
    },
    drawer_unit: {
      id: "drawer_unit", category: "kitchen", label: "وحدة أدراج (مطبخ)", short: "أدراج",
      defaultName: "وحدة أدراج",
      defaults: {
        w: 60, h: 72, d: 56, heightMode: "net", depthMode: "carcass", assembly: "base", topType: "stretchers", stretcherW: "", backMode: "groove",
        drawerCount: 3, drawerMode: "equal", customHeights: "16, 28, 28",
        runnerPreset: "workshop", runnerDeductionMm: "", drawerBoxDMode: "auto", drawerBoxD: "", drawerBoxHMode: "auto", drawerBoxH: "", drawerBottomMode: "groove"
      }
    },
    sink_cabinet: {
      id: "sink_cabinet", category: "kitchen", label: "وحدة حوض (مطبخ)", short: "حوض",
      defaultName: "وحدة حوض",
      defaults: { w: 80, h: 72, d: 56, heightMode: "net", depthMode: "carcass", assembly: "base", topType: "stretchers", stretcherW: "", backMode: "partial", partialBackH: 28, doors: 2, shelves: 0 }
    },
    oven_unit: {
      id: "oven_unit", category: "kitchen", label: "وحدة فرن / بوتاجاز بلت إن", short: "فرن",
      defaultName: "وحدة فرن",
      defaults: {
        w: 60, h: 72, d: 56, heightMode: "net", depthMode: "carcass", assembly: "base", topType: "stretchers", stretcherW: "", backMode: "none",
        ovenOpeningH: 59, runnerPreset: "workshop", runnerDeductionMm: "", drawerBoxDMode: "auto", drawerBoxD: "", drawerBottomMode: "groove"
      }
    },
    tall_cabinet: {
      id: "tall_cabinet", category: "kitchen", label: "دولاب طولي / ثلاجة (مطبخ)", short: "طولي",
      defaultName: "دولاب طولي",
      defaults: {
        w: 60, h: 210, d: 58, heightMode: "net", depthMode: "carcass", assembly: "upper", topType: "full", backMode: "groove",
        tallLayout: "pantry", lowerH: 72, ovenH: 59, microH: 38, fridgeH: 175, doors: 2, shelvesLower: 1, shelvesUpper: 3
      }
    },
    corner_l: {
      id: "corner_l", category: "kitchen", label: "وحدة زاوية حرف L (90°)", short: "زاوية L",
      defaultName: "زاوية حرف L",
      defaults: { w: 90, wLeft: 90, h: 72, d: 56, dLeft: 56, heightMode: "net", depthMode: "carcass", assembly: "base", topType: "stretchers", stretcherW: "", backMode: "groove", doors: 2, shelves: 1 }
    },
    corner_blind: {
      id: "corner_blind", category: "kitchen", label: "وحدة زاوية عمياء (Blind Corner)", short: "زاوية عمياء",
      defaultName: "زاوية عمياء",
      defaults: { w: 105, h: 72, d: 56, heightMode: "net", depthMode: "carcass", assembly: "base", topType: "stretchers", stretcherW: "", backMode: "groove", blindW: 60, fillerW: 5, doors: 1, shelves: 1 }
    },
    wardrobe: {
      id: "wardrobe", category: "furniture", label: "دولاب ملابس متعدد الأقسام", short: "دولاب ملابس",
      defaultName: "دولاب ملابس",
      defaults: {
        w: 160, h: 210, d: 60, heightMode: "net", depthMode: "carcass", assembly: "upper", topType: "full", backMode: "groove",
        baysCount: 2, doorType: "hinged", doors: 4, shelvesPerBay: 3, rodsCount: 1, internalDrawers: 2,
        runnerPreset: "workshop", runnerDeductionMm: "", drawerBoxDMode: "auto", drawerBoxD: "", drawerBottomMode: "groove"
      }
    },
    chest_komod: {
      id: "chest_komod", category: "furniture", label: "كومود / شيفونيرة", short: "كومود",
      defaultName: "كومود",
      defaults: {
        w: 55, h: 55, d: 45, heightMode: "net", depthMode: "carcass", assembly: "upper", topType: "full", backMode: "groove",
        topMode: "inside", frontOverhangCm: 0, sideOverhangCm: 0, backOverhangCm: 0, frontOverhangFrom: "face",
        topThicknessMm: "", topEdge: "trl",
        openShelfH: 0, drawerCount: 3, drawerMode: "equal", customHeights: "16, 19, 20",
        runnerPreset: "workshop", runnerDeductionMm: "", drawerBoxDMode: "auto", drawerBoxD: "", drawerBoxHMode: "auto", drawerBoxH: "", drawerBottomMode: "groove"
      }
    },
    bookcase_tv: {
      id: "bookcase_tv", category: "furniture", label: "مكتبة / وحدة تلفزيون", short: "مكتبة/TV",
      defaultName: "مكتبة / TV",
      defaults: {
        w: 140, h: 55, d: 40, heightMode: "net", depthMode: "carcass", assembly: "upper", topType: "full", backMode: "groove",
        topMode: "inside", frontOverhangCm: 0, sideOverhangCm: 0, backOverhangCm: 0, frontOverhangFrom: "face",
        topThicknessMm: "", topEdge: "trl",
        baysCount: 3, shelvesPerBay: 1, bottomDoors: 2, bottomDrawers: 0,
        runnerPreset: "workshop", runnerDeductionMm: "", drawerBoxDMode: "auto", drawerBoxD: "", drawerBottomMode: "groove"
      }
    }
  };

  function posNum(v, fallback) {
    const n = typeof v === "number" ? v : num(v);
    return isFinite(n) && n > 0 ? n : fallback;
  }

  function nonNegNum(v, fallback) {
    const n = typeof v === "number" ? v : num(v);
    return isFinite(n) && n >= 0 ? n : fallback;
  }

  function intRange(v, min, max, fallback) {
    const n = typeof v === "number" ? v : num(v);
    if (!Number.isInteger(n)) {
      if (isFinite(n) && Math.floor(n) === n) return Math.max(min, Math.min(max, n));
      return fallback;
    }
    return Math.max(min, Math.min(max, n));
  }

  function normalizeWorkshop(raw) {
    raw = raw && typeof raw === "object" ? raw : {};
    const d = DEFAULT_WORKSHOP;
    const backPreset = BACK_THICK_PRESETS.includes(raw.backThickPreset) ? raw.backThickPreset : d.backThickPreset;
    let tBackMm = posNum(raw.tBackMm, d.tBackMm);
    if (backPreset === "5") tBackMm = 5;
    else if (backPreset === "8") tBackMm = 8;

    const dbPreset = BACK_THICK_PRESETS.includes(raw.drawerBottomPreset) ? raw.drawerBottomPreset : d.drawerBottomPreset;
    let tDrawerBottomMm = posNum(raw.tDrawerBottomMm, d.tDrawerBottomMm);
    if (dbPreset === "5") tDrawerBottomMm = 5;
    else if (dbPreset === "8") tDrawerBottomMm = 8;

    const runnerPreset = RUNNER_PRESETS[raw.drawerRunnerPreset] ? raw.drawerRunnerPreset : d.drawerRunnerPreset;
    const runnerDed = runnerPreset === "custom"
      ? nonNegNum(raw.drawerRunnerDeductionMm, d.drawerRunnerDeductionMm)
      : RUNNER_PRESETS[runnerPreset].deductionMm;

    const str = (k, def) => {
      const val = raw[k];
      return typeof val === "string" && val.trim() ? val.trim() : def;
    };

    return {
      tBodyMm: posNum(raw.tBodyMm, d.tBodyMm),
      tDoorMm: posNum(raw.tDoorMm, d.tDoorMm),
      backThickPreset: backPreset,
      tBackMm,
      drawerBottomPreset: dbPreset,
      tDrawerBottomMm,
      grooveDepthMm: nonNegNum(raw.grooveDepthMm, d.grooveDepthMm),
      backClearanceMm: nonNegNum(raw.backClearanceMm, d.backClearanceMm),
      stretcherW: posNum(raw.stretcherW, d.stretcherW),
      legHeight: nonNegNum(raw.legHeight, d.legHeight),
      doorGapMm: nonNegNum(raw.doorGapMm, d.doorGapMm),
      shelfWidthGapMm: nonNegNum(raw.shelfWidthGapMm, d.shelfWidthGapMm),
      shelfDepthSetback: nonNegNum(raw.shelfDepthSetback, d.shelfDepthSetback),
      drawerRunnerPreset: runnerPreset,
      drawerRunnerDeductionMm: runnerDed,
      drawerBoxBackGap: nonNegNum(raw.drawerBoxBackGap, d.drawerBoxBackGap),
      drawerBoxHeightClearance: nonNegNum(raw.drawerBoxHeightClearance, d.drawerBoxHeightClearance),
      drawerHandleProfileCm: nonNegNum(raw.drawerHandleProfileCm, d.drawerHandleProfileCm),
      drawerRunnerHeightCm: nonNegNum(raw.drawerRunnerHeightCm, d.drawerRunnerHeightCm),
      drawerHandleGapCm: nonNegNum(raw.drawerHandleGapCm, d.drawerHandleGapCm),
      matBody: str("matBody", d.matBody),
      matDoor: str("matDoor", d.matDoor),
      matBack: str("matBack", d.matBack),
      bodyEdgeLabel: str("bodyEdgeLabel", d.bodyEdgeLabel),
      doorEdgeLabel: str("doorEdgeLabel", d.doorEdgeLabel),
      grainMode: raw.grainMode === "matched" ? "matched" : "auto",
      includeToeKick: !!raw.includeToeKick,
      minOffcutCm: nonNegNum(raw.minOffcutCm, d.minOffcutCm)
    };
  }

  function normalizeUnit(raw, workshop) {
    const ws = normalizeWorkshop(workshop);
    raw = raw && typeof raw === "object" ? raw : {};
    const type = UNIT_CATALOG[raw.type] ? raw.type : "base_cabinet";
    const meta = UNIT_CATALOG[type];
    const defs = meta.defaults;
    const out = {
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : "u1",
      type,
      name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : meta.defaultName,
      qty: intRange(raw.qty, 1, 99, 1),
      w: posNum(raw.w, defs.w),
      h: posNum(raw.h, defs.h),
      d: posNum(raw.d, defs.d),
      heightMode: raw.heightMode === "total" ? "total" : "net",
      legHeight: raw.legHeight !== undefined && raw.legHeight !== "" ? nonNegNum(raw.legHeight, ws.legHeight) : "",
      depthMode: raw.depthMode === "total" ? "total" : "carcass",
      assembly: raw.assembly === "base" || raw.assembly === "upper" ? raw.assembly : defs.assembly,
      topType: raw.topType === "stretchers" || raw.topType === "full" ? raw.topType : defs.topType,
      stretcherW: raw.stretcherW !== undefined && raw.stretcherW !== "" ? posNum(raw.stretcherW, ws.stretcherW) : "",
      railOrient: raw.railOrient === "flat" ? "flat" : "standing",
      frontRailMode: raw.frontRailMode === "inset" ? "inset" : "flush",
      frontRailInset: raw.frontRailInset !== undefined && raw.frontRailInset !== "" ? nonNegNum(raw.frontRailInset, 3.5) : "",
      doorShortenMode: raw.doorShortenMode === "handle" ? "handle" : "none",
      doorShortenCm: raw.doorShortenCm !== undefined && raw.doorShortenCm !== "" ? posNum(raw.doorShortenCm, 3.5) : "",
      backMode: ["groove", "flush", "inset", "partial", "none"].includes(raw.backMode) ? raw.backMode : defs.backMode,
      matBody: typeof raw.matBody === "string" ? raw.matBody.trim() : "",
      matDoor: typeof raw.matDoor === "string" ? raw.matDoor.trim() : "",
      matBack: typeof raw.matBack === "string" ? raw.matBack.trim() : "",
      sideEdgeMode: ["auto", "front_top", "front_top_bottom", "front"].includes(raw.sideEdgeMode) ? raw.sideEdgeMode : "auto"
    };

    // حقول إضافية حسب نوع الوحدة
    if (defs.doors !== undefined) out.doors = intRange(raw.doors, 0, 8, defs.doors);
    if (defs.doorType !== undefined) {
      const allowed = type === "wardrobe" ? ["hinged", "sliding"] : ["hinged", "flip"];
      out.doorType = allowed.includes(raw.doorType) ? raw.doorType : defs.doorType;
    }
    if (defs.shelves !== undefined) out.shelves = intRange(raw.shelves, 0, 10, defs.shelves);
    if (defs.partialBackH !== undefined) out.partialBackH = posNum(raw.partialBackH, defs.partialBackH);
    if (defs.ovenOpeningH !== undefined) out.ovenOpeningH = posNum(raw.ovenOpeningH, defs.ovenOpeningH);
    if (defs.tallLayout !== undefined) {
      out.tallLayout = ["pantry", "oven_tall", "fridge"].includes(raw.tallLayout) ? raw.tallLayout : defs.tallLayout;
      out.lowerH = posNum(raw.lowerH, defs.lowerH);
      out.ovenH = posNum(raw.ovenH, defs.ovenH);
      out.microH = nonNegNum(raw.microH, defs.microH);
      out.fridgeH = posNum(raw.fridgeH, defs.fridgeH);
      out.shelvesLower = intRange(raw.shelvesLower, 0, 6, defs.shelvesLower);
      out.shelvesUpper = intRange(raw.shelvesUpper, 0, 8, defs.shelvesUpper);
    }
    if (type === "corner_l") {
      out.wLeft = posNum(raw.wLeft, defs.wLeft);
      out.dLeft = posNum(raw.dLeft, defs.dLeft);
    }
    if (type === "corner_blind") {
      out.blindW = posNum(raw.blindW, defs.blindW);
      out.fillerW = nonNegNum(raw.fillerW, defs.fillerW);
    }
    if (defs.drawerCount !== undefined) {
      out.drawerCount = intRange(raw.drawerCount, 1, 8, defs.drawerCount);
      out.drawerMode = raw.drawerMode === "custom" ? "custom" : "equal";
      out.customHeights = typeof raw.customHeights === "string" ? raw.customHeights : defs.customHeights;
    }
    if (defs.openShelfH !== undefined) out.openShelfH = nonNegNum(raw.openShelfH, defs.openShelfH);
    if (defs.runnerPreset !== undefined) {
      out.runnerPreset = raw.runnerPreset === "workshop" || RUNNER_PRESETS[raw.runnerPreset] ? raw.runnerPreset : "workshop";
      out.runnerDeductionMm = raw.runnerDeductionMm !== undefined && raw.runnerDeductionMm !== "" ? nonNegNum(raw.runnerDeductionMm, ws.drawerRunnerDeductionMm) : "";
      out.drawerBoxDMode = ["auto", "30", "35", "40", "45", "50", "55", "custom"].includes(raw.drawerBoxDMode) ? raw.drawerBoxDMode : "auto";
      out.drawerBoxD = raw.drawerBoxD !== undefined && raw.drawerBoxD !== "" ? posNum(raw.drawerBoxD, 45) : "";
      if (defs.drawerBoxHMode !== undefined) {
        out.drawerBoxHMode = raw.drawerBoxHMode === "custom" ? "custom" : "auto";
        out.drawerBoxH = raw.drawerBoxH !== undefined && raw.drawerBoxH !== "" ? posNum(raw.drawerBoxH, 14) : "";
      }
      out.drawerBottomMode = raw.drawerBottomMode === "flush" ? "flush" : "groove";
    }
    if (defs.baysCount !== undefined) out.baysCount = intRange(raw.baysCount, 1, 6, defs.baysCount);
    if (defs.shelvesPerBay !== undefined) out.shelvesPerBay = intRange(raw.shelvesPerBay, 0, 8, defs.shelvesPerBay);
    if (defs.rodsCount !== undefined) out.rodsCount = intRange(raw.rodsCount, 0, 4, defs.rodsCount);
    if (defs.internalDrawers !== undefined) out.internalDrawers = intRange(raw.internalDrawers, 0, 6, defs.internalDrawers);
    if (defs.bottomDoors !== undefined) out.bottomDoors = intRange(raw.bottomDoors, 0, 6, defs.bottomDoors);
    if (defs.bottomDrawers !== undefined) out.bottomDrawers = intRange(raw.bottomDrawers, 0, 4, defs.bottomDrawers);
    if (type === "chest_komod" || type === "bookcase_tv") {
      out.topMode = raw.topMode === "outside" ? "outside" : "inside";
      out.frontOverhangCm = nonNegNum(raw.frontOverhangCm, 0);
      out.sideOverhangCm = nonNegNum(raw.sideOverhangCm, 0);
      out.backOverhangCm = nonNegNum(raw.backOverhangCm, 0);
      out.frontOverhangFrom = raw.frontOverhangFrom === "carcass" ? "carcass" : "face";
      let topT = "";
      if (raw.topThicknessMm !== undefined && raw.topThicknessMm !== null && String(raw.topThicknessMm).trim() !== "") {
        const tn = num(raw.topThicknessMm);
        if (isFinite(tn) && tn > 0) topT = tn;
      }
      out.topThicknessMm = topT;
      out.topEdge = raw.topEdge === undefined || raw.topEdge === null
        ? "trl"
        : orderedSides(parseSides(String(raw.topEdge)));
    }
    return out;
  }

  function resolveDimensions(unit, ws, globalSettings) {
    const gs = globalSettings || {};
    const tBody = ws.tBodyMm / 10;
    const tDoor = ws.tDoorMm / 10;
    const tBack = ws.tBackMm / 10;
    const tDrawerBottom = ws.tDrawerBottomMm / 10;
    const grooveDist = isFinite(num(gs.grooveDist)) && num(gs.grooveDist) >= 0 ? num(gs.grooveDist) : 1;
    const grooveDepth = ws.grooveDepthMm / 10;
    const backClearance = ws.backClearanceMm / 10;
    const doorGap = ws.doorGapMm / 10;
    const shelfWidthGap = ws.shelfWidthGapMm / 10;
    const stretcherW = unit.stretcherW !== "" && unit.stretcherW > 0 ? unit.stretcherW : ws.stretcherW;
    const legH = unit.heightMode === "total"
      ? (unit.legHeight !== "" ? unit.legHeight : ws.legHeight)
      : 0;
    const netH = r2(unit.h - legH);
    const netD = unit.depthMode === "total" ? r2(unit.d - tDoor - 0.2) : r2(unit.d);
    const clearD = r2(netD - grooveDist - tBack);
    const innerW = r2(unit.w - 2 * tBody);
    const topUnit = unit.type === "chest_komod" || unit.type === "bookcase_tv";
    const topOutside = topUnit && unit.topMode === "outside";
    const tTop = topOutside
      ? (unit.topThicknessMm !== "" && unit.topThicknessMm !== undefined && unit.topThicknessMm !== null
        ? unit.topThicknessMm / 10
        : ws.tBodyMm / 10)
      : tBody;
    const sideH = topOutside
      ? (unit.assembly === "base" ? r2(netH - tTop - tBody) : r2(netH - tTop))
      : (unit.assembly === "base" ? r2(netH - tBody) : r2(netH));
    const innerH = topOutside
      ? r2(netH - tTop - tBody)
      : (unit.assembly === "base" && unit.topType === "stretchers"
        ? r2(netH - tBody)
        : r2(netH - 2 * tBody));
    const topSideOverhang = topOutside ? nonNegNum(unit.sideOverhangCm, 0) : 0;
    const topFrontOverhang = topOutside ? nonNegNum(unit.frontOverhangCm, 0) : 0;
    const topBackOverhang = topOutside ? nonNegNum(unit.backOverhangCm, 0) : 0;
    const topL = topOutside ? r2(unit.w + 2 * topSideOverhang) : innerW;
    const topW = topOutside
      ? r2(netD + topBackOverhang + topFrontOverhang + (unit.frontOverhangFrom === "face" ? tDoor + 0.2 : 0))
      : netD;
    const topGrooveDist = topOutside ? r2(grooveDist + topBackOverhang) : grooveDist;
    const topEdge = topOutside ? (unit.topEdge === undefined ? "trl" : unit.topEdge) : "t";
    const railFlat = unit.railOrient === "flat";
    const railDepth = railFlat ? stretcherW : tBody;
    const frontRailInset = unit.frontRailMode === "inset"
      ? (unit.frontRailInset !== "" ? unit.frontRailInset : 3.5)
      : 0;
    const doorShorten = unit.doorShortenMode === "handle"
      ? (unit.doorShortenCm !== "" ? unit.doorShortenCm : 3.5)
      : 0;

    return {
      tBody, tDoor, tBack, tDrawerBottom, grooveDist, grooveDepth, backClearance,
      doorGap, shelfWidthGap, shelfDepthSetback: ws.shelfDepthSetback, stretcherW,
      railFlat, railDepth, frontRailInset, doorShorten,
      legH, netH, netD, clearD, innerW, sideH, innerH,
      topOutside, tTop, topL, topW, topGrooveDist, topEdge,
      topSideOverhang, topFrontOverhang, topBackOverhang,
      matBody: unit.matBody || ws.matBody,
      matDoor: unit.matDoor || ws.matDoor,
      matBack: unit.matBack || ws.matBack,
      grainMode: ws.grainMode
    };
  }

  function validateUnit(rawUnit, workshop, globalSettings) {
    const ws = normalizeWorkshop(workshop);
    const unit = normalizeUnit(rawUnit, ws);
    const dim = resolveDimensions(unit, ws, globalSettings);
    const errors = [];
    const warnings = [];

    if (!(unit.w > 0) || !(unit.h > 0) || !(unit.d > 0)) errors.push("لازم الطول والعرض والعمق يكونوا أكبر من صفر.");
    if (!(dim.netH > dim.tBody * 3)) errors.push("صافي ارتفاع العلبة بعد خصم الأرجل صغير جداً (" + fmt1(dim.netH) + " سم).");
    if (!(dim.netD > dim.grooveDist + dim.tBack + 4)) errors.push("صافي عمق العلبة صغير جداً بالنسبة لمفحار الظهر.");
    if (!(dim.innerW > 2)) errors.push("عرض العلبة أصغر من تخانة الجنبين.");

    // تحقق من مدخلات القرصة الخارجية كما اتكتبت (قبل التطبيع)
    if (dim.topOutside) {
      const rawObj = rawUnit && typeof rawUnit === "object" ? rawUnit : {};
      const rawPresent = v => v !== undefined && v !== null && String(v).trim() !== "";
      [
        ["frontOverhangCm", "البروز الأمامي"],
        ["sideOverhangCm", "البروز الجانبي"],
        ["backOverhangCm", "البروز الخلفي"]
      ].forEach(([key, label]) => {
        if (!rawPresent(rawObj[key])) return;
        const n = num(rawObj[key]);
        if (!isFinite(n) || n < 0) errors.push(label + " لازم يكون 0 أو أكبر.");
      });
      if (rawPresent(rawObj.topThicknessMm)) {
        const tn = num(rawObj.topThicknessMm);
        if (!isFinite(tn) || !(tn > 0)) errors.push("تخانة القرصة لازم تكون أكبر من صفر أو تسيبها فارغة.");
      }
      if (!(dim.tTop > 0)) {
        errors.push("تخانة القرصة لازم تكون أكبر من صفر.");
      } else {
        if (!(dim.sideH > 0)) errors.push("ارتفاع الجنب في وضع القرصة الخارجية لازم يكون أكبر من صفر.");
        if (!(dim.innerH > 0)) errors.push("الارتفاع الداخلي في وضع القرصة الخارجية لازم يكون أكبر من صفر.");
        if (!(dim.topL > 0) || !(dim.topW > 0)) errors.push("مقاس القرصة لازم يكون أكبر من صفر.");
      }
    }

    if (unit.type === "corner_l") {
      const effDR = dim.netD;
      const effDL = unit.depthMode === "total" ? r2(unit.dLeft - dim.tDoor - 0.2) : r2(unit.dLeft);
      if (!(unit.wLeft > effDR + 10)) errors.push("العرض الشمال في زاوية L لازم يكون أكبر من العمق اليمين.");
      if (!(unit.w > effDL + 10)) errors.push("العرض اليمين في زاوية L لازم يكون أكبر من العمق الشمال.");
    }
    if (unit.type === "corner_blind") {
      const opening = unit.w - unit.blindW - unit.fillerW;
      if (!(opening >= 15)) errors.push("الفتحة المتبقية بعد السُدّة والفيلر في الزاوية العمياء صغيرة جداً (" + fmt1(opening) + " سم).");
    }
    if (unit.type === "oven_unit") {
      if (unit.ovenOpeningH >= dim.netH - dim.tBody) errors.push("ارتفاع فتحة الفرن أكبر من صافي ارتفاع العلبة.");
    }
    if (unit.type === "tall_cabinet") {
      if (unit.tallLayout === "pantry" && unit.lowerH >= dim.netH - 10) errors.push("ارتفاع الجزء السفلي أكبر من ارتفاع الدولاب الطولي.");
      if (unit.tallLayout === "fridge" && unit.fridgeH >= dim.netH - 8) warnings.push("ارتفاع مكان الثلاجة قريب من ارتفاع الدولاب — مفيش مساحة كافية لضلفة علوية.");
    }

    const gThickMm = globalSettings && isFinite(num(globalSettings.grooveThick)) ? num(globalSettings.grooveThick) : NaN;
    if (unit.backMode === "groove" && isFinite(gThickMm) && gThickMm > 0 && ws.tBackMm > gThickMm) {
      warnings.push("تخانة الضهر (" + ws.tBackMm + " مم) أكبر من تخانة المفحار في الإعدادات (" + gThickMm + " مم).");
    }
    if (dim.topOutside && unit.frontOverhangFrom === "carcass") {
      const hasFronts = (unit.doors || 0) > 0 || (unit.drawerCount || 0) > 0
        || (unit.bottomDoors || 0) > 0 || (unit.bottomDrawers || 0) > 0;
      if (hasFronts && unit.frontOverhangCm <= dim.tDoor + 0.2 + 1e-9) {
        warnings.push("البروز الأمامي (" + fmt1(unit.frontOverhangCm) + " سم) محسوب من حرف العلبة ومش أكبر من تخانة الوش + الخلوص ("
          + fmt1(r2(dim.tDoor + 0.2)) + " سم) — البروز مش هيبان قدام الوش.");
      }
    }
    if ((unit.type === "drawer_unit" || unit.type === "chest_komod") && unit.drawerMode === "custom") {
      const targetH = unit.type === "chest_komod"
        ? resolveDrawerFrontPlan(unit, dim).areaH
        : dim.netH;
      const hs = parseCustomHeights(unit.customHeights, unit.drawerCount, targetH);
      const sumH = hs.reduce((a, b) => a + b, 0);
      if (Math.abs(sumH - targetH) > 0.5) {
        warnings.push("مجموع ارتفاعات وشوش الأدراج (" + fmt1(sumH) + " سم) يختلف عن ارتفاع مساحة الأدراج (" + fmt1(targetH) + " سم).");
      }
    }
    if (unit.type === "tall_cabinet" && unit.tallLayout === "oven_tall") {
      if (unit.lowerH + unit.ovenH + unit.microH > dim.netH) {
        errors.push("مجموع ارتفاع الجزء السفلي والفرن والميكروويف أكبر من ارتفاع الدولاب الطولي.");
      }
    }
    if (unit.assembly === "base" && unit.topType === "stretchers" && !dim.topOutside) {
      const minD = unit.type === "corner_l"
        ? Math.min(dim.netD, unit.depthMode === "total" ? r2(unit.dLeft - dim.tDoor - 0.2) : r2(unit.dLeft))
        : dim.netD;
      if (dim.railDepth > minD - dim.tBody) {
        errors.push("عرض العارضة (" + fmt1(dim.stretcherW) + " سم) أكبر من عمق العلبة المتاح.");
      } else if (unit.frontRailMode === "inset" && dim.frontRailInset + 2 * dim.railDepth > minD) {
        const maxInset = Math.max(0, r2(minD - 2 * dim.railDepth));
        errors.push("مسافة دخول العارضة الأمامية كبيرة على عمق العلبة (الحد الأقصى " + fmt1(maxInset) + " سم).");
      }
    }
    if (dim.doorShorten > 0 && (unit.doors || 0) > 0 && dim.doorShorten >= dim.netH - 4) {
      errors.push("مقدار قصر الضلف أكبر من ارتفاع الوحدة.");
    }
    if (dim.doorShorten > 0) {
      const plan = resolveDrawerFrontPlan(unit, dim);
      if (plan && plan.heights.length) {
        const frontOk = plan.heights.every(h => r2(h - 2 * dim.doorGap - dim.doorShorten) > 0);
        if (!frontOk) {
          errors.push("مقدار قصر وشوش الأدراج أكبر من ارتفاع وش الدرج.");
        } else if (unit.drawerBoxHMode !== "custom") {
          const boxHs = plan.heights.map(h => resolveDrawerBoxH(unit, dim, ws, h, plan.heights.length, dim.doorShorten));
          const minBoxH = Math.min.apply(null, boxHs);
          if (!(minBoxH > 0)) {
            errors.push("ارتفاع صندوق الدرج التلقائي للمقبض البلتي صغير جداً (" + fmt1(minBoxH) + " سم).");
          } else if (minBoxH < 8) {
            warnings.push("ارتفاع صندوق الدرج التلقائي للمقبض البلتي أقل من 8 سم (" + fmt1(minBoxH) + " سم).");
          }
        }
      }
    }

    return { ok: errors.length === 0, errors, warnings, unit, dim };
  }

  function grainOf(ws, kind) {
    if (ws.grainMode !== "matched") return "auto";
    // matched mode: الضلف والأجناب والضهر والعوارض تتبع الطول الأساسي للقطعة
    if (kind === "door" || kind === "side" || kind === "back" || kind === "horizontal") return "length";
    return "auto";
  }

  function parseCustomHeights(text, count, totalH) {
    const parts = String(text || "").split(/[,\s،/+]+/).map(s => num(s)).filter(n => isFinite(n) && n > 0);
    if (!parts.length) {
      const h = r2(totalH / count);
      return Array.from({ length: count }, () => h);
    }
    const heights = [];
    for (let i = 0; i < count; i++) heights.push(parts[i] !== undefined ? parts[i] : parts[parts.length - 1]);
    return heights;
  }

  function resolveDrawerFrontPlan(unit, dim) {
    if (unit.type === "drawer_unit") {
      const heights = unit.drawerMode === "custom"
        ? parseCustomHeights(unit.customHeights, unit.drawerCount, dim.netH)
        : Array.from({ length: unit.drawerCount }, () => r2(dim.netH / unit.drawerCount));
      return { heights, areaH: dim.netH, count: unit.drawerCount };
    }
    if (unit.type === "chest_komod") {
      let areaH = dim.topOutside ? r2(dim.netH - dim.tTop) : dim.netH;
      if ((unit.openShelfH || 0) > 0 && unit.openShelfH < dim.netH - 12) {
        areaH = dim.topOutside
          ? r2(areaH - unit.openShelfH)
          : r2(dim.netH - unit.openShelfH - dim.tBody);
      }
      const heights = unit.drawerMode === "custom"
        ? parseCustomHeights(unit.customHeights, unit.drawerCount, areaH)
        : Array.from({ length: unit.drawerCount }, () => r2(areaH / unit.drawerCount));
      return { heights, areaH, count: unit.drawerCount };
    }
    if (unit.type === "oven_unit") {
      const remH = r2(dim.netH - 2 * dim.tBody - unit.ovenOpeningH);
      return {
        heights: remH >= 8 ? [remH] : [],
        areaH: remH,
        count: remH >= 8 ? 1 : 0
      };
    }
    if (unit.type === "bookcase_tv" && (unit.bottomDrawers || 0) > 0) {
      const count = unit.bottomDrawers;
      const areaH = dim.topOutside ? r2(dim.netH - dim.tTop) : dim.netH;
      const h = r2(areaH / count);
      return { heights: Array.from({ length: count }, () => h), areaH, count };
    }
    return null;
  }

  function resolveDrawerBoxH(unit, dim, ws, fh, count, shorten) {
    if (unit.drawerBoxHMode === "custom" && unit.drawerBoxH > 0) return r2(unit.drawerBoxH);
    if (shorten > 0 && count > 0) {
      // وضع المقبض البلتي: ((ارتفاع مساحة الدرج − تخانة القاعدة) ÷ العدد) − القطاع − المجرى − الخلوص
      return r2(fh - dim.tBody / count - ws.drawerHandleProfileCm - ws.drawerRunnerHeightCm - ws.drawerHandleGapCm);
    }
    return Math.max(8, r2(fh - ws.drawerBoxHeightClearance));
  }

  function resolveDrawerDepth(unit, dim, ws) {
    const maxSafe = Math.max(15, r2(dim.clearD - ws.drawerBoxBackGap));
    if (unit.drawerBoxDMode === "custom" && unit.drawerBoxD > 0) return r2(unit.drawerBoxD);
    if (["30", "35", "40", "45", "50", "55"].includes(unit.drawerBoxDMode)) return +unit.drawerBoxDMode;
    // تلقائي: أقرب طول مجرى قياسي أو الصافي
    const std = [55, 50, 45, 40, 35, 30, 25].find(len => len <= maxSafe);
    return std || Math.floor(maxSafe);
  }

  function resolveRunnerDed(unit, ws) {
    if (!unit.runnerPreset || unit.runnerPreset === "workshop") return ws.drawerRunnerDeductionMm / 10;
    if (unit.runnerPreset === "custom") {
      return (unit.runnerDeductionMm !== "" ? unit.runnerDeductionMm : ws.drawerRunnerDeductionMm) / 10;
    }
    return RUNNER_PRESETS[unit.runnerPreset].deductionMm / 10;
  }

  function sideEdgeFor(unit, dim) {
    if (unit.sideEdgeMode === "front_top") return "tr";
    if (unit.sideEdgeMode === "front_top_bottom") return "trl";
    if (unit.sideEdgeMode === "front") return "t";
    if (dim && dim.topOutside) return unit.assembly === "base" ? "t" : "tl";
    return unit.assembly === "base" ? "tr" : "trl";
  }

  function addDrawerPieces(pieces, acc, opts) {
    const {
      unit, dim, ws, openW, frontHeights, frontW, boxDepth,
      addFronts = true, prefix = "", sideSpacerCm = 0, bottomMode = "groove", shorten = 0
    } = opts;
    const runnerDed = resolveRunnerDed(unit, ws);
    const boxOuterW = r2(openW - sideSpacerCm * 2 - runnerDed);
    const boxInnerW = r2(boxOuterW - 2 * dim.tBody);
    const gSide = dim.grooveDepth;
    const backClear = dim.backClearance;
    const resolvedFrontW = frontW !== undefined ? r2(frontW) : r2(unit.w - 2 * dim.doorGap);
    const shortenNote = shorten > 0 ? "مقصور " + fmt1(shorten) + " سم للمقبض البلتي" : "";

    frontHeights.forEach((fh, idx) => {
      const tag = frontHeights.length > 1 ? " #" + (idx + 1) : "";
      if (addFronts && resolvedFrontW > 0) {
        pieces.push({
          name: prefix + "وش درج" + tag,
          l: resolvedFrontW,
          w: r2(fh - 2 * dim.doorGap - shorten),
          n: 1,
          mat: dim.matDoor,
          grain: grainOf(ws, "horizontal"),
          edge: "tbrl",
          groove: "",
          edgeType: "door",
          note: shortenNote
        });
        if (shorten > 0) acc.builtInHandleCm += resolvedFrontW;
        else acc.handles += 1;
      }

      const boxH = resolveDrawerBoxH(unit, dim, ws, fh, frontHeights.length, shorten);

      if (boxOuterW > dim.tBody * 2 + 2) {
        pieces.push({
          name: prefix + "جنب صندوق درج" + tag,
          l: boxDepth,
          w: boxH,
          n: 2,
          mat: dim.matBody,
          grain: grainOf(ws, "horizontal"),
          edge: "t",
          groove: bottomMode === "groove" ? "b" : "",
          edgeType: "body",
          note: ""
        });
        pieces.push({
          name: prefix + "أمام وخلف صندوق درج" + tag,
          l: boxInnerW,
          w: boxH,
          n: 2,
          mat: dim.matBody,
          grain: grainOf(ws, "horizontal"),
          edge: "t",
          groove: bottomMode === "groove" ? "b" : "",
          edgeType: "body",
          note: ""
        });
        const botL = bottomMode === "groove"
          ? r2(boxDepth - 2 * dim.tBody + 2 * gSide - backClear)
          : r2(boxDepth - 0.2);
        const botW = bottomMode === "groove"
          ? r2(boxInnerW + 2 * gSide - backClear)
          : r2(boxOuterW - 0.2);
        pieces.push({
          name: prefix + "قاع درج" + tag,
          l: botL,
          w: botW,
          n: 1,
          mat: dim.matBack,
          grain: "auto",
          edge: "",
          groove: "",
          edgeType: "",
          note: ""
        });
      }
      acc.runners.push({ depth: boxDepth, count: 1 });
    });
  }

  function addStandardCarcass(pieces, unit, dim, ws, opts) {
    opts = opts || {};
    const outside = !!dim.topOutside;
    const grooveBack = unit.backMode === "groove" ? "b" : "";
    const sideEdge = sideEdgeFor(unit, dim);
    const hasTop = opts.hasTop !== false;

    // 1) الأجناب
    pieces.push({
      name: "جنب",
      l: dim.sideH,
      w: dim.netD,
      n: 2,
      mat: dim.matBody,
      grain: grainOf(ws, "side"),
      edge: sideEdge,
      groove: grooveBack,
      edgeType: "body",
      note: ""
    });

    // 2) القاعدة
    if (unit.assembly === "base") {
      pieces.push({
        name: "قاعدة",
        l: r2(unit.w),
        w: dim.netD,
        n: 1,
        mat: dim.matBody,
        grain: grainOf(ws, "horizontal"),
        edge: "trl",
        groove: grooveBack,
        edgeType: "body",
        note: ""
      });
    } else {
      pieces.push({
        name: "قاعدة",
        l: dim.innerW,
        w: dim.netD,
        n: 1,
        mat: dim.matBody,
        grain: grainOf(ws, "horizontal"),
        edge: "t",
        groove: grooveBack,
        edgeType: "body",
        note: ""
      });
    }

    // 3) السقف أو العوارض
    if (hasTop) {
      if (outside) {
        const topNote = grooveBack
          ? "المفحار على بُعد " + fmt1(dim.topGrooveDist) + " سم من الحرف الخلفي"
          : "";
        pieces.push({
          name: "قرصة",
          l: dim.topL,
          w: dim.topW,
          n: 1,
          mat: dim.matBody,
          grain: grainOf(ws, "horizontal"),
          edge: dim.topEdge,
          groove: grooveBack,
          edgeType: "body",
          note: topNote
        });
      } else if (unit.assembly === "base" && unit.topType === "stretchers") {
        const railNote = [
          "العارضة الأمامية " + (unit.frontRailMode === "inset"
            ? "داخلة " + fmt1(dim.frontRailInset) + " سم"
            : "متحدة مع الوش"),
          "خلفية قدام الضهر",
          unit.railOrient === "flat" ? "نايمة" : "واقفة"
        ].join(" · ");
        pieces.push({
          name: "عارضة علوية (أمامية/خلفية)",
          l: dim.innerW,
          w: r2(dim.stretcherW),
          n: 2,
          mat: dim.matBody,
          grain: grainOf(ws, "horizontal"),
          edge: "t",
          groove: "",
          edgeType: "body",
          note: railNote
        });
      } else {
        pieces.push({
          name: "سقف",
          l: dim.innerW,
          w: dim.netD,
          n: 1,
          mat: dim.matBody,
          grain: grainOf(ws, "horizontal"),
          edge: "t",
          groove: grooveBack,
          edgeType: "body",
          note: ""
        });
      }
    }

    // 4) الضهر
    if (unit.backMode !== "none") {
      let bh = 0, bw = 0;
      let note = "";
      if (unit.backMode === "groove") {
        if (outside) {
          bh = r2(dim.innerH + 2 * dim.grooveDepth - dim.backClearance);
        } else if (unit.assembly === "base" && unit.topType === "stretchers") {
          // في العلب السفلية ذات العوارض: الضهر يدخل مفحار القاعدة ويوصل لآخر العلبة من فوق
          bh = r2(dim.sideH + dim.grooveDepth - dim.backClearance);
        } else {
          bh = r2((dim.netH - 2 * dim.tBody) + 2 * dim.grooveDepth - dim.backClearance);
        }
        bw = r2(dim.innerW + 2 * dim.grooveDepth - dim.backClearance);
      } else if (unit.backMode === "partial") {
        bh = r2(unit.partialBackH || 28);
        bw = r2(dim.innerW + 2 * dim.grooveDepth - dim.backClearance);
        note = "ضهر نصفي للحوض";
      } else if (unit.backMode === "flush") {
        bh = r2(outside ? dim.netH - dim.tTop - 0.3 : dim.netH - 0.3);
        bw = r2(unit.w - 0.3);
        note = "ضهر لطش خلف العلبة";
      } else {
        bh = r2(dim.innerH - 0.2);
        bw = r2(dim.innerW - 0.2);
        note = "ضهر داخل العلبة";
      }
      if (bh > 0 && bw > 0) {
        pieces.push({
          name: "ضهر",
          l: bh,
          w: bw,
          n: 1,
          mat: dim.matBack,
          grain: grainOf(ws, "back"),
          edge: "",
          groove: "",
          edgeType: "",
          note
        });
      }
    }

    // 5) الوزرة الاختيارية
    if (unit.heightMode === "total" && dim.legH > 0 && ws.includeToeKick) {
      pieces.push({
        name: "وزرة أمامية",
        l: r2(unit.w),
        w: r2(dim.legH - 0.3),
        n: 1,
        mat: dim.matDoor,
        grain: grainOf(ws, "horizontal"),
        edge: "t",
        groove: "",
        edgeType: "door",
        note: "تغطية الأرجل"
      });
    }
  }

  function addStandardShelves(pieces, acc, count, bayW, clearD, dim, ws, label) {
    if (!(count > 0)) return;
    const shelfL = r2(bayW - dim.shelfWidthGap);
    const shelfW = r2(clearD - dim.shelfDepthSetback);
    if (shelfL <= 0 || shelfW <= 0) return;
    pieces.push({
      name: label || "رف",
      l: shelfL,
      w: shelfW,
      n: count,
      mat: dim.matBody,
      grain: grainOf(ws, "horizontal"),
      edge: "t",
      groove: "",
      edgeType: "body",
      note: ""
    });
    acc.shelfPins += count * 4;
  }

  function hingesPerDoor(doorH) {
    if (doorH >= 170) return 4;
    if (doorH >= 95) return 3;
    return 2;
  }

  function addStandardDoors(pieces, acc, count, totalW, totalH, dim, ws, opts) {
    if (!(count > 0)) return;
    opts = opts || {};
    const doorType = opts.doorType || "hinged";
    const shorten = dim.doorShorten || 0;
    const shortenNote = shorten > 0 ? "مقصور " + fmt1(shorten) + " سم للمقبض البلتي" : "";
    if (doorType === "flip") {
      const dh = r2((totalH / count) - 2 * dim.doorGap);
      const dw = r2(totalW - 2 * dim.doorGap);
      const topDh = r2(dh - shorten);
      const flipShort = shorten > 0 && topDh > 0;
      if (flipShort) {
        pieces.push({
          name: opts.name || "ضلفة قلاب",
          l: dw,
          w: topDh,
          n: 1,
          mat: dim.matDoor,
          grain: grainOf(ws, "horizontal"),
          edge: "tbrl",
          groove: "",
          edgeType: "door",
          note: ["قلاب علوي", shortenNote].join(" · ")
        });
        if (count > 1) {
          pieces.push({
            name: opts.name || "ضلفة قلاب",
            l: dw,
            w: dh,
            n: count - 1,
            mat: dim.matDoor,
            grain: grainOf(ws, "horizontal"),
            edge: "tbrl",
            groove: "",
            edgeType: "door",
            note: "قلاب علوي"
          });
        }
      } else {
        pieces.push({
          name: opts.name || "ضلفة قلاب",
          l: dw,
          w: dh,
          n: count,
          mat: dim.matDoor,
          grain: grainOf(ws, "horizontal"),
          edge: "tbrl",
          groove: "",
          edgeType: "door",
          note: "قلاب علوي"
        });
      }
      acc.flipStays += count;
      acc.hinges += count * 2;
      if (flipShort) {
        acc.builtInHandleCm += dw;
        acc.handles += Math.max(0, count - 1);
      } else {
        acc.handles += count;
      }
      return;
    }
    if (doorType === "sliding") {
      const trackDed = 4.0;
      const overlap = 2.5;
      const dh = r2(totalH - trackDed - shorten);
      if (!(dh > 0)) return;
      const dw = r2(((totalW - 2 * dim.tBody + overlap * (count - 1)) / count));
      pieces.push({
        name: opts.name || "ضلفة جرار",
        l: dh,
        w: dw,
        n: count,
        mat: dim.matDoor,
        grain: grainOf(ws, "door"),
        edge: "tbrl",
        groove: "",
        edgeType: "door",
        note: "جرار (خصم مسار 4 سم + ركوب 2.5 سم)" + (shorten > 0 ? " · " + shortenNote : "")
      });
      acc.slidingSets += 1;
      if (shorten > 0) acc.builtInHandleCm += count * dw;
      else acc.handles += count;
      return;
    }
    const dh = r2(totalH - shorten - 2 * dim.doorGap);
    if (!(dh > 0)) return;
    const dw = r2((totalW / count) - 2 * dim.doorGap);
    pieces.push({
      name: opts.name || "ضلفة",
      l: dh,
      w: dw,
      n: count,
      mat: dim.matDoor,
      grain: grainOf(ws, "door"),
      edge: "tbrl",
      groove: "",
      edgeType: "door",
      note: shortenNote
    });
    acc.hinges += count * hingesPerDoor(dh);
    if (shorten > 0) acc.builtInHandleCm += count * dw;
    else acc.handles += count;
  }

  function newAcc(unit, dim) {
    const isFloor = ["base_cabinet", "drawer_unit", "sink_cabinet", "oven_unit", "tall_cabinet", "corner_l", "corner_blind", "wardrobe", "chest_komod", "bookcase_tv"].includes(unit.type);
    let legs = 0;
    if (isFloor && unit.type !== "chest_komod") {
      if (unit.type === "corner_l") legs = 6;
      else if (unit.w > 95) legs = 6;
      else legs = 4;
    }
    return {
      hinges: 0,
      cornerHinges: 0,
      bifoldHinges: 0,
      flipStays: 0,
      slidingSets: 0,
      runners: [],
      legs,
      handles: 0,
      builtInHandleCm: 0,
      shelfPins: 0,
      rods: 0,
      sinkProtectorCm: 0
    };
  }

  function generateUnitPieces(rawUnit, workshop, globalSettings) {
    const ws = normalizeWorkshop(workshop);
    const v = validateUnit(rawUnit, ws, globalSettings);
    const { unit, dim, errors, warnings } = v;
    if (!v.ok) return { pieces: [], accessories: newAcc(unit, dim), errors, warnings, unit, dim };

    const pieces = [];
    const acc = newAcc(unit, dim);

    switch (unit.type) {
      case "base_cabinet":
      case "upper_cabinet": {
        addStandardCarcass(pieces, unit, dim, ws);
        addStandardShelves(pieces, acc, unit.shelves, dim.innerW, dim.clearD, dim, ws);
        addStandardDoors(pieces, acc, unit.doors, unit.w, dim.netH, dim, ws, { doorType: unit.doorType || "hinged" });
        break;
      }

      case "sink_cabinet": {
        addStandardCarcass(pieces, unit, dim, ws);
        addStandardShelves(pieces, acc, unit.shelves, dim.innerW, dim.clearD, dim, ws);
        addStandardDoors(pieces, acc, unit.doors, unit.w, dim.netH, dim, ws);
        acc.sinkProtectorCm = r2(dim.innerW);
        break;
      }

      case "drawer_unit": {
        addStandardCarcass(pieces, unit, dim, ws);
        const plan = resolveDrawerFrontPlan(unit, dim);
        const boxDepth = resolveDrawerDepth(unit, dim, ws);
        addDrawerPieces(pieces, acc, {
          unit, dim, ws, openW: dim.innerW, frontHeights: plan.heights,
          boxDepth, bottomMode: unit.drawerBottomMode, shorten: dim.doorShorten
        });
        break;
      }

      case "oven_unit": {
        addStandardCarcass(pieces, unit, dim, ws);
        // رف حامل الفرن (دايماً بيتحط تحت فتحة الفرن)
        const shelfDepth = r2(dim.netD - 2);
        pieces.push({
          name: "رف حامل الفرن",
          l: dim.innerW,
          w: shelfDepth,
          n: 1,
          mat: dim.matBody,
          grain: grainOf(ws, "horizontal"),
          edge: "t",
          groove: "",
          edgeType: "body",
          note: "تحت الفرن البلت إن"
        });
        const plan = resolveDrawerFrontPlan(unit, dim);
        if (plan && plan.count > 0) {
          const boxDepth = resolveDrawerDepth(unit, dim, ws);
          addDrawerPieces(pieces, acc, {
            unit, dim, ws, openW: dim.innerW, frontHeights: plan.heights,
            boxDepth, prefix: "أسفل الفرن — ", bottomMode: unit.drawerBottomMode, shorten: dim.doorShorten
          });
        }
        break;
      }

      case "tall_cabinet": {
        addStandardCarcass(pieces, unit, dim, ws);
        const boxShelfD = r2(dim.clearD - dim.shelfDepthSetback);
        if (unit.tallLayout === "fridge") {
          const upperOpenH = r2(dim.netH - 2 * dim.tBody - unit.fridgeH);
          pieces.push({
            name: "رف فاصل فوق الثلاجة",
            l: dim.innerW,
            w: r2(dim.clearD),
            n: 1,
            mat: dim.matBody,
            grain: grainOf(ws, "horizontal"),
            edge: "t",
            groove: "",
            edgeType: "body",
            note: "فوق فتحة الثلاجة (" + fmt1(unit.fridgeH) + " سم)"
          });
          if (upperOpenH >= 15 && unit.doors > 0) {
            const topDoorH = r2(dim.netH - unit.fridgeH - dim.tBody);
            addStandardDoors(pieces, acc, unit.doors, unit.w, topDoorH, dim, ws, { name: "ضلفة فوق الثلاجة" });
          }
        } else if (unit.tallLayout === "oven_tall") {
          const lowerDoorsH = r2(unit.lowerH);
          const remainingH = r2(dim.netH - lowerDoorsH - unit.ovenH - unit.microH);
          // رفين ثابتين للفرن + فوق الفرن/الميكرويف
          const fixedCount = unit.microH > 0 ? 3 : 2;
          pieces.push({
            name: "رف ثابت (فاصل فرن)",
            l: dim.innerW,
            w: r2(dim.clearD),
            n: fixedCount,
            mat: dim.matBody,
            grain: grainOf(ws, "horizontal"),
            edge: "t",
            groove: "",
            edgeType: "body",
            note: ""
          });
          addStandardShelves(pieces, acc, unit.shelvesLower, dim.innerW, dim.clearD, dim, ws, "رف سفلي");
          if (unit.doors > 0) {
            addStandardDoors(pieces, acc, unit.doors, unit.w, lowerDoorsH, dim, ws, { name: "ضلفة سفلية" });
            if (remainingH >= 15) {
              addStandardDoors(pieces, acc, unit.doors, unit.w, remainingH, dim, ws, { name: "ضلفة علوية" });
              addStandardShelves(pieces, acc, unit.shelvesUpper, dim.innerW, dim.clearD, dim, ws, "رف علوي");
            }
          }
        } else {
          // بانتري تخزين
          pieces.push({
            name: "رف ثابت فاصل",
            l: dim.innerW,
            w: r2(dim.clearD),
            n: 1,
            mat: dim.matBody,
            grain: grainOf(ws, "horizontal"),
            edge: "t",
            groove: "",
            edgeType: "body",
            note: "فاصل على ارتفاع " + fmt1(unit.lowerH) + " سم"
          });
          addStandardShelves(pieces, acc, unit.shelvesLower, dim.innerW, dim.clearD, dim, ws, "رف سفلي");
          addStandardShelves(pieces, acc, unit.shelvesUpper, dim.innerW, dim.clearD, dim, ws, "رف علوي");
          if (unit.doors > 0) {
            const upperH = r2(dim.netH - unit.lowerH);
            addStandardDoors(pieces, acc, unit.doors, unit.w, unit.lowerH, dim, ws, { name: "ضلفة سفلية" });
            if (upperH >= 15) {
              addStandardDoors(pieces, acc, unit.doors, unit.w, upperH, dim, ws, { name: "ضلفة علوية" });
            }
          }
        }
        void boxShelfD;
        break;
      }

      case "corner_l": {
        const wR = r2(unit.w), wL = r2(unit.wLeft);
        const dR = dim.netD;
        const dL = unit.depthMode === "total" ? r2(unit.dLeft - dim.tDoor - 0.2) : r2(unit.dLeft);
        const cutR = r2(wR - dL), cutL = r2(wL - dR);
        const grooveBack = unit.backMode === "groove" ? "b" : "";
        const lNote = "تفريغ زاوية L (" + fmt1(cutR) + "×" + fmt1(cutL) + " سم)";
        // قاعدة كاملة مستطيل بتفريغ
        pieces.push({
          name: "قاعدة زاوية L",
          l: wR,
          w: wL,
          n: 1,
          mat: dim.matBody,
          grain: "auto",
          edge: "tl",
          groove: grooveBack ? "br" : "",
          edgeType: "body",
          note: lNote
        });
        // جنبين خارجيين
        pieces.push({
          name: "جنب يمين زاوية",
          l: dim.sideH,
          w: dR,
          n: 1,
          mat: dim.matBody,
          grain: grainOf(ws, "side"),
          edge: sideEdgeFor(unit),
          groove: grooveBack,
          edgeType: "body",
          note: ""
        });
        pieces.push({
          name: "جنب شمال زاوية",
          l: dim.sideH,
          w: dL,
          n: 1,
          mat: dim.matBody,
          grain: grainOf(ws, "side"),
          edge: sideEdgeFor(unit),
          groove: grooveBack,
          edgeType: "body",
          note: ""
        });
        if (unit.topType === "stretchers") {
          const cFrontRailNote = [
            unit.frontRailMode === "inset" ? "داخلة " + fmt1(dim.frontRailInset) + " سم" : "متحدة مع الوش",
            unit.railOrient === "flat" ? "نايمة" : "واقفة"
          ].join(" · ");
          pieces.push({ name: "عارضة أمامية يمين", l: r2(cutR - dim.tBody), w: r2(dim.stretcherW), n: 1, mat: dim.matBody, grain: "auto", edge: "t", groove: "", edgeType: "body", note: cFrontRailNote });
          pieces.push({ name: "عارضة أمامية شمال", l: r2(cutL - dim.tBody), w: r2(dim.stretcherW), n: 1, mat: dim.matBody, grain: "auto", edge: "t", groove: "", edgeType: "body", note: cFrontRailNote });
          pieces.push({ name: "عارضة خلفية يمين", l: r2(wR - dim.tBody), w: r2(dim.stretcherW), n: 1, mat: dim.matBody, grain: "auto", edge: "t", groove: "", edgeType: "body", note: "" });
          pieces.push({ name: "عارضة خلفية شمال", l: r2(wL - dim.tBody - dim.stretcherW), w: r2(dim.stretcherW), n: 1, mat: dim.matBody, grain: "auto", edge: "t", groove: "", edgeType: "body", note: "" });
        } else {
          pieces.push({
            name: "سقف زاوية L",
            l: r2(wR - dim.tBody),
            w: r2(wL - dim.tBody),
            n: 1,
            mat: dim.matBody,
            grain: "auto",
            edge: "t",
            groove: grooveBack ? "br" : "",
            edgeType: "body",
            note: lNote
          });
        }
        // ضهرين متعامدين
        if (unit.backMode !== "none") {
          const backH = unit.backMode === "groove"
            ? (unit.assembly === "base" && unit.topType === "stretchers"
              ? r2(dim.sideH + dim.grooveDepth - dim.backClearance)
              : r2((dim.netH - 2 * dim.tBody) + 2 * dim.grooveDepth - dim.backClearance))
            : r2(dim.netH - 0.3);
          const gAdd = unit.backMode === "groove" ? dim.grooveDepth - dim.grooveDist - dim.backClearance : 0;
          pieces.push({
            name: "ضهر زاوية 1",
            l: backH,
            w: r2(wR - dim.tBody + gAdd),
            n: 1,
            mat: dim.matBack,
            grain: "auto",
            edge: "",
            groove: "",
            edgeType: "",
            note: ""
          });
          pieces.push({
            name: "ضهر زاوية 2",
            l: backH,
            w: r2(wL - dim.tBody + gAdd - dim.tBack),
            n: 1,
            mat: dim.matBack,
            grain: "auto",
            edge: "",
            groove: "",
            edgeType: "",
            note: ""
          });
        }
        // أرفف L
        if (unit.shelves > 0) {
          pieces.push({
            name: "رف زاوية L",
            l: r2(wR - dim.tBody - dim.shelfWidthGap),
            w: r2(wL - dim.tBody - dim.shelfWidthGap),
            n: unit.shelves,
            mat: dim.matBody,
            grain: "auto",
            edge: "tl",
            groove: "",
            edgeType: "body",
            note: "تفريغ زاوية L (" + fmt1(cutR + 1.5) + "×" + fmt1(cutL + 1.5) + " سم)"
          });
          acc.shelfPins += unit.shelves * 6;
        }
        // ضلف زاوية L (مفصلية 165° + بي فولد)
        if (unit.doors > 0) {
          const cornerShorten = dim.doorShorten || 0;
          const cornerDoorNote = cornerShorten > 0 ? "مقصور " + fmt1(cornerShorten) + " سم للمقبض البلتي" : "";
          const dh = r2(dim.netH - cornerShorten - 2 * dim.doorGap);
          if (unit.doors === 1) {
            const dwCorner = r2(cutR - 2 * dim.doorGap);
            pieces.push({
              name: "ضلفة زاوية L",
              l: dh,
              w: dwCorner,
              n: 1,
              mat: dim.matDoor,
              grain: grainOf(ws, "door"),
              edge: "tbrl",
              groove: "",
              edgeType: "door",
              note: cornerDoorNote
            });
            acc.cornerHinges += hingesPerDoor(dh);
            if (cornerShorten > 0) acc.builtInHandleCm += dwCorner;
            else acc.handles += 1;
          } else {
            const dwRight = r2(cutR - dim.tDoor - 2 * dim.doorGap);
            const dwLeft = r2(cutL - 2 * dim.doorGap);
            pieces.push({
              name: "ضلفة زاوية يمين",
              l: dh,
              w: dwRight,
              n: 1,
              mat: dim.matDoor,
              grain: grainOf(ws, "door"),
              edge: "tbrl",
              groove: "",
              edgeType: "door",
              note: ["ضلفة زاوية مزدوجة", cornerDoorNote].filter(Boolean).join(" · ")
            });
            pieces.push({
              name: "ضلفة زاوية شمال",
              l: dh,
              w: dwLeft,
              n: 1,
              mat: dim.matDoor,
              grain: grainOf(ws, "door"),
              edge: "tbrl",
              groove: "",
              edgeType: "door",
              note: ["ضلفة زاوية مزدوجة", cornerDoorNote].filter(Boolean).join(" · ")
            });
            const hCount = hingesPerDoor(dh);
            acc.cornerHinges += hCount;
            acc.bifoldHinges += hCount;
            if (cornerShorten > 0) acc.builtInHandleCm += dwRight + dwLeft;
            else acc.handles += 1;
          }
        }
        break;
      }

      case "corner_blind": {
        addStandardCarcass(pieces, unit, dim, ws);
        addStandardShelves(pieces, acc, unit.shelves, dim.innerW, dim.clearD, dim, ws);
        const dh = r2(dim.netH - 2 * dim.doorGap);
        pieces.push({
          name: "سُدّة أمامية (زاوية عمياء)",
          l: dh,
          w: r2(unit.blindW),
          n: 1,
          mat: dim.matDoor,
          grain: grainOf(ws, "door"),
          edge: "tbrl",
          groove: "",
          edgeType: "door",
          note: "جزء ميت"
        });
        if (unit.fillerW > 0) {
          pieces.push({
            name: "فيلر زاوية",
            l: dh,
            w: r2(unit.fillerW),
            n: 1,
            mat: dim.matDoor,
            grain: grainOf(ws, "door"),
            edge: "tbrl",
            groove: "",
            edgeType: "door",
            note: "خلوص فتح الضلفة"
          });
        }
        if (unit.doors > 0) {
          const doorAreaW = r2(unit.w - unit.blindW - unit.fillerW);
          addStandardDoors(pieces, acc, unit.doors, doorAreaW, dim.netH, dim, ws, { name: "ضلفة زاوية عمياء" });
        }
        break;
      }

      case "wardrobe": {
        addStandardCarcass(pieces, unit, dim, ws);
        const bays = Math.max(1, unit.baysCount || 1);
        const dividers = bays - 1;
        if (dividers > 0) {
          pieces.push({
            name: "قاطوع رأسي داخلي",
            l: dim.innerH,
            w: dim.clearD,
            n: dividers,
            mat: dim.matBody,
            grain: grainOf(ws, "side"),
            edge: "t",
            groove: "",
            edgeType: "body",
            note: "مقسم " + bays + " أقسام"
          });
        }
        const bayW = r2((dim.innerW - dividers * dim.tBody) / bays);
        const totalShelves = (unit.shelvesPerBay || 0) * bays;
        addStandardShelves(pieces, acc, totalShelves, bayW, dim.clearD, dim, ws);
        acc.rods += unit.rodsCount || 0;

        if ((unit.internalDrawers || 0) > 0) {
          const boxDepth = resolveDrawerDepth(unit, dim, ws);
          const sideSpacer = unit.doorType === "hinged" ? 2.5 : 0;
          const drwHeights = Array.from({ length: unit.internalDrawers }, () => 18);
          addDrawerPieces(pieces, acc, {
            unit, dim, ws, openW: bayW, frontW: r2(bayW - sideSpacer * 2 - 2 * dim.doorGap),
            frontHeights: drwHeights,
            boxDepth, addFronts: true, prefix: "داخلي — ", sideSpacerCm: sideSpacer, bottomMode: unit.drawerBottomMode
          });
          if (sideSpacer > 0) {
            pieces.push({
              name: "سدابة/فريم مجرى درج داخلي",
              l: r2(unit.internalDrawers * 18),
              w: r2(boxDepth),
              n: 2,
              mat: dim.matBody,
              grain: "auto",
              edge: "t",
              groove: "",
              edgeType: "body",
              note: "إبعاد الدرج عن المفصلة"
            });
          }
        }
        addStandardDoors(pieces, acc, unit.doors, unit.w, dim.netH, dim, ws, { doorType: unit.doorType || "hinged" });
        break;
      }

      case "chest_komod": {
        addStandardCarcass(pieces, unit, dim, ws);
        if ((unit.openShelfH || 0) > 0 && unit.openShelfH < dim.netH - 12) {
          // رف فاصل تحت الفتحة المفتوحة
          pieces.push({
            name: "رف فاصل علوي",
            l: dim.innerW,
            w: dim.netD,
            n: 1,
            mat: dim.matBody,
            grain: grainOf(ws, "horizontal"),
            edge: "t",
            groove: "",
            edgeType: "body",
            note: "أسفل الفتحة المفتوحة (" + fmt1(unit.openShelfH) + " سم)"
          });
        }
        const plan = resolveDrawerFrontPlan(unit, dim);
        const boxDepth = resolveDrawerDepth(unit, dim, ws);
        addDrawerPieces(pieces, acc, {
          unit, dim, ws, openW: dim.innerW, frontHeights: plan.heights,
          boxDepth, bottomMode: unit.drawerBottomMode, shorten: dim.doorShorten
        });
        break;
      }

      case "bookcase_tv": {
        addStandardCarcass(pieces, unit, dim, ws);
        const bays = Math.max(1, unit.baysCount || 1);
        const dividers = bays - 1;
        if (dividers > 0) {
          pieces.push({
            name: "قاطوع رأسي",
            l: dim.innerH,
            w: dim.clearD,
            n: dividers,
            mat: dim.matBody,
            grain: grainOf(ws, "side"),
            edge: "t",
            groove: "",
            edgeType: "body",
            note: ""
          });
        }
        const bayW = r2((dim.innerW - dividers * dim.tBody) / bays);
        addStandardShelves(pieces, acc, (unit.shelvesPerBay || 0) * bays, bayW, dim.clearD, dim, ws);
        if ((unit.bottomDoors || 0) > 0) {
          const doorsTotalW = unit.bottomDrawers > 0 ? r2(unit.w * (unit.bottomDoors / (unit.bottomDoors + 1))) : unit.w;
          const bottomFrontH = dim.topOutside ? r2(dim.netH - dim.tTop) : dim.netH;
          addStandardDoors(pieces, acc, unit.bottomDoors, doorsTotalW, bottomFrontH, dim, ws);
        }
        if ((unit.bottomDrawers || 0) > 0) {
          const plan = resolveDrawerFrontPlan(unit, dim);
          const drwZoneW = unit.bottomDoors > 0 ? r2(bayW) : dim.innerW;
          const drwFrontW = unit.bottomDoors > 0 ? r2(bayW - 2 * dim.doorGap) : r2(unit.w - 2 * dim.doorGap);
          const boxDepth = resolveDrawerDepth(unit, dim, ws);
          addDrawerPieces(pieces, acc, {
            unit, dim, ws, openW: drwZoneW, frontW: drwFrontW, frontHeights: plan.heights,
            boxDepth, bottomMode: unit.drawerBottomMode, shorten: dim.doorShorten
          });
        }
        break;
      }
    }

    // دمج وتنظيف القطع وضربها في عدد الوحدات
    const qty = unit.qty || 1;
    const finalPieces = pieces
      .filter(p => p.l > 0 && p.w > 0 && p.n > 0)
      .map(p => ({ ...p, l: r2(p.l), w: r2(p.w), n: p.n * qty, unitId: unit.id }));

    const scaledAcc = {
      hinges: acc.hinges * qty,
      cornerHinges: acc.cornerHinges * qty,
      bifoldHinges: acc.bifoldHinges * qty,
      flipStays: acc.flipStays * qty,
      slidingSets: acc.slidingSets * qty,
      runners: acc.runners.map(r => ({ depth: r.depth, count: r.count * qty })),
      legs: acc.legs * qty,
      handles: acc.handles * qty,
      builtInHandleCm: r2(acc.builtInHandleCm * qty),
      shelfPins: acc.shelfPins * qty,
      rods: acc.rods * qty,
      sinkProtectorCm: r2(acc.sinkProtectorCm * qty)
    };

    return { pieces: finalPieces, accessories: scaledAcc, errors, warnings, unit, dim };
  }

  function mergeAccessories(list) {
    const out = {
      hinges: 0, cornerHinges: 0, bifoldHinges: 0, flipStays: 0, slidingSets: 0,
      runnersByDepth: Object.create(null), totalRunners: 0,
      legs: 0, handles: 0, builtInHandleCm: 0, shelfPins: 0, rods: 0, sinkProtectorCm: 0
    };
    (list || []).forEach(a => {
      if (!a) return;
      out.hinges += a.hinges || 0;
      out.cornerHinges += a.cornerHinges || 0;
      out.bifoldHinges += a.bifoldHinges || 0;
      out.flipStays += a.flipStays || 0;
      out.slidingSets += a.slidingSets || 0;
      out.legs += a.legs || 0;
      out.handles += a.handles || 0;
      out.builtInHandleCm = r2(out.builtInHandleCm + (a.builtInHandleCm || 0));
      out.shelfPins += a.shelfPins || 0;
      out.rods += a.rods || 0;
      out.sinkProtectorCm = r2(out.sinkProtectorCm + (a.sinkProtectorCm || 0));
      (a.runners || []).forEach(r => {
        const key = String(fmt1(r.depth));
        out.runnersByDepth[key] = (out.runnersByDepth[key] || 0) + (r.count || 0);
        out.totalRunners += r.count || 0;
      });
    });
    return out;
  }

  function generateAllUnits(units, workshop, globalSettings) {
    const ws = normalizeWorkshop(workshop);
    const rows = [];
    const accList = [];
    const unitResults = [];
    (units || []).forEach(u => {
      const res = generateUnitPieces(u, ws, globalSettings);
      unitResults.push(res);
      accList.push(res.accessories);
      res.pieces.forEach(p => {
        rows.push([p.name, p.l, p.w, p.n, p.mat, p.grain, p.edge, p.groove, p.edgeType || "", p.unitId, p.note || ""]);
      });
    });
    return {
      rows,
      accessories: mergeAccessories(accList),
      unitResults
    };
  }

  // ---------------------------------------------------------------------------
  // معاينة 2D SVG للوحدة
  // ---------------------------------------------------------------------------
  function buildUnitSvg(rawUnit, workshop, globalSettings) {
    const ws = normalizeWorkshop(workshop);
    const { unit, dim, ok } = validateUnit(rawUnit, ws, globalSettings);
    if (!ok) {
      return '<div class="unit-svg-empty">عدّل المقاسات لعرض المعاينة</div>';
    }
    const padX = 28, padTop = 18, padBot = 30;
    const totalW = unit.type === "corner_l" ? unit.w : unit.w;
    const totalH = unit.h;
    const boxW = 220, boxH = Math.max(90, Math.min(200, Math.round(boxW * (totalH / Math.max(20, totalW)))));
    const scaleX = boxW / totalW;
    const scaleY = boxH / totalH;
    const legPx = dim.legH * scaleY;
    const cabH = boxH - legPx;
    const tPx = Math.max(2.5, dim.tBody * scaleX);
    const ox = padX, oy = padTop;
    const outside = !!dim.topOutside;
    const slabPx = outside ? Math.max(2.5, dim.tTop * scaleY) : 0;
    const sideOvPx = outside ? Math.min(dim.topSideOverhang * scaleX, Math.max(0, padX - 3)) : 0;
    const vw = boxW + padX * 2, vh = boxH + padTop + padBot;

    let svg = '<svg class="unit-svg" viewBox="0 0 ' + vw + " " + vh + '" role="img" aria-label="معاينة ' + esc(unit.name) + '">';
    svg += '<defs><pattern id="u-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#C9B293" stroke-width="1"/></pattern></defs>';

    // أرجل
    if (legPx > 1) {
      const ly = oy + cabH;
      svg += '<rect x="' + (ox + 6) + '" y="' + ly + '" width="7" height="' + legPx + '" rx="1.5" fill="#7D6B58"/>';
      svg += '<rect x="' + (ox + boxW - 13) + '" y="' + ly + '" width="7" height="' + legPx + '" rx="1.5" fill="#7D6B58"/>';
    }

    // بدن العلبة
    if (outside) {
      svg += '<rect x="' + ox + '" y="' + (oy + slabPx) + '" width="' + boxW + '" height="' + Math.max(2, cabH - slabPx) + '" rx="2" fill="#F8EEDB" stroke="#6E4323" stroke-width="1.8"/>';
      svg += '<rect x="' + (ox - sideOvPx) + '" y="' + oy + '" width="' + (boxW + sideOvPx * 2) + '" height="' + slabPx + '" rx="1.5" fill="#EBD7B8" stroke="#6E4323" stroke-width="1.8"/>';
    } else {
      svg += '<rect x="' + ox + '" y="' + oy + '" width="' + boxW + '" height="' + cabH + '" rx="2" fill="#F8EEDB" stroke="#6E4323" stroke-width="1.8"/>';
    }
    const ix = ox + tPx, iw = Math.max(10, boxW - tPx * 2);
    const topPx = outside ? slabPx : (unit.assembly === "base" && unit.topType === "stretchers" ? Math.max(3, tPx) : tPx);
    const iy = oy + topPx, ih = Math.max(10, cabH - tPx - topPx);
    svg += '<rect x="' + ix + '" y="' + iy + '" width="' + iw + '" height="' + ih + '" fill="#FFFDF8" stroke="#CDBBA0" stroke-width="1"/>';

    // عارضة سفلية مرئية
    if (!outside && unit.assembly === "base" && unit.topType === "stretchers") {
      svg += '<rect x="' + ix + '" y="' + oy + '" width="' + iw + '" height="' + topPx + '" fill="#D9B88C" stroke="#6E4323" stroke-width="1"/>';
    }

    // أرفف
    const shelvesCount = unit.shelves || (unit.shelvesPerBay || 0);
    if (shelvesCount > 0 && unit.type !== "wardrobe" && unit.type !== "bookcase_tv") {
      for (let i = 1; i <= shelvesCount; i++) {
        const sy = iy + (ih * i / (shelvesCount + 1));
        svg += '<line x1="' + ix + '" y1="' + sy + '" x2="' + (ix + iw) + '" y2="' + sy + '" stroke="#9C7A54" stroke-width="1.5" stroke-dasharray="4 2"/>';
      }
    }

    // تقسيمات الدولاب / المكتبة
    if ((unit.baysCount || 1) > 1 && (unit.type === "wardrobe" || unit.type === "bookcase_tv")) {
      const bays = unit.baysCount;
      for (let b = 1; b < bays; b++) {
        const bx = ix + (iw * b / bays);
        svg += '<line x1="' + bx + '" y1="' + iy + '" x2="' + bx + '" y2="' + (iy + ih) + '" stroke="#6E4323" stroke-width="2"/>';
      }
      if (unit.shelvesPerBay > 0) {
        for (let b = 0; b < bays; b++) {
          const x1 = ix + (iw * b / bays) + 2, x2 = ix + (iw * (b + 1) / bays) - 2;
          for (let s = 1; s <= unit.shelvesPerBay; s++) {
            const sy = iy + (ih * s / (unit.shelvesPerBay + 1));
            svg += '<line x1="' + x1 + '" y1="' + sy + '" x2="' + x2 + '" y2="' + sy + '" stroke="#9C7A54" stroke-width="1.3" stroke-dasharray="3 2"/>';
          }
        }
      }
    }

    // فرن
    if (unit.type === "oven_unit") {
      const oh = Math.min(ih * 0.78, unit.ovenOpeningH * scaleY);
      svg += '<rect x="' + (ix + 3) + '" y="' + (oy + topPx + 3) + '" width="' + (iw - 6) + '" height="' + oh + '" rx="3" fill="#2E2A27" stroke="#5A524C" stroke-width="1.2"/>';
      svg += '<rect x="' + (ix + 9) + '" y="' + (oy + topPx + 14) + '" width="' + (iw - 18) + '" height="' + Math.max(8, oh - 22) + '" rx="2" fill="#46423E"/>';
      svg += '<text x="' + (ox + boxW / 2) + '" y="' + (oy + topPx + oh / 2 + 4) + '" text-anchor="middle" font-size="10" fill="#F5E6CC">فرن</text>';
    }

    // أدراج (وحدة أدراج / كومود)
    if (unit.type === "drawer_unit" || unit.type === "chest_komod") {
      const rawOpen = unit.openShelfH || 0;
      const useOpen = outside ? (rawOpen > 0 && rawOpen < dim.netH - 12) : rawOpen > 0;
      const openPx = (useOpen ? rawOpen : 0) * scaleY;
      const dTop = outside ? oy + slabPx + openPx : oy + openPx;
      const dTotH = outside ? Math.max(4, cabH - slabPx - openPx) : cabH - openPx;
      const heights = unit.drawerMode === "custom"
        ? parseCustomHeights(unit.customHeights, unit.drawerCount, dTotH / scaleY)
        : Array.from({ length: unit.drawerCount }, () => (dTotH / scaleY) / unit.drawerCount);
      const sumH = heights.reduce((a, b) => a + b, 0) || 1;
      const shortPx = (dim.doorShorten || 0) * scaleY;
      let curY = dTop;
      heights.forEach(dh => {
        const pxH = dTotH * (dh / sumH);
        if (shortPx > 0.05) {
          // الوش مقصوص من فوق، وشريط الألومنيوم للمقبض البلتي في الفراغ أعلاه
          const stripH = Math.max(2, shortPx - 2.5);
          const frontY = curY + stripH + 3;
          const frontH = Math.max(3, pxH - stripH - 5);
          svg += '<rect x="' + (ox + 3) + '" y="' + (curY + 1.5) + '" width="' + (boxW - 6) + '" height="' + stripH + '" rx="1" fill="#BFC2C6" stroke="#5D5853" stroke-width="0.9"/>';
          svg += '<rect x="' + (ox + 2) + '" y="' + frontY + '" width="' + (boxW - 4) + '" height="' + frontH + '" rx="2" fill="#EBD7B8" stroke="#6E4323" stroke-width="1.2"/>';
        } else {
          svg += '<rect x="' + (ox + 2) + '" y="' + (curY + 2) + '" width="' + (boxW - 4) + '" height="' + Math.max(6, pxH - 4) + '" rx="2" fill="#EBD7B8" stroke="#6E4323" stroke-width="1.2"/>';
          svg += '<line x1="' + (ox + boxW / 2 - 14) + '" y1="' + (curY + pxH / 2) + '" x2="' + (ox + boxW / 2 + 14) + '" y2="' + (curY + pxH / 2) + '" stroke="#4C2D17" stroke-width="2.4" stroke-linecap="round"/>';
        }
        curY += pxH;
      });
    }

    // ضلف (مفصلية / قلاب / جرار)
    const doors = unit.doors || 0;
    if (doors > 0 && unit.type !== "drawer_unit" && unit.type !== "chest_komod") {
      const doorStart = unit.type === "tall_cabinet" && unit.tallLayout === "fridge"
        ? oy
        : oy;
      const doorAreaH = unit.type === "tall_cabinet" && unit.tallLayout === "fridge"
        ? Math.max(12, (dim.netH - unit.fridgeH) * scaleY)
        : cabH;
      const doorShortPx = (dim.doorShorten || 0) * scaleY;
      if (unit.doorType === "flip") {
        const fh = doorAreaH / doors;
        for (let i = 0; i < doors; i++) {
          const topShift = i === 0 ? doorShortPx : 0;
          const dy = doorStart + i * fh + topShift;
          const ph = Math.max(8, fh - 4 - topShift);
          svg += '<rect x="' + (ox + 2) + '" y="' + (dy + 2) + '" width="' + (boxW - 4) + '" height="' + ph + '" rx="2" fill="rgba(235,215,184,0.82)" stroke="#6E4323" stroke-width="1.2"/>';
          svg += '<line x1="' + (ox + boxW / 2 - 14) + '" y1="' + (dy + 2 + ph - 5) + '" x2="' + (ox + boxW / 2 + 14) + '" y2="' + (dy + 2 + ph - 5) + '" stroke="#4C2D17" stroke-width="2.2" stroke-linecap="round"/>';
        }
      } else {
        const dw = boxW / doors;
        const doorTop = doorStart + 2 + doorShortPx;
        const doorH = Math.max(10, doorAreaH - 4 - doorShortPx);
        const hMid = doorTop + doorH / 2;
        const hHalf = Math.max(4, doorH * 0.08);
        for (let i = 0; i < doors; i++) {
          const dx = ox + i * dw;
          svg += '<rect x="' + (dx + 2) + '" y="' + doorTop + '" width="' + Math.max(8, dw - 4) + '" height="' + doorH + '" rx="2" fill="rgba(235,215,184,0.72)" stroke="#6E4323" stroke-width="1.2"/>';
          const hx = i % 2 === 0 ? dx + dw - 7 : dx + 7;
          svg += '<line x1="' + hx + '" y1="' + (hMid - hHalf) + '" x2="' + hx + '" y2="' + (hMid + hHalf) + '" stroke="#4C2D17" stroke-width="2.2" stroke-linecap="round"/>';
        }
      }
    }

    // سُدّة الزاوية العمياء
    if (unit.type === "corner_blind") {
      const bw = Math.min(boxW * 0.7, unit.blindW * scaleX);
      svg += '<rect x="' + (ox + 2) + '" y="' + (oy + 2) + '" width="' + bw + '" height="' + (cabH - 4) + '" fill="url(#u-hatch)" stroke="#8A5527" stroke-width="1"/>';
      svg += '<text x="' + (ox + bw / 2) + '" y="' + (oy + cabH / 2 + 3) + '" text-anchor="middle" font-size="9.5" font-weight="700" fill="#4C2D17">سُدّة</text>';
    }

    // أبعاد خارجية
    const dimY = oy + boxH + 16;
    svg += '<line x1="' + ox + '" y1="' + dimY + '" x2="' + (ox + boxW) + '" y2="' + dimY + '" stroke="#8B7965" stroke-width="1"/>';
    svg += '<text x="' + (ox + boxW / 2) + '" y="' + (dimY + 11) + '" text-anchor="middle" font-size="10.5" font-weight="700" fill="#4C2D17">' + fmt1(unit.w) + ' سم (عمق ' + fmt1(dim.netD) + ')</text>';

    const dimX = ox - 8;
    svg += '<line x1="' + dimX + '" y1="' + oy + '" x2="' + dimX + '" y2="' + (oy + cabH) + '" stroke="#8B7965" stroke-width="1"/>';
    svg += '<text x="' + (dimX - 4) + '" y="' + (oy + cabH / 2 + 3) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#4C2D17" transform="rotate(-90 ' + (dimX - 4) + ' ' + (oy + cabH / 2) + ')">' + fmt1(dim.netH) + ' سم</text>';

    svg += "</svg>";
    return svg;
  }

  return {
    DEFAULT_WORKSHOP,
    UNIT_CATALOG,
    BACK_THICK_PRESETS,
    RUNNER_PRESETS,
    normalizeWorkshop,
    normalizeUnit,
    resolveDimensions,
    validateUnit,
    generateUnitPieces,
    generateAllUnits,
    mergeAccessories,
    buildUnitSvg
  };
});
