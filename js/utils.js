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

  function fmt(n) { return Math.round(n * 10) / 10; }

  // أبعاد الفضلات بتنزل لأسفل عشان الرقم المعروض ما يزيدش عن المساحة الحقيقية.
  function fmtDown(n) { return Math.floor(n * 10 + 1e-9) / 10; }

  function m2(cm2) { return (cm2 / 10000).toFixed(2); }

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
    return Number(value).toLocaleString("ar-EG", { maximumFractionDigits: 2 });
  }

  // أرشفة قيم الحفظ القديمة (long/short/all/yes) لجهات الحواف.
  return {
    EPS, num, isPosInt, esc, isSides, normSides, parseSides,
    orderedSides, sideNames, rotateSides, fmt, fmtDown, m2, clamp,
    edgeMeters, edgeMetersByType, formatEGP
  };
});
