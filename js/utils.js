/* حاسبة تقطيع الألواح — حرفة
 * utils.js: دوال مساعدة خالصة (أرقام، نصوص، جهات الحواف، تنسيق).
 * بتشتغل في المتصفح من غير سيرفر، وفي Node للاختبارات.
 */
(function (root, factory) {
  const api = factory();
  root.Herfa = root.Herfa || {};
  root.Herfa.utils = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const EPS = 1e-6;

  // قراءة رقم بدقة: أرقام عربية/فارسية/لاتينية، الفاصلة أو النقطة العشرية.
  // بترفض أي نص زايد بدل ما تقرأ جزء من الرقم وتتجاهل الباقي.
  function num(v) {
    if (v === undefined || v === null) return NaN;
    const t = String(v)
      .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
      .replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
      .replace(/[٫,]/g, ".")
      .replace(/[\u200e\u200f\u202a-\u202e]/g, "")
      .trim();
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t)) return NaN;
    return parseFloat(t);
  }

  function isPosInt(n) { return Number.isInteger(n) && n > 0; }

  function esc(s) {
    return String(s === undefined || s === null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function isSides(v) { return typeof v === "string" && /^[tbrl]*$/.test(v); }

  // توحيد قيم قديمة (long/short/all/yes) أو نص عربي لجهات الحواف.
  function normSides(v) {
    if (!v) return "";
    if (/^[tbrl]+$/.test(v)) return v;
    if (v === "long") return "tb";
    if (v === "short") return "rl";
    if (v === "all") return "tbrl";
    if (v === "yes") return "t";
    return "";
  }

  function parseSides(v) {
    if (!v) return "";
    const t = String(v).trim();
    if (/^[tbrl]+$/.test(t)) return t;
    let out = "";
    if (t.includes("فوق")) out += "t";
    if (t.includes("تحت")) out += "b";
    if (t.includes("يمين")) out += "r";
    if (t.includes("شمال")) out += "l";
    return out || normSides(t);
  }

  // ترتيب ثابت للعرض: فوق، تحت، يمين، شمال.
  function orderedSides(sides) {
    const s = sides || "";
    return ["t", "b", "r", "l"].filter(c => s.includes(c)).join("");
  }

  function sideNames(sides) {
    const names = { t: "فوق", b: "تحت", r: "يمين", l: "شمال" };
    const s = orderedSides(sides);
    return s.split("").map(c => names[c]).join(" + ");
  }

  // الجهات الفيزيائية للقطعة بعد لفّها 90° على اللوح (t→r→b→l).
  function rotateSides(sides, rot) {
    if (!rot) return sides || "";
    const m = { t: "r", b: "l", r: "b", l: "t" };
    return (sides || "").split("").map(c => m[c]).join("");
  }

  // ---------------------------------------------------------------------------
  // أسماء الخامات: تطبيع للمقارنة وكشف التشابه (بدون أي دمج تلقائي)
  // ---------------------------------------------------------------------------
  // أرقام عربية/فارسية ← لاتينية، مسافات موحدة، بدون تشكيل/تطويل،
  // توحيد فروق الحروف الشائعة (أ/إ/آ ← ا، ة ← ه، ى ← ي)،
  // وإلغاء المسافة بين الرقم ووحدة القياس (18 مم = 18مم).
  function normalizeMaterialName(name) {
    return String(name == null ? "" : name)
      .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
      .replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
      .replace(/[\u0640]/g, "")
      .replace(/[\u064B-\u065F\u0670]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .replace(/(\d)\s+(ملم|مم|سم|مل|cm|mm|m)/g, "$1$2");
  }

  function materialNumbers(name) {
    const text = normalizeMaterialName(name);
    const out = [];
    const re = /\d+(?:[.,٫]\d+)?/g;
    let m;
    while ((m = re.exec(text))) out.push(m[0].replace(/[٫,]/, ".").replace(/^0+(?=\d)/, ""));
    return out;
  }

  // الاسم بعد شيل الأرقام (التخانات) والوحدات
  function materialBaseName(name) {
    return normalizeMaterialName(name)
      .replace(/\d+(?:[.,٫]\d+)?\s*(?:ملم|مم|سم|مل|cm|mm|m|م)?/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function editDistance(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  // متشابهين؟ بس في المسافات/شكل الأرقام/فروق الحروف الطفيفة.
  // قاعدة حاسمة: أي اختلاف في رقم (التخانة) = مش متشابهين أبدًا.
  function materialsSimilar(a, b) {
    const na = normalizeMaterialName(a), nb = normalizeMaterialName(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    const ta = materialNumbers(a), tb = materialNumbers(b);
    if (ta.length !== tb.length) return false;
    for (let i = 0; i < ta.length; i++) if (ta[i] !== tb[i]) return false;
    const ba = materialBaseName(a), bb = materialBaseName(b);
    if (!ba || !bb) return false;
    if (ba === bb) return true;
    const d = editDistance(ba, bb);
    return d <= 1 || (d <= 2 && Math.min(ba.length, bb.length) >= 8);
  }

  // مفتاح ثابت للزوج (الترتيب ما يفرقش) عشان نعرف إن المستخدم قرر
  // «خامتين مختلفتين» ونمنع تكرار السؤال عن نفس الزوج في نفس الشغلانة.
  function materialPairKey(a, b) {
    const na = normalizeMaterialName(a), nb = normalizeMaterialName(b);
    return [na, nb].sort().join("\u0001");
  }

  // كل أزواج الأسماء المتشابهة من قائمة أسماء مستخدمة (بدون تكرار، وبترتيب الظهور).
  function findSimilarMaterialPairs(names) {
    const unique = [];
    (names || []).forEach(raw => {
      const name = String(raw == null ? "" : raw).trim();
      if (!name || unique.includes(name)) return;
      unique.push(name);
    });
    const pairs = [];
    for (let i = 0; i < unique.length; i++) {
      for (let j = i + 1; j < unique.length; j++) {
        if (!materialsSimilar(unique[i], unique[j])) continue;
        pairs.push({ a: unique[i], b: unique[j], key: materialPairKey(unique[i], unique[j]) });
      }
    }
    return pairs;
  }

  function fmt(n) { return Math.round(n * 10) / 10; }

  // أبعاد الفضلات بتنزل لأسفل عشان الرقم المعروض ما يزيدش عن المساحة الحقيقية.
  function fmtDown(n) { return Math.floor(n * 10 + 1e-9) / 10; }

  // ---------------------------------------------------------------------------
  // وحدة الطول المعروضة: سم أو مم. القيم الداخلية دايمًا بالسنتيمتر،
  // والتحويل بيحصل عند الإدخال والعرض بس.
  // ---------------------------------------------------------------------------
  const LENGTH_UNIT_KEY = "herfa-length-unit";
  let lengthUnit = "cm";
  try {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(LENGTH_UNIT_KEY) : null;
    if (saved === "mm" || saved === "cm") lengthUnit = saved;
  } catch (e) { /* التخزين مش متاح — نكمل بالافتراضي */ }

  function getLengthUnit() { return lengthUnit; }

  function setLengthUnit(unit, opts) {
    lengthUnit = unit === "mm" ? "mm" : "cm";
    if (!opts || opts.persist !== false) {
      try { localStorage.setItem(LENGTH_UNIT_KEY, lengthUnit); } catch (e) { /* تجاهل */ }
    }
    return lengthUnit;
  }

  function lengthUnitLabel() { return lengthUnit === "mm" ? "مم" : "سم"; }

  // سم (داخلي) → القيمة المعروضة بالوحدة المختارة
  function toDisplayLength(cm) {
    const n = num(cm);
    if (!isFinite(n)) return cm;
    return lengthUnit === "mm" ? Math.round(n * 100) / 10 : Math.round(n * 10) / 10;
  }

  // القيمة المكتوبة في الواجهة → سم (داخلي)
  function fromDisplayLength(v) {
    const n = num(v);
    if (!isFinite(n)) return NaN;
    return lengthUnit === "mm" ? n / 10 : n;
  }

  // تنسيق طول للعرض بالوحدة المختارة (بدون وحدة القياس نفسها)
  function fmtLength(cm) {
    const n = num(cm);
    if (!isFinite(n)) return String(cm === undefined || cm === null ? "" : cm);
    const v = lengthUnit === "mm" ? n * 10 : n;
    return String(Math.round(v * 10) / 10);
  }

  // نفس فكرة fmtDown لكن بالوحدة المعروضة
  function fmtDownLength(cm) {
    const n = num(cm);
    if (!isFinite(n)) return "0";
    const v = lengthUnit === "mm" ? n * 10 : n;
    return String(Math.floor(v * 10 + 1e-9) / 10);
  }

  function m2(cm2) { return (cm2 / 10000).toFixed(2); }

  // قياسات الباقي/الهالك: الاستغلال = مساحة القطع ÷ مساحة الألواح الكلية،
  // والهالك الفعلي = مساحة الهالك الفعلي ÷ مساحة الألواح الكلية (مش 100 − الاستغلال،
  // لأن الأخيرة نسبة الباقي الكلي شاملة الفضلة النافعة).
  // actualWastePctDisplay = النسبة من الأرقام المعروضة بالمتر المربع (منزلتين) عشان
  // الرقم المعروض يطابق العملية الحسابية اللي قدام المستخدم (مثال: 0.54 ÷ 11.91 ≈ 4.5%).
  function wasteMetrics(totalArea, totalFullArea, usefulOffcut, actualWaste) {
    const full = Math.max(0, Number(totalFullArea) || 0);
    const area = Math.max(0, Number(totalArea) || 0);
    const useful = Math.max(0, Number(usefulOffcut) || 0);
    const actual = Math.max(0, Number(actualWaste) || 0);
    const pct = v => full > 0 ? Math.max(0, Math.min(100, v / full * 100)) : 0;
    const displayFull = Number(m2(full)) || 0;
    const displayActual = Number(m2(actual)) || 0;
    const displayUseful = Number(m2(useful)) || 0;
    return {
      utilizationPct: pct(area),
      actualWastePct: pct(actual),
      actualWastePctDisplay: displayFull > 0 ? Math.max(0, Math.min(100, displayActual / displayFull * 100)) : 0,
      usefulPct: pct(useful),
      remainingPct: pct(Math.max(0, full - area)),
      remainingArea: Math.max(0, full - area),
      displayFullM2: displayFull,
      displayActualM2: displayActual,
      displayUsefulM2: displayUseful,
      displayRemainingM2: Math.round((displayUseful + displayActual) * 100) / 100
    };
  }

  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

  function pieceEdgeCm(r) {
    const sd = r.edge || "";
    return (((sd.includes("t") ? 1 : 0) + (sd.includes("b") ? 1 : 0)) * r.l
      + ((sd.includes("r") ? 1 : 0) + (sd.includes("l") ? 1 : 0)) * r.w) * r.n;
  }

  function edgeMeters(rows) {
    let cm = 0;
    rows.forEach(r => { cm += pieceEdgeCm(r); });
    return cm / 100;
  }

  function edgeMetersByType(rows) {
    let body = 0, door = 0, other = 0;
    rows.forEach(r => {
      const cm = pieceEdgeCm(r);
      if (r.edgeType === "body") body += cm;
      else if (r.edgeType === "door") door += cm;
      else other += cm;
    });
    return {
      body: body / 100,
      door: door / 100,
      other: other / 100,
      total: (body + door + other) / 100
    };
  }

  function formatEGP(value) {
    return Number(value).toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 });
  }

  // أرشفة قيم الحفظ القديمة (long/short/all/yes) لجهات الحواف.
  return {
    EPS, num, isPosInt, esc, isSides, normSides, parseSides,
    orderedSides, sideNames, rotateSides, fmt, fmtDown, m2, clamp, wasteMetrics,
    getLengthUnit, setLengthUnit, lengthUnitLabel, toDisplayLength, fromDisplayLength, fmtLength, fmtDownLength,
    LENGTH_UNIT_KEY,
    edgeMeters, edgeMetersByType, formatEGP,
    normalizeMaterialName, materialNumbers, materialBaseName, editDistance, materialsSimilar,
    materialPairKey, findSimilarMaterialPairs
  };
});
