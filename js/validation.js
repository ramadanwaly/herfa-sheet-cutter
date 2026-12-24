/* حاسبة تقطيع الألواح — حرفة
 * validation.js: قراءة الإعدادات والتحقق من الملفات والترتيب اليدوي.
 * دوال خالصة (بدون DOM) عشان الاختبارات تستخدم نفس منطق التطبيق.
 */
(function (root, factory) {
  const U = (root.Herfa && root.Herfa.utils) || (typeof require === "function" ? require("./utils.js") : null);
  const P = (root.Herfa && root.Herfa.packing) || (typeof require === "function" ? require("./packing.js") : null);
  const UE = (root.Herfa && root.Herfa.unitsEngine) || (typeof require === "function" ? require("./units-engine.js") : null);
  const api = factory(U, P, UE);
  root.Herfa = root.Herfa || {};
  root.Herfa.validation = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (U, P, UE) {
  "use strict";
  const { num, isPosInt, fmt, isSides, normSides, parseSides } = U;

  const GRAINS = ["auto", "length", "width"];
  const CUT_OBJECTIVES = ["sheets", "bestWaste"];
  const EDGE_TYPES = ["", "body", "door"];
  const PROJECT_VERSION = 4;
  const DEFAULT_PIECES = [
    ["جنب", 80, 55, 2, "", "auto", "", "t"],
    ["قاعدة", 76, 55, 1, "", "auto", "", "t"],
    ["رف", 76, 52, 2, "", "auto", "", ""],
    ["ضلفة", 78, 38, 2, "", "auto", "tbrl", ""],
    ["ضهر", 80, 80, 1, "", "auto", "", ""]
  ];
  const SETTING_IDS = ["sheetL", "sheetW", "kerf", "trim", "price", "grooveDist", "grooveThick", "direction", "cutObjective"];

  // ---------------------------------------------------------------------------
  // الإعدادات
  // ---------------------------------------------------------------------------
  function parseSettings(raw) {
    raw = raw || {};
    const errors = [];
    const parse = (key, label, opt) => {
      opt = opt || {};
      const t = raw[key] === undefined || raw[key] === null ? "" : String(raw[key]).trim();
      if (!t) {
        if (opt.optional) return null;
        errors.push(label + ": مطلوب.");
        return NaN;
      }
      const n = num(t);
      const min = opt.min === undefined ? 0 : opt.min;
      if (!isFinite(n) || (opt.strict ? n <= min : n < min)) {
        errors.push(label + ": قيمة غير صالحة (لازم " + (opt.strict ? "أكبر من " : "") + min + (opt.strict ? "" : " أو أكثر") + ").");
        return NaN;
      }
      return n;
    };
    const s = {
      sheetL: parse("sheetL", "طول اللوح", { strict: true }),
      sheetW: parse("sheetW", "عرض اللوح", { strict: true }),
      kerfMm: parse("kerf", "سمك الشفرة (مم)"),
      trim: parse("trim", "تنظيف/قص حروف اللوح"),
      price: parse("price", "سعر اللوح", { optional: true }),
      grooveDist: parse("grooveDist", "بعد مفحار الظهر عن الحرف"),
      grooveThickMm: parse("grooveThick", "تخانة المفحار (مم)"),
      direction: raw.direction === undefined || raw.direction === null ? "auto" : String(raw.direction),
      cutObjective: raw.cutObjective === undefined || raw.cutObjective === null ? "sheets" : String(raw.cutObjective)
    };
    if (!GRAINS.includes(s.direction))
      errors.push("اتجاه التقطيع: قيمة غير معروفة.");
    if (!CUT_OBJECTIVES.includes(s.cutObjective))
      errors.push("طريقة التوزيع: قيمة غير معروفة.");
    s.kerf = s.kerfMm / 10;           // mm -> cm
    s.grooveThick = s.grooveThickMm / 10;
    s.usableL = s.sheetL - 2 * s.trim;
    s.usableW = s.sheetW - 2 * s.trim;
    if (!errors.length && (!(s.usableL > 0) || !(s.usableW > 0)))
      errors.push("تنظيف الحروف أكبر من نصف طول أو عرض اللوح، قلله.");
    return { s, errors };
  }

  function materialSettingText(value) {
    return value === undefined || value === null ? "" : String(value);
  }

  function parseMaterialProfile(name, raw, s) {
    raw = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const errors = [];
    const parse = (key, label, fallback, strict) => {
      const text = raw[key] === undefined || raw[key] === null ? "" : String(raw[key]).trim();
      if (!text) return fallback;
      const value = num(text);
      if (!isFinite(value) || (strict ? value <= 0 : value < 0)) {
        errors.push("خامة «" + name + "» — " + label + ": قيمة غير صالحة.");
        return NaN;
      }
      return value;
    };
    const sheetL = parse("sheetL", "طول اللوح", s.sheetL, true);
    const sheetW = parse("sheetW", "عرض اللوح", s.sheetW, true);
    const price = parse("price", "سعر اللوح", s.price, false);
    const usableL = sheetL - 2 * s.trim, usableW = sheetW - 2 * s.trim;
    if (!errors.length && (!(usableL > 0) || !(usableW > 0)))
      errors.push("خامة «" + name + "»: تنظيف الحروف أكبر من نصف طول أو عرض اللوح.");
    return { profile: { sheetL, sheetW, price, trim: s.trim, kerf: s.kerf, usableL, usableW }, errors };
  }

  function validateMaterialSettings(raw, s) {
    if (raw === undefined || raw === null) return { settings: Object.create(null), errors: [] };
    if (typeof raw !== "object" || Array.isArray(raw))
      return { settings: null, errors: ["إعدادات الخامات في الملف تالفة."] };
    const settings = Object.create(null), errors = [];
    Object.keys(raw).forEach(name => {
      const profile = raw[name];
      if (!name.trim() || !profile || typeof profile !== "object" || Array.isArray(profile)) {
        errors.push("إعدادات الخامات في الملف تالفة.");
        return;
      }
      if (Object.keys(profile).some(key => !["sheetL", "sheetW", "price"].includes(key))) {
        errors.push("إعدادات الخامة «" + name + "» تحتوي حقولًا غير معروفة.");
        return;
      }
      const clean = {};
      ["sheetL", "sheetW", "price"].forEach(key => {
        const value = profile[key] === undefined || profile[key] === null ? "" : String(profile[key]).trim();
        clean[key] = value;
      });
      const parsed = parseMaterialProfile(name, clean, s);
      errors.push(...parsed.errors);
      settings[name.trim()] = clean;
    });
    return { settings, errors };
  }

  // ---------------------------------------------------------------------------
  // القطع والملفات
  // ---------------------------------------------------------------------------
  // صف فاضي تمامًا (بدون اسم/مقاس/خامة/حواف، والعدد 1 الافتراضي) بيتجاهل.
  function rowIsEmpty(r) {
    const name = String(r[0] == null ? "" : r[0]).trim();
    const l = String(r[1] == null ? "" : r[1]).trim();
    const w = String(r[2] == null ? "" : r[2]).trim();
    const q = String(r[3] == null ? "" : r[3]).trim();
    const mat = String(r[4] == null ? "" : r[4]).trim();
    const grain = r[5], edge = String(r[6] == null ? "" : r[6]).trim(), groove = String(r[7] == null ? "" : r[7]).trim();
    const edgeType = String(r[8] == null ? "" : r[8]).trim();
    const unitId = String(r[9] == null ? "" : r[9]).trim();
    const note = String(r[10] == null ? "" : r[10]).trim();
    return !name && !l && !w && !mat && !edge && !groove && !edgeType && !unitId && !note && (!q || num(q) === 1)
      && (grain === undefined || grain === null || grain === "" || grain === "auto");
  }

  // بيفرد الصفوف لنسخ كل قطعة بمعرّف ثابت p{row}-{copy}.
  function expandRows(rows) {
    const map = new Map();
    rows.forEach((r, ri) => {
      const [name, l, w, n, mat, grain, edge, groove, edgeType, unitId, note] = r;
      const key = mat || "بدون خامة";
      if (!map.has(key)) map.set(key, []);
      for (let k = 0; k < n; k++) {
        map.get(key).push({
          id: "p" + (ri + 1) + "-" + (k + 1),
          name, l, w, grain, edge, groove,
          edgeType: edgeType || "", unitId: unitId || "", note: note || ""
        });
      }
    });
    return [...map.entries()].map(([name, pieces]) => ({ name, pieces }));
  }

  // تنظيف/فحص ترتيب يدوي محفوظ (يتوافق مع ملفات الإصدار 3 القديمة).
  function sanitizeManualGroups(groups) {
    if (!Array.isArray(groups)) return null;
    const out = [];
    for (const g of groups) {
      if (!g || typeof g !== "object" || !Array.isArray(g.sheets)) return null;
      const sheets = [];
      for (const sh of g.sheets) {
        if (!sh || !Array.isArray(sh.items)) return null;
        const items = [];
        for (const it of sh.items) {
          if (!it || typeof it !== "object") return null;
          const x = num(it.x), y = num(it.y), l = num(it.l), w = num(it.w);
          if (!isFinite(x) || !isFinite(y) || !isFinite(l) || !isFinite(w) || x < 0 || y < 0 || !(l > 0) || !(w > 0)) return null;
          if (it.grain !== undefined && it.grain !== null && it.grain !== "" && !GRAINS.includes(it.grain)) return null;
          if (it.edge !== undefined && it.edge !== null && it.edge !== "" && !isSides(it.edge)) return null;
          if (it.groove !== undefined && it.groove !== null && it.groove !== "" && !isSides(it.groove)) return null;
          const item = {
            name: String(it.name == null ? "قطعة" : it.name), x, y, l, w, rot: !!it.rot,
            edge: isSides(it.edge) ? it.edge : "", groove: isSides(it.groove) ? it.groove : "",
            grain: GRAINS.includes(it.grain) ? it.grain : "auto"
          };
          if (typeof it.id === "string" && it.id) item.id = it.id;
          items.push(item);
        }
        sheets.push({ items });
      }
      const tooBig = Array.isArray(g.tooBig) ? g.tooBig
        .filter(p => p && typeof p === "object" && num(p.l) > 0 && num(p.w) > 0)
        .map(p => ({ name: String(p.name == null ? "قطعة" : p.name), l: num(p.l), w: num(p.w), reason: String(p.reason || "") })) : [];
      out.push({ name: String(g.name == null ? "بدون خامة" : g.name), sheets, tooBig });
    }
    return out;
  }

  // مقارنة ترتيب يدوي محفوظ بقائمة القطع المطلوبة: العدد والهوية والمقاس
  // والاتجاه والحدود والتداخل وسمك الشفرة. أي اختلاف يرفض الترتيب كله.
  function validateManualGroups(groups, expected, s, profiles) {
    const eps = 0.001, k = s.kerf || 0, errs = [];
    const expectedNames = expected.map(g => g.name);
    const expById = new Map(), expByGroup = new Map();
    expected.forEach(g => {
      expByGroup.set(g.name, g.pieces);
      g.pieces.forEach(p => expById.set(p.id, p));
    });
    const used = new Set(), seenGroup = new Set();
    const hasIds = groups.some(g => g.sheets.some(sh => sh.items.some(it => it.id !== undefined)));
    groups.forEach(g => {
      if (!expectedNames.includes(g.name)) { errs.push("خامة غير معروفة «" + g.name + "»"); return; }
      if (seenGroup.has(g.name)) { errs.push("خامة مكررة «" + g.name + "»"); return; }
      seenGroup.add(g.name);
      const gs = (profiles && profiles[g.name]) || s;
      g.sheets.forEach((sh, si) => {
        const items = sh.items;
        items.forEach((it, ii) => {
          const where = "لوح " + (si + 1) + " («" + (it.name || "قطعة") + "»)";
          if (!isFinite(it.x) || !isFinite(it.y) || !(it.l > 0) || !(it.w > 0)) { errs.push(where + ": أبعاد غير صالحة"); return; }
          if (it.x < 0 || it.y < 0 || it.x + it.l > gs.usableL + eps || it.y + it.w > gs.usableW + eps) {
            errs.push(where + ": بره حدود اللوح"); return;
          }
          for (let j = 0; j < ii; j++) {
            const q = items[j];
            if (!(it.x >= q.x + q.l + k - eps || it.x + it.l + k <= q.x + eps || it.y >= q.y + q.w + k - eps || it.y + it.w + k <= q.y + eps)) {
              errs.push(where + ": متداخلة مع «" + (q.name || "قطعة") + "» أو مسافة الشفرة بينهم ناقصة"); break;
            }
          }
          let exp = null;
          if (hasIds) {
            if (typeof it.id !== "string" || !it.id) { errs.push(where + ": معرّف القطعة ناقص"); return; }
            if (used.has(it.id)) { errs.push(where + ": قطعة مكررة (نفس المعرّف)"); return; }
            exp = expById.get(it.id) || null;
            if (!exp) { errs.push(where + ": قطعة غير مطلوبة (معرّف غير معروف)"); return; }
            if (!expByGroup.get(g.name) || !expByGroup.get(g.name).includes(exp)) {
              errs.push(where + ": قطعة في خامة غلط"); return;
            }
            used.add(it.id);
          } else {
            exp = expByGroup.get(g.name).find(c => !used.has(c.id) && c.name === it.name
              && c.edge === it.edge && c.groove === it.groove && c.grain === it.grain
              && ((c.l === it.l && c.w === it.w) || (c.l === it.w && c.w === it.l))) || null;
            if (!exp) { errs.push(where + ": قطعة غير مطلوبة أو مكررة أو بياناتها غلط"); return; }
            used.add(exp.id);
          }
          if (exp.name !== it.name || exp.edge !== it.edge || exp.groove !== it.groove || exp.grain !== it.grain) {
            errs.push(where + ": بيانات القطعة لا تطابق المطلوب"); return;
          }
          const orients = P.pieceOrientations(exp, s.direction);
          const match = orients.find(o => Math.abs(o[0] - it.l) <= 1e-6 && Math.abs(o[1] - it.w) <= 1e-6);
          if (!match) {
            errs.push(where + ": المقاس " + fmt(it.l) + "×" + fmt(it.w) + " مش مطابق للمطلوب "
              + fmt(exp.l) + "×" + fmt(exp.w) + (orients.length === 1 ? " (اتجاه العرق محدد)" : "")); return;
          }
          if (exp.l !== exp.w && !!it.rot !== match[2]) {
            errs.push(where + ": علامة التدوير مش متوافقة مع المقاس المحفوظ"); return;
          }
        });
      });
      (g.tooBig || []).forEach(tb => {
        const where = "قائمة «مش هتتوزع» («" + (tb.name || "قطعة") + "»)";
        const all = expected.flatMap(eg => eg.pieces.map(p => ({ p, group: eg.name })));
        const match = o => !used.has(o.p.id) && o.p.name === tb.name
          && ((o.p.l === tb.l && o.p.w === tb.w) || (o.p.l === tb.w && o.p.w === tb.l));
        const cand = all.find(o => o.group === g.name && match(o));
        if (!cand) { errs.push(where + (all.some(match) ? ": مسجلة في خامة غلط" : ": قطعة غير مطلوبة أو مكررة")); return; }
        const fits = P.pieceOrientations(cand.p, s.direction)
          .some(o => o[0] <= gs.usableL + eps && o[1] <= gs.usableW + eps);
        if (fits) { errs.push(where + ": القطعة ممكن تتوزع على اللوح فمش منطقي تتسجل كغير موزعة"); return; }
        used.add(cand.p.id);
      });
    });
    expected.forEach(g => {
      if (!seenGroup.has(g.name)) { errs.push("الخطة اليدوية ناقصة خامة «" + g.name + "»"); return; }
      const missing = g.pieces.filter(p => !used.has(p.id));
      if (missing.length) errs.push("ناقص " + missing.length + " قطعة من «" + g.name + "» مثل "
        + missing[0].name + " " + fmt(missing[0].l) + "×" + fmt(missing[0].w));
    });
    if (errs.length) return { ok: false, error: errs.slice(0, 3).join("؛ ") };
    return { ok: true };
  }

  // التحقق من ملف شغلانة (JSON أو localStorage) قبل لمس الصفحة.
  function validateProject(p) {
    if (!p || typeof p !== "object" || Array.isArray(p))
      return { error: "الملف ده مش ملف شغلانة من الحاسبة." };
    if (p.app !== undefined && p.app !== "herfa-sheet-cutter")
      return { error: "الملف ده مش ملف شغلانة من الحاسبة." };
    if (p.v !== undefined && p.v !== null && p.v !== "") {
      const v = num(p.v);
      if (!isPosInt(v) || v > PROJECT_VERSION)
        return { error: "الملف محفوظ من إصدار أحدث (" + String(p.v) + ") مش هيتفتح هنا صح." };
    }
    if (!Array.isArray(p.rows)) return { error: "الملف مافيهوش جدول قطع." };
    const rows = [];
    for (let i = 0; i < p.rows.length; i++) {
      const r = p.rows[i];
      if (!Array.isArray(r) || r.length < 4) return { error: "الصف " + (i + 1) + " في الملف تالف." };
      if (rowIsEmpty(r)) continue;
      const name = String(r[0] == null ? "" : r[0]).trim() || "قطعة";
      const l = num(r[1]), w = num(r[2]), n = num(r[3]);
      if (!(l > 0) || !(w > 0) || !isPosInt(n))
        return { error: "الصف " + (i + 1) + " («" + name + "») فيه مقاس أو عدد غير صالح." };
      let grain = "auto";
      if (r[5] !== undefined && r[5] !== null && r[5] !== "") {
        if (!GRAINS.includes(r[5])) return { error: "الصف " + (i + 1) + " («" + name + "»): اتجاه العرق غير معروف." };
        grain = r[5];
      }
      let edge = "", groove = "";
      if (r[6] !== undefined && r[6] !== null && r[6] !== "") {
        if (!isSides(r[6])) return { error: "الصف " + (i + 1) + " («" + name + "»): شريط الحرف غير صالح." };
        edge = r[6];
      }
      if (r[7] !== undefined && r[7] !== null && r[7] !== "") {
        if (!isSides(r[7])) return { error: "الصف " + (i + 1) + " («" + name + "»): مفحار الظهر غير صالح." };
        groove = r[7];
      }
      let edgeType = "", unitId = "", note = "";
      if (r[8] !== undefined && r[8] !== null && r[8] !== "") {
        if (!EDGE_TYPES.includes(r[8])) return { error: "الصف " + (i + 1) + " («" + name + "»): نوع شريط الحرف غير صالح." };
        edgeType = r[8];
      }
      if (r[9] !== undefined && r[9] !== null) unitId = String(r[9]).trim();
      if (r[10] !== undefined && r[10] !== null) note = String(r[10]).trim();
      const row = [name, l, w, n, String(r[4] == null ? "" : r[4]).trim(), grain, edge, groove];
      if (edgeType || unitId || note) row.push(edgeType, unitId, note);
      rows.push(row);
    }
    const raw = {
      sheetL: p.sheetL, sheetW: p.sheetW,
      kerf: p.kerf === undefined || p.kerf === null ? "3" : p.kerf,
      trim: p.trim === undefined || p.trim === null ? "1" : p.trim,
      price: p.price === undefined || p.price === null ? "" : p.price,
      direction: p.direction === undefined || p.direction === null ? "auto" : p.direction,
      cutObjective: p.cutObjective === undefined || p.cutObjective === null ? "sheets" : p.cutObjective,
      grooveDist: p.grooveDist === undefined || p.grooveDist === null ? "1" : p.grooveDist,
      grooveThick: p.grooveThick === undefined || p.grooveThick === null ? "6" : p.grooveThick
    };
    const { s, errors } = parseSettings(raw);
    if (errors.length) return { error: errors.join(" ") };
    const { settings: materialSettings, errors: materialErrors } = validateMaterialSettings(p.materialSettings, s);
    if (materialErrors.length) return { error: materialErrors.join(" ") };
    const expected = expandRows(rows);
    const profiles = Object.create(null);
    expected.forEach(g => { profiles[g.name] = parseMaterialProfile(g.name, materialSettings[g.name], s).profile; });
    const rawWorkshop = p.workshop;
    if (rawWorkshop !== undefined && rawWorkshop !== null && (typeof rawWorkshop !== "object" || Array.isArray(rawWorkshop))) {
      return { error: "إعدادات الورشة في الملف تالفة." };
    }
    const workshop = UE ? UE.normalizeWorkshop(rawWorkshop) : (rawWorkshop || {});
    if (p.units !== undefined && p.units !== null && !Array.isArray(p.units)) {
      return { error: "قائمة الوحدات في الملف تالفة." };
    }
    const units = [];
    if (Array.isArray(p.units)) {
      for (let ui = 0; ui < p.units.length; ui++) {
        const u = p.units[ui];
        if (!u || typeof u !== "object" || Array.isArray(u)) {
          return { error: "الوحدة رقم " + (ui + 1) + " في الملف تالفة." };
        }
        units.push(UE ? UE.normalizeUnit(u, workshop) : u);
      }
    }

    const materialDecisions = Array.isArray(p.materialDecisions)
      ? p.materialDecisions.filter(x => typeof x === "string" && x.length > 0 && x.length <= 500).slice(0, 200)
      : [];
    const project = {
      name: (typeof p.name === "string" && p.name.trim()) ? p.name : "شغلانة",
      sheetL: String(raw.sheetL), sheetW: String(raw.sheetW),
      kerf: String(raw.kerf), trim: String(raw.trim),
      price: String(raw.price), direction: String(raw.direction),
      cutObjective: String(raw.cutObjective),
      grooveDist: String(raw.grooveDist), grooveThick: String(raw.grooveThick),
      materialSettings, rows, manual: !!p.manual,
      materialDecisions,
      workshop, units, showAccessories: !!p.showAccessories
    };
    if (p.manualPlan !== undefined && p.manualPlan !== null) {
      const groups = sanitizeManualGroups(p.manualPlan);
      if (!groups) return { error: "الترتيب اليدوي المحفوظ في الملف تالف." };
      const mv = validateManualGroups(groups, expected, s, profiles);
      if (!mv.ok) return { error: "الترتيب اليدوي المحفوظ غير مطابق لقائمة القطع: " + mv.error };
      project.manualPlan = groups;
    }
    return { project };
  }

  return {
    GRAINS, CUT_OBJECTIVES, EDGE_TYPES, PROJECT_VERSION, DEFAULT_PIECES, SETTING_IDS,
    parseSettings, parseMaterialProfile, validateMaterialSettings, materialSettingText,
    rowIsEmpty, expandRows, sanitizeManualGroups, validateManualGroups, validateProject
  };
});
