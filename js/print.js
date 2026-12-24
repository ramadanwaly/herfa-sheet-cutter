/* حاسبة تقطيع الألواح — حرفة
 * print.js: صفحات الطباعة A4 (ملخص، قطع مطلوبة، لوح في كل صفحة، تسلسل قص، ملصقات).
 * الصفحات بتتبني في DOM منفصل #printRoot بأبعاد mm صريحة ومن غير transform،
 * والقوائم بتتقسم على صفحات كاملة تلقائيًا عشان مفيش نص يتقطع أو صفحة تطلع فاضية.
 */
(function (root, factory) {
  const U = (root.Herfa && root.Herfa.utils) || (typeof require === "function" ? require("./utils.js") : null);
  const P = (root.Herfa && root.Herfa.packing) || (typeof require === "function" ? require("./packing.js") : null);
  const UE = (root.Herfa && root.Herfa.unitsEngine) || (typeof require === "function" ? require("./units-engine.js") : null);
  const U3 = (root.Herfa && root.Herfa.units3d) || (typeof require === "function" ? require("./units-3d.js") : null);
  const api = factory(root, U, P, UE, U3);
  root.Herfa = root.Herfa || {};
  root.Herfa.print = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root, U, P, UE, U3) {
  "use strict";
  const TONES = ["#E7D3B0", "#D8C5DE", "#C9DBC9", "#E3C2B4", "#C9D6E4", "#E6DDA8"];
  const SIDE_NAMES = { t: "فوق", b: "تحت", r: "يمين", l: "شمال" };
  const GRAIN_NAMES = { auto: "تلقائي", length: "بالطول", width: "بالعرض" };
  const PAGE_H = 275; // mm المتاح داخل صفحة A4 بعد الهوامش
  const IND = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
  let ctx = {};

  const esc = s => U.esc(s);
  const fmt = n => U.fmt(n);
  const m2 = n => U.m2(n);
  // عزل اتجاهي عشان «242×120» ما تنقلبش جوه الجمل العربية
  const iso = s => "\u2066" + s + "\u2069";
  const dims = (a, b) => iso(fmt(a) + "×" + fmt(b));
  // صيغة الجمع العربية: 1 قطعة، 2 قطعتان، 3–10 قطع، 11+ قطعة
  function piecesWord(n) { return n === 1 ? "قطعة" : n === 2 ? "قطعتان" : (n >= 3 && n <= 10) ? "قطع" : "قطعة"; }

  function sideNames(sides) {
    return (sides || "").split("").map(c => SIDE_NAMES[c]).filter(Boolean).join(" + ");
  }
  function rotateSides(sides, rot) {
    if (!rot) return sides || "";
    const m = { t: "r", b: "l", r: "b", l: "t" };
    return (sides || "").split("").map(c => m[c]).join("");
  }
  function arNum(n) {
    return String(n).replace(/\d/g, d => IND[+d]);
  }
  function makeTone() {
    const map = new Map();
    return name => {
      if (!map.has(name)) map.set(name, TONES[map.size % TONES.length]);
      return map.get(name);
    };
  }
  // تقدير عرض النص بوحدات SVG (تقريبي وآمن للعربي والأرقام)
  function estW(text, fs) { return String(text).length * 0.6 * fs; }
  function linesOf(text, cap) { return Math.max(1, Math.ceil(String(text == null ? "" : text).length / cap)); }

  // ---------------------------------------------------------------------------
  // حسابات الملخص
  // ---------------------------------------------------------------------------
  function planTotals(plan) {
    let totalSheets = 0, placed = 0, totalArea = 0, totalFullArea = 0;
    let usefulOffcut = 0, actualWaste = 0;
    const minOffcutCm = plan.workshop && plan.workshop.minOffcutCm ? plan.workshop.minOffcutCm : 15;
    const groupStats = plan.groups.map(g => {
      const area = g.sheets.reduce((s, sh) => s + sh.items.reduce((a, p) => a + p.l * p.w, 0), 0);
      const full = g.sheets.length * g.sheetL * g.sheetW;
      const usable = g.sheets.length * g.usableL * g.usableW;
      const placedG = g.sheets.reduce((s, sh) => s + sh.items.length, 0);
      g.sheets.forEach(sh => {
        const an = P.analyzeSheet(sh, g);
        const rects = an.wasteRects || P.computeOffcuts(sh.items, g);
        const cls = P.classifyWaste(rects, minOffcutCm);
        const totalLeft = Math.max(0, g.sheetL * g.sheetW - an.pieceArea);
        const useful = Math.min(totalLeft, cls.usefulArea);
        usefulOffcut += useful;
        actualWaste += Math.max(0, totalLeft - useful);
      });
      totalSheets += g.sheets.length; placed += placedG;
      totalArea += area; totalFullArea += full;
      return {
        g, area, full, usable, placed: placedG,
        use: usable > 0 ? Math.min(100, area / usable * 100) : 0,
        cost: g.price !== null ? g.sheets.length * g.price : null
      };
    });
    const required = plan.rows.reduce((s, r) => s + r.n, 0);
    const unplaced = plan.groups.reduce((s, g) => s + ((g.tooBig || []).length), 0);
    const waste = U.wasteMetrics(totalArea, totalFullArea, usefulOffcut, actualWaste);
    const priced = groupStats.filter(x => x.cost !== null);
    const cost = priced.reduce((s, x) => s + x.cost, 0);
    const emByType = U.edgeMetersByType ? U.edgeMetersByType(plan.rows) : { total: U.edgeMeters(plan.rows), body: 0, door: 0, other: 0 };
    const em = emByType.total;
    const grooveCount = plan.rows.filter(r => r.groove).reduce((s, r) => s + r.n, 0);
    let cutCount = 0, cutLength = 0, hasAllTrees = true;
    plan.groups.forEach(g => g.sheets.forEach(sh => {
      if (sh.tree) { const st = P.treeStats(sh.tree); cutCount += st.cutCount; cutLength += st.cutLength; }
      else hasAllTrees = false;
    }));
    return {
      totalSheets, placed, required, unplaced, totalArea, totalFullArea, waste,
      priced, cost, costAll: priced.length === plan.groups.length, groupStats, em, emByType, grooveCount,
      cutCount, cutLength, hasAllTrees, usefulOffcut, actualWaste, minOffcutCm
    };
  }

  function costText(t) {
    if (!t.priced.length) return "غير محددة";
    return t.cost.toLocaleString("ar-EG-u-nu-latn") + " جنيه" + (t.costAll ? "" : " (أسعار جزئية)");
  }

  // ---------------------------------------------------------------------------
  // مخطط اللوح SVG (طباعة)
  // ---------------------------------------------------------------------------
  function buildBoardSvg(sheet, group, plan, tone) {
    const { sheetL, sheetW, trim, usableL, usableW } = group;
    // لو اللوح طويل بالعرض: حدد العرض بحيث الارتفاع ما يزيدش عن 150mm
    const widthMm = Math.min(186, 150 * sheetL / sheetW);
    const heightMm = widthMm * sheetW / sheetL;
    const upmm = sheetL / widthMm;       // وحدة SVG لكل مم مطبوع
    const u = mm => mm * upmm;
    const F = pt => pt * 0.3528 * upmm;
    const stroke = mm => Math.max(u(mm), 0.05);
    const toneOf = tone || makeTone();
    let s = '<svg class="pp-board-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + sheetL + " " + sheetW
      + '" width="' + widthMm.toFixed(2) + 'mm" height="' + heightMm.toFixed(2) + 'mm" role="img" aria-label="مخطط لوح">';
    // خلفية اللوح والمساحة الصافية
    s += '<rect x="0" y="0" width="' + sheetL + '" height="' + sheetW + '" fill="#EFE3CF" stroke="#4C2D17" stroke-width="' + stroke(0.45) + '"/>';
    if (trim > 0) {
      s += '<rect x="' + trim + '" y="' + trim + '" width="' + usableL + '" height="' + usableW
        + '" fill="#FBF5EA" stroke="#C2924B" stroke-width="' + stroke(0.28) + '" stroke-dasharray="' + u(1.6) + " " + u(1.1) + '"/>';
    }
    const X = l => trim + usableL - l; // بيانات x من اليمين → إحداثي SVG من الشمال
    // الفضلات
    const an = P.analyzeSheet(sheet, group);
    const wastes = an.wasteRects || P.computeOffcuts(sheet.items, group);
    wastes.forEach(o => {
      const rx = X(o.x + o.l), ry = trim + o.y;
      s += '<rect x="' + rx + '" y="' + ry + '" width="' + o.l + '" height="' + o.w
        + '" fill="#EFE4D1" fill-opacity="0.65" stroke="#9A8873" stroke-width="' + stroke(0.25)
        + '" stroke-dasharray="' + u(1.5) + " " + u(1.1) + '"/>';
      const label = "فضل " + dims(o.l, o.w);
      const f = F(7.5);
      if (estW(label, f) <= o.l - u(1.5) && f * 1.3 <= o.w - u(1) && o.l >= u(18) && o.w >= u(7)) {
        s += '<text x="' + (rx + o.l / 2) + '" y="' + (ry + o.w / 2) + '" font-size="' + f
          + '" text-anchor="middle" dominant-baseline="central" fill="#6A5947" font-weight="600">' + esc(label) + "</text>";
      }
    });
    // القطع
    sheet.items.forEach((p, ii) => {
      const rx = X(p.x + p.l), ry = trim + p.y;
      const fill = toneOf(p.name);
      s += '<rect x="' + rx + '" y="' + ry + '" width="' + p.l + '" height="' + p.w
        + '" fill="' + fill + '" stroke="#5B3B1E" stroke-width="' + stroke(0.32) + '" rx="' + u(0.3) + '"/>';
      // شريط الحرف (الجهات الفيزيائية بعد الدوران)
      // في SVG: right = يمين المشاهد، left = شمال المشاهد، top = فوق
      const physEdge = rotateSides(p.edge, p.rot);
      const bt = u(1.25);
      if (physEdge.includes("t")) s += '<rect x="' + rx + '" y="' + ry + '" width="' + p.l + '" height="' + bt + '" fill="#D98A00"/>';
      if (physEdge.includes("b")) s += '<rect x="' + rx + '" y="' + (ry + p.w - bt) + '" width="' + p.l + '" height="' + bt + '" fill="#D98A00"/>';
      if (physEdge.includes("l")) s += '<rect x="' + rx + '" y="' + ry + '" width="' + bt + '" height="' + p.w + '" fill="#D98A00"/>';
      if (physEdge.includes("r")) s += '<rect x="' + (rx + p.l - bt) + '" y="' + ry + '" width="' + bt + '" height="' + p.w + '" fill="#D98A00"/>';
      // مفحار الظهر
      const physGroove = rotateSides(p.groove, p.rot);
      const gd = plan.grooveDist, gt = Math.max(plan.grooveThick, u(0.35));
      const grooveRects = [];
      if (physGroove.includes("t")) grooveRects.push([rx, ry + Math.min(gd, Math.max(0, p.w - gt)), p.l, gt]);
      if (physGroove.includes("b")) grooveRects.push([rx, ry + Math.max(0, p.w - gd - gt), p.l, gt]);
      if (physGroove.includes("r")) grooveRects.push([rx + Math.max(0, p.l - gd - gt), ry, gt, p.w]);
      if (physGroove.includes("l")) grooveRects.push([rx + Math.min(gd, Math.max(0, p.l - gt)), ry, gt, p.w]);
      grooveRects.forEach(([gx, gy, gw, gh]) => {
        s += '<rect x="' + gx + '" y="' + gy + '" width="' + gw + '" height="' + gh + '" fill="#4A2D15"/>';
        if (Math.min(gw, gh) >= u(0.35)) {
          const swg = Math.min(gw, gh) * 0.3;
          if (gw >= gh) s += '<line x1="' + gx + '" y1="' + (gy + gh / 2) + '" x2="' + (gx + gw) + '" y2="' + (gy + gh / 2)
            + '" stroke="#fff" stroke-width="' + swg + '" stroke-dasharray="' + u(1.2) + " " + u(0.9) + '"/>';
          else s += '<line x1="' + (gx + gw / 2) + '" y1="' + gy + '" x2="' + (gx + gw / 2) + '" y2="' + (gy + gh)
            + '" stroke="#fff" stroke-width="' + swg + '" stroke-dasharray="' + u(1.2) + " " + u(0.9) + '"/>';
        }
      });
      // رقم القطعة + الاسم والمقاس
      const bw = u(4.4), bh = u(3.8);
      const canBadge = p.l >= u(8) && p.w >= u(6.5);
      const cx = rx + p.l / 2;
      const dims = fmt(p.l) + "×" + fmt(p.w);
      const nameFs = F(10), dimFs = F(9);
      const badgeSpace = canBadge ? bh : 0;
      const availH = p.w - u(1.4) - (canBadge && p.w < u(19) ? badgeSpace * 0.85 : 0);
      const availW = p.l - u(1.6);
      let cy = ry + p.w / 2 + (canBadge ? badgeSpace * 0.32 : 0);
      const nameW = estW(p.name, nameFs), dimW = estW(dims, dimFs);
      let drawn = false;
      if (p.l >= u(21) && p.w >= u(14) && nameW <= availW && dimW <= availW
        && nameFs * 1.15 + dimFs * 1.25 <= availH) {
        const total = nameFs * 1.15 + dimFs * 1.25;
        const top = ry + p.w / 2 - total / 2;
        s += '<text x="' + cx + '" y="' + (top + nameFs * 0.62) + '" font-size="' + nameFs
          + '" text-anchor="middle" dominant-baseline="central" fill="#2A1E14" font-weight="700">' + esc(p.name) + "</text>";
        s += '<text x="' + cx + '" y="' + (top + nameFs * 1.15 + dimFs * 0.62) + '" font-size="' + dimFs
          + '" text-anchor="middle" dominant-baseline="central" fill="#3A2A1B" font-weight="600" direction="ltr">'
          + esc(dims) + "</text>";
        drawn = true;
      } else if (p.l >= u(12.5) && dimW <= availW && dimFs * 1.35 <= availH) {
        s += '<text x="' + cx + '" y="' + cy + '" font-size="' + dimFs
          + '" text-anchor="middle" dominant-baseline="central" fill="#2A1E14" font-weight="700" direction="ltr">'
          + esc(dims) + "</text>";
        drawn = true;
      }
      if (canBadge) {
        const bx = rx + p.l - bw - u(0.7), by = ry + u(0.7);
        s += '<rect x="' + bx + '" y="' + by + '" width="' + bw + '" height="' + bh + '" rx="' + u(0.8) + '" fill="#2A2018"/>';
        s += '<text x="' + (bx + bw / 2) + '" y="' + (by + bh / 2) + '" font-size="' + F(7.5)
          + '" text-anchor="middle" dominant-baseline="central" fill="#fff" font-weight="700">' + (ii + 1) + "</text>";
      } else if (!drawn) {
        const f = Math.min(F(8), p.w * 0.6, p.l * 0.9 / Math.max(1, String(ii + 1).length * 0.6));
        if (p.w >= u(3.2) && p.l >= u(3.6)) {
          s += '<text x="' + cx + '" y="' + cy + '" font-size="' + f
            + '" text-anchor="middle" dominant-baseline="central" fill="#2A1E14" font-weight="700">' + (ii + 1) + "</text>";
        }
      }
    });
    s += "</svg>";
    return { svg: s, widthMm, heightMm };
  }

  // ---------------------------------------------------------------------------
  // الصفحات: قاعدة الترقيم
  // ---------------------------------------------------------------------------
  function Pager(firstParts, firstUsed) {
    this.pages = [];
    this.cur = { parts: (firstParts || []).slice(), used: firstUsed || 0 };
  }
  Pager.prototype.flush = function () {
    this.pages.push(this.cur);
  };
  Pager.prototype.newPage = function (parts, used) {
    this.flush();
    this.cur = { parts: (parts || []).slice(), used: used || 0 };
  };
  Pager.prototype.ensure = function (need, contParts, contUsed) {
    if (this.cur.used + need > PAGE_H - 2) {
      this.newPage(contParts, contUsed);
      return true;
    }
    return false;
  };
  Pager.prototype.push = function (html, h) {
    this.cur.parts.push(html);
    this.cur.used += h || 0;
  };
  Pager.prototype.finish = function () {
    this.flush();
    return this.pages;
  };
  Pager.prototype.html = function (pageClass) {
    return this.pages.map((p, i) => '<section class="print-page ' + (pageClass || "") + '">'
      + p.parts.join("") + "</section>").join("");
  };

  function contHead(text) {
    return '<div class="pp-cont-head">' + text + "</div>";
  }

  // جدول بيتقسم على صفحات: rows = [{html,h}]
  function appendTable(pager, spec, contText) {
    const titleH = 8;
    const theadH = 7;
    const openHead = showTitle => (showTitle
      ? '<div class="pp-block"><h2 class="pp-sec-title">' + spec.title + "</h2>"
      : '<div class="pp-block pp-cont-block">')
      + '<table class="pp-table ' + (spec.cls || "") + '">' + (spec.colgroup || "")
      + "<thead><tr>" + spec.headers.map((h, i) =>
        "<th" + (spec.widths ? ' style="width:' + spec.widths[i] + '"' : "") + ">" + h + "</th>").join("")
      + "</tr></thead><tbody>";
    const closeBlock = "</tbody></table></div>";
    const cont = contHead(contText || "تكملة");
    pager.ensure(titleH + theadH + (spec.rows.length ? spec.rows[0].h : 0), [cont], 13);
    pager.push(openHead(true), titleH + theadH);
    spec.rows.forEach(row => {
      if (pager.cur.used + row.h > PAGE_H - 2) {
        pager.push(closeBlock, 0);
        pager.newPage([cont], 13);
        pager.push(openHead(false), theadH);
      }
      pager.push(row.html, row.h);
    });
    pager.push(closeBlock, 0);
  }

  // ---------------------------------------------------------------------------
  // الملخص + القطع المطلوبة
  // ---------------------------------------------------------------------------
  function kpiBox(label, value, sub) {
    return '<div class="pp-kpi"><div class="pp-kpi-label">' + label + '</div><div class="pp-kpi-value">' + value + "</div>"
      + (sub ? '<div class="pp-kpi-sub">' + sub + "</div>" : "") + "</div>";
  }

  function summaryPageHtml(plan, t) {
    const dirNames = { auto: "تلقائي", length: "الطول", width: "العرض" };
    const multi = plan.groups.length > 1;
    let h = '<header class="pp-head">'
      + '<div class="pp-brand"><div class="pp-logo">حرفة</div><div><h1>خطة تقطيع الألواح</h1>'
      + "<p>حاسبة تقطيع الألواح — حرفة · ورقة عمل للورشة</p></div></div>"
      + '<div class="pp-head-meta"><div><span>عدد الألواح</span><b>' + t.totalSheets + '</b></div>'
      + '<div><span>القطع المطلوبة</span><b>' + t.required + "</b></div>"
      + (plan.manual ? '<div><span>الحالة</span><b>ترتيب يدوي</b></div>' : "") + "</div></header>";

    h += '<div class="pp-kpis">'
      + kpiBox("الألواح المستخدمة", t.totalSheets + " <small>لوح</small>", t.groupStats.map(x => x.g.name + ": " + x.g.sheets.length).join(" · "))
      + kpiBox("القطع الموزعة", iso(t.placed + " / " + t.required), t.unplaced ? t.unplaced + " قطعة لم تتوزع" : "كل القطع اتوزعت")
      + kpiBox("المساحة الموزعة", m2(t.totalArea) + " <small>م²</small>", "من " + m2(t.totalFullArea) + " م² ألواح")
      + kpiBox("استغلال مساحة الألواح", t.waste.utilizationPct.toFixed(1) + "%", "مساحة القطع " + m2(t.totalArea) + " م² من " + m2(t.totalFullArea) + " م²")
      + kpiBox("الهالك الفعلي", m2(t.actualWaste) + " <small>م²</small>", t.waste.actualWastePctDisplay.toFixed(1) + "% من مساحة الألواح · فضلة تنفع " + m2(t.usefulOffcut)
        + " م² · باقي كلي " + t.waste.displayRemainingM2.toFixed(2) + " م² (" + t.waste.remainingPct.toFixed(1)
        + "%) · الفضلة تنفع لو أصغر ضلع فيها " + fmt(t.minOffcutCm) + " سم أو أكتر")
      + kpiBox("تكلفة الألواح", costText(t), t.priced.length ? "مجموع تكلفة الألواح المستخدمة" : "حدد سعر اللوح في الإعدادات")
      + "</div>";

    const settingsRows = [
      ["مقاس اللوح العام", iso(fmt(plan.sheetL) + " × " + fmt(plan.sheetW) + " سم")],
      ["المساحة الصافية بعد التنظيف", iso(fmt(plan.usableL) + " × " + fmt(plan.usableW) + " سم")],
      ["سمك الشفرة", fmt(plan.kerf * 10) + " مم"],
      ["تنظيف الحواف", fmt(plan.trim) + " سم من كل حرف"],
      ["اتجاه التقطيع العام", dirNames[plan.direction] || plan.direction],
      ["بُعد مفحار الظهر", fmt(plan.grooveDist) + " سم من الحرف"],
      ["تخانة المفحار", fmt(plan.grooveThick * 10) + " مم"],
      ["شريط الحرف المطلوب", (() => {
        if (!(t.em > 0)) return "لا يوجد";
        const eb = t.emByType || {};
        const parts = [];
        if (eb.body > 0) parts.push("بدن " + eb.body.toFixed(2) + " م");
        if (eb.door > 0) parts.push("ضلف " + eb.door.toFixed(2) + " م");
        if (eb.other > 0 && parts.length) parts.push("عام " + eb.other.toFixed(2) + " م");
        return t.em.toFixed(2) + " متر" + (parts.length ? " (" + parts.join(" · ") + ")" : "");
      })()],
      ["مفحار الظهر", t.grooveCount > 0 ? t.grooveCount + " " + piecesWord(t.grooveCount) : "لا يوجد"],
      ["إجمالي القصات", t.hasAllTrees && t.totalSheets > 0 ? t.cutCount + " قصة · طول القص " + fmt(t.cutLength) + " سم" : "غير متاح بعد التعديل اليدوي"]
    ];
    let settingsHtml = '<table class="pp-kv">' + settingsRows.map(r =>
      "<tr><th>" + r[0] + "</th><td>" + r[1] + "</td></tr>").join("") + "</table>";

    let matHtml = '<table class="pp-table pp-mat-table"><thead><tr><th>الخامة</th><th>مقاس اللوح</th><th>ألواح</th><th>قطع</th><th>استغلال</th><th>التكلفة</th></tr></thead><tbody>';
    t.groupStats.forEach(gs => {
      matHtml += "<tr><td><b>" + esc(gs.g.name) + '</b></td><td dir="ltr">' + fmt(gs.g.sheetL) + "×" + fmt(gs.g.sheetW)
        + "</td><td>" + gs.g.sheets.length + "</td><td>" + gs.placed + "</td><td>" + gs.use.toFixed(1) + "%</td><td>"
        + (gs.cost !== null ? gs.cost.toLocaleString("ar-EG-u-nu-latn") + " جنيه" : "—") + "</td></tr>";
    });
    matHtml += "</tbody></table>";

    const twoCol = '<div class="pp-two-col">'
      + '<section class="pp-box"><h2 class="pp-sec-title">إعدادات التقطيع</h2>' + settingsHtml + "</section>"
      + '<section class="pp-box"><h2 class="pp-sec-title">الخامات والألواح</h2>' + matHtml
      + (plan.manual ? '<p class="pp-note">الترتيب الحالي متعدّل يدويًا بعد الحساب؛ تسلسل القص غير متاح للوحات المعدلة.</p>' : "")
      + "</section></div>";
    h += twoCol;
    return h;
  }

  function requiredRows(plan) {
    return plan.rows.map((r, i) => {
      const edgeTxt = r.edge
        ? ((r.edgeType === "body" ? "بدن: " : r.edgeType === "door" ? "ضلف: " : "") + sideNames(r.edge))
        : "—";
      const grooveTxt = (r.groove ? sideNames(r.groove) : "") + (r.note ? (r.groove ? " · " : "") + r.note : "") || "—";
      const cells = [
        r.name, fmt(r.l), fmt(r.w), String(r.n), r.mat || "—",
        GRAIN_NAMES[r.grain] || "تلقائي",
        edgeTxt,
        grooveTxt
      ];
      const caps = [28, 5, 5, 4, 13, 8, 15, 12];
      const lines = Math.max(...cells.map((c, ci) => linesOf(c, caps[ci])));
      const h = lines * 4.4 + 2.4;
      return {
        h,
        html: "<tr><td>" + (i + 1) + "</td>" + cells.map((c, ci) =>
          "<td" + (ci >= 1 && ci <= 3 ? ' class="pp-c"' : "") + ">" + esc(c) + "</td>").join("") + "</tr>"
      };
    });
  }

  function unplacedRows(plan) {
    const multi = plan.groups.length > 1;
    const rows = [];
    plan.groups.forEach(g => (g.tooBig || []).forEach(p => {
      const cells = [p.name, fmt(p.l) + "×" + fmt(p.w), multi ? g.name : "", p.reason || ""];
      const caps = [30, 16, 18, 44];
      const lines = Math.max(...cells.map((c, ci) => linesOf(c, caps[ci])));
      rows.push({
        h: lines * 4.4 + 2.4,
        html: "<tr><td>" + esc(p.name) + '</td><td class="pp-c" dir="ltr">' + esc(cells[1]) + "</td><td>"
          + esc(cells[2] || "—") + "</td><td>" + esc(cells[3] || "—") + "</td></tr>"
      });
    }));
    return rows;
  }

  function sheetIndexRows(plan) {
    const rows = [];
    let sheetNo = 0;
    plan.groups.forEach(g => g.sheets.forEach(sh => {
      sheetNo++;
      const an = P.analyzeSheet(sh, g);
      const seq = P.sequenceForSheet(sh);
      const usable = g.usableL * g.usableW;
      const use = usable > 0 ? Math.min(100, an.pieceArea / usable * 100) : 0;
      const cells = [
        String(sheetNo), g.name, fmt(g.sheetL) + "×" + fmt(g.sheetW), String(sh.items.length),
        use.toFixed(1) + "%", seq ? String(seq.cutCount) : "—",
        seq ? fmt(seq.totalCutLength) + " سم" : "—"
      ];
      const caps = [3, 17, 11, 5, 8, 6, 10];
      const lines = Math.max(...cells.map((c, ci) => linesOf(c, caps[ci])));
      rows.push({
        h: lines * 4.4 + 2.4,
        html: "<tr><td class=\"pp-c\"><b>لوح " + sheetNo + "</b></td><td>" + esc(cells[1]) + "</td>"
          + '<td dir="ltr">' + esc(cells[2]) + '</td><td class="pp-c">' + cells[3] + '</td><td class="pp-c">' + cells[4]
          + '</td><td class="pp-c">' + cells[5] + '</td><td class="pp-c">' + esc(cells[6]) + "</td></tr>"
      });
    }));
    return {
      title: "دليل الألواح (" + sheetNo + ")",
      cls: "pp-index-table",
      headers: ["اللوح", "الخامة", "مقاس اللوح", "قطع", "استغلال", "قصات", "طول القص"],
      widths: ["10%", "19%", "17%", "8%", "11%", "10%", "25%"],
      rows
    };
  }

  function buildSummaryPages(plan, t) {
    const page1 = summaryPageHtml(plan, t);
    // تقدير ارتفاع الصفحة الأولى: هيدر + KPI + أعلى عمود من العمودين
    const baseUsed = 26 + 42 + Math.max(76, t.groupStats.length * 7.2 + 28);
    const unplaced = plan.groups.flatMap(g => (g.tooBig || []).map(p => ({ g: g.name, p })));
    const multi = plan.groups.length > 1;
    let unplacedInline = "";
    const pager = new Pager([page1], baseUsed);
    const cont = contHead("خطة تقطيع الألواح — تكملة");

    // قطع لم تتوزع: لو قليلة تتحط في الملخص، ولو كتير يتحط لها جدول منفصل
    const unplacedRowsB = unplacedRows(plan);
    const unplacedH = unplacedRowsB.reduce((s, r) => s + r.h, 0) + 8 + 7;
    if (unplaced.length) {
      if (unplaced.length <= 5 && pager.cur.used + 14 + unplacedH + 4 <= PAGE_H) {
        unplacedInline = '<div class="pp-block pp-alert"><h2 class="pp-sec-title">قطع لم تتوزع على الألواح (' + unplaced.length + ')</h2>'
          + '<ul class="pp-alert-list">' + unplaced.map(x => "<li><b>" + esc(x.p.name) + "</b> — "
            + dims(x.p.l, x.p.w) + " سم" + (multi ? " — خامة: " + esc(x.g) : "")
            + (x.p.reason ? " — " + esc(x.p.reason) : "") + "</li>").join("") + "</ul></div>";
        pager.push(unplacedInline, 14 + unplacedH + 4);
      } else {
        pager.push('<p class="pp-note pp-alert-note">يوجد ' + unplaced.length + " قطعة لم تتوزع على الألواح — القائمة الكاملة في الجدول بعد الملخص.</p>", 9);
        appendTable(pager, {
          title: "قطع لم تتوزع على الألواح (" + unplaced.length + ")",
          cls: "pp-unplaced-table",
          headers: ["القطعة", "المقاس (سم)", "الخامة", "السبب"],
          widths: ["28%", "16%", "18%", "38%"],
          rows: unplacedRowsB
        }, "قطع لم تتوزع — تكملة");
      }
    }

    // جدول الوحدات والإكسسوارات (لو موجودة)
    if (plan.units && plan.units.length) {
      const UE = root.Herfa && root.Herfa.unitsEngine;
      const uRows = plan.units.map((u, idx) => {
        const label = UE && UE.UNIT_CATALOG[u.type] ? UE.UNIT_CATALOG[u.type].short : u.type;
        const dTxt = u.type === "corner_l" ? fmt(u.w) + "×" + fmt(u.wLeft) + "×" + fmt(u.h) : fmt(u.w) + "×" + fmt(u.h) + "×" + fmt(u.d);
        return {
          h: 6.8,
          html: "<tr><td class=\"pp-c\"><b>ع" + (idx + 1) + "</b></td><td><b>" + esc(u.name) + "</b></td><td>" + esc(label)
            + '</td><td class="pp-c" dir="ltr">' + esc(dTxt) + " سم</td><td class=\"pp-c\">" + (u.qty || 1) + "</td></tr>"
        };
      });
      appendTable(pager, {
        title: "وحدات المشروع (" + plan.units.length + ")",
        cls: "pp-units-table",
        headers: ["الكود", "اسم الوحدة", "النوع", "المقاس (سم)", "العدد"],
        widths: ["10%", "34%", "22%", "24%", "10%"],
        rows: uRows
      }, "وحدات المشروع — تكملة");
    }

    if (plan.showAccessories && plan.accessories) {
      const acc = plan.accessories;
      const accPairs = [];
      if (acc.hinges > 0) accPairs.push(["مفصلات عادية", acc.hinges + " مفصلة"]);
      if (acc.cornerHinges > 0) accPairs.push(["مفصلات زاوية 165°", acc.cornerHinges + " مفصلة"]);
      if (acc.bifoldHinges > 0) accPairs.push(["مفصلات بي-فولد", acc.bifoldHinges + " مفصلة"]);
      if (acc.flipStays > 0) accPairs.push(["طقم باكم / قلاب", acc.flipStays + " طقم"]);
      if (acc.slidingSets > 0) accPairs.push(["طقم مجاري جرار", acc.slidingSets + " طقم"]);
      Object.keys(acc.runnersByDepth || {}).sort((a, b) => +a - +b).forEach(d => {
        if (acc.runnersByDepth[d] > 0) accPairs.push(["طقم مجرى درج " + d + " سم", acc.runnersByDepth[d] + " طقم"]);
      });
      if (acc.legs > 0) accPairs.push(["أرجل مطبخ / علب", acc.legs + " رجل"]);
      if (acc.handles > 0) accPairs.push(["مقابض", acc.handles + " مقبض"]);
      if (acc.builtInHandleCm > 0) accPairs.push(["مقبض بلت إن ألومنيوم", fmt(acc.builtInHandleCm) + " سم"]);
      if (acc.shelfPins > 0) accPairs.push(["دعامات أرفف", acc.shelfPins + " دعامة"]);
      if (acc.rods > 0) accPairs.push(["مواسير شماعة", acc.rods + " ماسورة"]);
      if (acc.sinkProtectorCm > 0) accPairs.push(["شريط حماية حوض ألومنيوم", fmt(acc.sinkProtectorCm) + " سم"]);
      if (accPairs.length) {
        appendTable(pager, {
          title: "الإكسسوارات والخردوات المطلوبة",
          cls: "pp-acc-table",
          headers: ["البند", "الكمية المطلوبة"],
          widths: ["65%", "35%"],
          rows: accPairs.map(([k, v]) => ({ h: 6.6, html: "<tr><td><b>" + esc(k) + "</b></td><td class=\"pp-c\">" + esc(v) + "</td></tr>" }))
        }, "الإكسسوارات — تكملة");
      }
    }

    // دليل الألواح: صف لكل لوح
    if (t.totalSheets > 0) appendTable(pager, sheetIndexRows(plan), "دليل الألواح — تكملة");

    // جدول القطع المطلوبة
    appendTable(pager, {
      title: "القطع المطلوبة (" + t.required + " " + piecesWord(t.required) + ")",
      cls: "pp-req-table",
      headers: ["#", "اسم القطعة", "الطول", "العرض", "العدد", "الخامة", "العرق", "شريط الحرف", "مفحار الظهر"],
      widths: ["5%", "25%", "8%", "8%", "6%", "12%", "10%", "14%", "12%"],
      rows: requiredRows(plan)
    }, "القطع المطلوبة — تكملة");

    return pager;
  }

  // ---------------------------------------------------------------------------
  // صفحات الألواح
  // ---------------------------------------------------------------------------
  function stepPlainLines(step) {
    const isH = step.axis === "h";
    const kind = isH ? "قص طولي" : "قص عرضي";
    const head = kind + " — طول القص " + fmt(step.cutLength) + " سم — على بُعد " + fmt(step.offset)
      + " سم من " + (isH ? "أعلى" : "يمين") + " البلوك (" + dims(step.block.l, step.block.w)
      + " سم، موضعه من اليمين " + fmt(step.block.x) + " سم ومن أعلى " + fmt(step.block.y) + " سم)";
    const plainSide = info => {
      if (info.single) return 'قطعة «' + info.single.name + "» " + dims(info.single.l, info.single.w) + " سم";
      if (info.pieceCount > 0) {
        const names = info.names.slice(0, 3).map(n => "«" + n + "»").join("، ");
        return info.pieceCount + " قطع (" + names + (info.pieceCount > info.names.length ? "…" : "") + ")"
          + (info.wasteCount ? " + فضلة" : "");
      }
      return "فضلة " + dims(info.l, info.w) + " سم";
    };
    const sideA = isH ? "الجزء العلوي" : "الجزء الأيمن";
    const sideB = isH ? "الجزء السفلي" : "الجزء الأيسر";
    const body = sideA + ": " + plainSide(step.sideA) + " • " + sideB + ": " + plainSide(step.sideB);
    return { head, body };
  }

  function sheetHeadHtml(sheetNo, sheet, gi, si, group, multi, seq) {
    const an = P.analyzeSheet(sheet, group);
    const use = group.usableL * group.usableW > 0
      ? Math.min(100, an.pieceArea / (group.usableL * group.usableW) * 100) : 0;
    return '<header class="pp-sheet-head">'
      + '<div class="pp-sheet-title"><h1>لوح ' + sheetNo + (multi ? " — " + esc(group.name) : "") + "</h1>"
      + '<span class="pp-sheet-sub">' + dims(group.sheetL, group.sheetW) + " سم · الصافي "
      + dims(group.usableL, group.usableW) + " سم</span></div>"
      + '<div class="pp-sheet-badges">'
      + '<span class="pp-badge">' + sheet.items.length + " " + piecesWord(sheet.items.length) + "</span>"
      + '<span class="pp-badge">استغلال ' + use.toFixed(1) + "%</span>"
      + '<span class="pp-badge">' + (seq ? seq.cutCount + " قصة" : "بدون تسلسل") + "</span>"
      + "</div></header>";
  }

  function sheetStatsHtml(sheet, group, seq, an, minOffcutCm) {
    const wastes = an.wasteRects || P.computeOffcuts(sheet.items, group);
    const cls = P.classifyWaste(wastes, minOffcutCm);
    const totalLeft = Math.max(0, group.sheetL * group.sheetW - an.pieceArea);
    const useful = Math.min(totalLeft, cls.usefulArea);
    const actual = Math.max(0, totalLeft - useful);
    const box = (label, value) => '<div class="pp-stat"><span>' + label + "</span><b>" + value + "</b></div>";
    return '<div class="pp-stats">'
      + box("قطع اللوح", sheet.items.length)
      + box("مساحة القطع", m2(an.pieceArea) + " م²")
      + box("فضلة تنفع / هالك", m2(useful) + " / " + m2(actual) + " م²")
      + box("عدد القصات", seq ? seq.cutCount + " (طولي " + seq.lengthCuts + " · عرضي " + seq.widthCuts + ")" : "غير متاح")
      + box("إجمالي طول القص", seq ? fmt(seq.totalCutLength) + " سم" : "غير متاح")
      + "</div>";
  }

  function cutTableSpec(sheet, tone) {
    const rows = sheet.items.map((p, ii) => {
      const notes = [];
      if (p.edge) notes.push((p.edgeType === "body" ? "شريط بدن: " : p.edgeType === "door" ? "شريط ضلف: " : "شريط: ") + sideNames(rotateSides(p.edge, p.rot)));
      if (p.groove) notes.push("مفحار: " + sideNames(rotateSides(p.groove, p.rot)));
      if (p.rot) notes.push("مُدوّرة");
      if (p.note) notes.push(p.note);
      const noteText = notes.join(" · ") || "—";
      const dims = fmt(p.l) + "×" + fmt(p.w) + " سم";
      const cells = [String(ii + 1), p.name, dims, noteText];
      const caps = [3, 26, 14, 34];
      const lines = Math.max(...cells.map((c, ci) => linesOf(c, caps[ci])));
      return {
        h: lines * 4.9 + 2.6,
        html: "<tr><td class=\"pp-c\"><b>" + (ii + 1) + "</b></td><td><b>" + esc(p.name)
          + '</b></td><td class="pp-c" dir="ltr">' + esc(dims) + "</td><td>" + esc(noteText) + "</td></tr>"
      };
    });
    return {
      title: "قطع اللوح (" + sheet.items.length + ")",
      cls: "pp-cut-table",
      headers: ["#", "اسم القطعة", "المقاس", "ملاحظات (شريط / مفحار / دوران)"],
      widths: ["7%", "33%", "18%", "42%"],
      rows
    };
  }

  function appendSteps(pager, seq, sheet, group, plan, tone, contText, titleText) {
    const headH = 8;
    const cont = contHead(contText);
    const open = showTitle => '<div class="pp-block pp-steps-block">'
      + (showTitle ? '<h2 class="pp-sec-title">' + titleText + "</h2>" : "")
      + '<div class="pp-steps">';
    const close = "</div></div>";
    const rows = seq.steps.map(st => {
      const lines = stepPlainLines(st);
      const l1 = linesOf(lines.head, 72), l2 = linesOf(lines.body, 78);
      return {
        h: (l1 + l2) * 4.9 + 3,
        html: '<div class="pp-step"><span class="pp-step-no">' + st.no
          + '</span><span class="pp-step-check" aria-hidden="true"></span><div class="pp-step-text">'
          + '<div class="pp-step-head">' + esc(lines.head) + "</div>"
          + '<div class="pp-step-body">' + esc(lines.body) + "</div></div></div>"
      };
    });
    pager.ensure(headH + (rows.length ? rows[0].h : 0), [cont], 13);
    pager.push(open(true), headH);
    rows.forEach(row => {
      if (pager.cur.used + row.h > PAGE_H - 2) {
        pager.push(close, 0);
        pager.newPage([cont], 13);
        pager.push(open(false), 0);
      }
      pager.push(row.html, row.h);
    });
    pager.push(close, 0);
  }

  function buildSheetPages(sheet, gi, si, sheetNo, group, plan, tone, multi, opts) {
    opts = opts || {};
    const sheetsOnly = opts.mode === "sheets_only";
    const seq = P.sequenceForSheet(sheet);
    const an = P.analyzeSheet(sheet, group);
    const board = buildBoardSvg(sheet, group, plan, tone);
    const head = sheetHeadHtml(sheetNo, sheet, gi, si, group, multi, seq);
    const boardWrap = '<div class="pp-board-wrap" style="height:' + (board.heightMm + (sheetsOnly ? 1 : 5)).toFixed(2) + 'mm">' + board.svg + "</div>";
    const legend = '<div class="pp-legend"><span><i class="pp-lg pp-lg-piece"></i>قطعة موزعة</span>'
      + '<span><i class="pp-lg pp-lg-edge"></i>شريط حرف</span>'
      + '<span><i class="pp-lg pp-lg-groove"></i>مفحار ظهر</span>'
      + '<span><i class="pp-lg pp-lg-waste"></i>فضلة</span>'
      + '<span>الأرقام على اللوح = ترتيب القطع في قائمة القص</span></div>';
    const stats = sheetStatsHtml(sheet, group, seq, an, plan.workshop && plan.workshop.minOffcutCm ? plan.workshop.minOffcutCm : 15);
    const firstUsed = 14 + 2 + (board.heightMm + 5) + 8 + 13; // هيدر + مخطط + ليجند + إحصائيات (تقديري)
    if (sheetsOnly) {
      return {
        h: Math.ceil(board.heightMm + 38),
        html: '<div class="pp-sheet-only-block">' + head + boardWrap + stats + legend + "</div>"
      };
    }
    const pager = new Pager([head, boardWrap, stats, legend], firstUsed);
    const cont = contHead("لوح " + sheetNo + (multi ? " — " + esc(group.name) : "") + " · تكملة");

    if (sheet.items.length) {
      appendTable(pager, cutTableSpec(sheet, tone), "لوح " + sheetNo + " — قائمة القطع (تكملة)");
    }
    if (seq) {
      appendSteps(pager, seq, sheet, group, plan, tone, "لوح " + sheetNo + " — تسلسل القص (تكملة)",
        "تسلسل القص (" + seq.cutCount + " قصة · إجمالي طول القص " + fmt(seq.totalCutLength) + " سم)");
    } else {
      const note = '<div class="pp-block"><div class="pp-unavailable"><b>تسلسل القص غير متاح لهذا اللوح</b>'
        + "الترتيب اتعدل يدويًا بعد الحساب، فمفيش ترتيب قصات مضمون. ارجع للتوزيع الآلي في البرنامج لو محتاج تسلسل القص.</div></div>";
      pager.ensure(16, [cont], 13);
      pager.push(note, 16);
    }
    pager.finish();
    return pager.html("pp-board-page");
  }

  // ---------------------------------------------------------------------------
  // الملصقات
  // ---------------------------------------------------------------------------
  // ترقيم موحّد: كل قطعة على كل لوح ليها مرجع «لوح S – قطعة N» بنفس المعرّف
  // المستخدم في الخطة (p{صف}-{نسخة}).
  function buildPlacements(plan) {
    const map = Object.create(null);
    let sheetNo = 0;
    ((plan && plan.groups) || []).forEach(g => (g.sheets || []).forEach(sh => {
      sheetNo++;
      (sh.items || []).forEach((it, ii) => {
        if (it && it.id) map[it.id] = { sheet: sheetNo, piece: ii + 1 };
      });
    }));
    return map;
  }

  function buildLabelsHtml(rows, grooveDist, grooveThickMm, placements) {
    const labels = [];
    rows.forEach((r, ri) => {
      for (let k = 0; k < r.n; k++) labels.push({ ...r, copy: k + 1, total: r.n, rowIndex: ri });
    });
    if (!labels.length) return '<section class="print-page"><p class="pp-note">مفيش قطع لطباعة ملصقاتها.</p></section>';
    const perPage = 12;
    let html = "";
    for (let p = 0; p < labels.length; p += perPage) {
      const chunk = labels.slice(p, p + perPage);
      html += '<section class="print-page pp-labels-page"><div class="pp-labels-grid">';
      chunk.forEach((r, i) => {
        const idx = p + i + 1;
        const ref = placements ? placements["p" + (r.rowIndex + 1) + "-" + r.copy] : null;
        const refText = ref ? "لوح " + ref.sheet + " – قطعة " + ref.piece : "مش موزعة";
        let meta = "";
        if (r.mat) meta += '<div class="pp-label-row"><span>الخامة</span><b>' + esc(r.mat) + "</b></div>";
        if (r.edge) meta += '<div class="pp-label-row pp-label-edge"><span>' + (r.edgeType === "door" ? "شريط ضلف" : r.edgeType === "body" ? "شريط بدن" : "شريط حرف") + "</span><b>" + esc(sideNames(r.edge)) + "</b></div>";
        if (r.groove) {
          const gd = isFinite(grooveDist) ? fmt(grooveDist) + " سم" : "—";
          const gt = isFinite(grooveThickMm) ? fmt(grooveThickMm) + " مم" : "—";
          meta += '<div class="pp-label-row pp-label-groove"><span>مفحار ظهر (' + esc(sideNames(r.groove)) + ")</span><b>بعد "
            + gd + " · تخانة " + gt + "</b></div>";
        }
        if (r.note) meta += '<div class="pp-label-row"><span>ملاحظة</span><b>' + esc(r.note) + "</b></div>";
        html += '<div class="pp-label">'
          + '<div class="pp-label-top"><b class="pp-label-name">' + esc(r.name) + "</b>"
          + '<span class="pp-label-seq">' + refText
          + (r.total > 1 ? " · " + iso(r.copy + " / " + r.total) : "") + " · " + iso("#" + idx) + "</span></div>"
          + '<div class="pp-label-size" dir="ltr">' + fmt(r.l) + " × " + fmt(r.w) + ' <small>سم</small></div>'
          + (meta ? '<div class="pp-label-meta">' + meta + "</div>" : "")
          + "</div>";
      });
      html += "</div></section>";
    }
    return html;
  }

  // ---------------------------------------------------------------------------
  // تجميع الخطة الكاملة أو رسمة الألواح فقط
  // ---------------------------------------------------------------------------
  let lastPrintOpts = { mode: "full", packMultiple: false };

  function buildPlanHtml(plan, opts) {
    opts = opts || {};
    const mode = opts.mode === "sheets_only" ? "sheets_only" : "full";
    const packMultiple = !!opts.packMultiple;
    const t = planTotals(plan);
    const tone = makeTone();
    const multi = plan.groups.length > 1;
    let html = "";

    if (mode === "sheets_only") {
      const blocks = [];
      let sheetNo = 0;
      plan.groups.forEach((g, gi) => g.sheets.forEach((sh, si) => {
        sheetNo++;
        blocks.push(buildSheetPages(sh, gi, si, sheetNo, g, plan, tone, multi, { mode: "sheets_only" }));
      }));
      if (!blocks.length) {
        return '<section class="print-page"><p class="pp-note">مفيش ألواح موزعة لطباعتها.</p></section>';
      }
      if (!packMultiple) {
        return blocks.map(b => '<section class="print-page pp-board-page pp-sheets-only-page">' + b.html + "</section>").join("");
      }
      const pager = new Pager([], 0);
      blocks.forEach((b, idx) => {
        const gap = pager.cur.parts.length ? 8 : 0;
        if (idx > 0 && pager.cur.used + gap + b.h > PAGE_H) {
          pager.newPage([], 0);
          pager.push(b.html, b.h);
        } else {
          pager.push(b.html, gap + b.h);
        }
      });
      pager.finish();
      return pager.html("pp-board-page pp-sheets-only-page");
    }

    const summaryPager = buildSummaryPages(plan, t);
    summaryPager.finish();
    html += summaryPager.html("pp-summary-page");
    let sheetNo = 0;
    plan.groups.forEach((g, gi) => g.sheets.forEach((sh, si) => {
      sheetNo++;
      html += buildSheetPages(sh, gi, si, sheetNo, g, plan, tone, multi, { mode: "full" });
    }));
    return html;
  }

  // ---------------------------------------------------------------------------
  // بطاقات الوحدات: صورة ثلاثية الأبعاد + المقاسات + جدول مختصر
  // ---------------------------------------------------------------------------
  function cleanPieceName(name) {
    return String(name == null ? "" : name).replace(/\s*#\d+\s*$/, "").trim();
  }

  // تجميع القطع المتشابهة (نفس الاسم بعد شيل #N + نفس المقاس والخامة والحواف)
  function groupUnitPieces(pieces) {
    const map = new Map();
    const out = [];
    (pieces || []).forEach(p => {
      const name = cleanPieceName(p.name);
      const key = [name, p.l, p.w, p.mat || "", p.edge || "", p.groove || "", p.edgeType || "", p.note || ""].join("|");
      const existing = map.get(key);
      if (existing) {
        existing.n += p.n;
      } else {
        const row = {
          name,
          l: p.l,
          w: p.w,
          n: p.n,
          mat: p.mat || "",
          edge: p.edge || "",
          edgeType: p.edgeType || "",
          groove: p.groove || "",
          note: p.note || ""
        };
        map.set(key, row);
        out.push(row);
      }
    });
    return out;
  }

  function unitAccessoryPairs(acc) {
    const pairs = [];
    if (!acc) return pairs;
    if (acc.hinges > 0) pairs.push(["مفصلات عادية", acc.hinges + " مفصلة"]);
    if (acc.cornerHinges > 0) pairs.push(["مفصلات زاوية 165°", acc.cornerHinges + " مفصلة"]);
    if (acc.bifoldHinges > 0) pairs.push(["مفصلات بي-فولد", acc.bifoldHinges + " مفصلة"]);
    if (acc.flipStays > 0) pairs.push(["طقم باكم / قلاب", acc.flipStays + " طقم"]);
    if (acc.slidingSets > 0) pairs.push(["طقم مجاري جرار", acc.slidingSets + " طقم"]);
    const runners = Array.isArray(acc.runners) ? acc.runners.slice() : [];
    if (acc.runnersByDepth) {
      Object.keys(acc.runnersByDepth).forEach(d => {
        if (acc.runnersByDepth[d] > 0) runners.push({ depth: +d, count: acc.runnersByDepth[d] });
      });
    }
    const byDepth = new Map();
    runners.forEach(r => {
      const key = fmt(r.depth);
      byDepth.set(key, (byDepth.get(key) || 0) + (r.count || 0));
    });
    Array.from(byDepth.keys()).sort((a, b) => +a - +b).forEach(d => {
      if (byDepth.get(d) > 0) pairs.push(["طقم مجرى درج " + d + " سم", byDepth.get(d) + " طقم"]);
    });
    if (acc.legs > 0) pairs.push(["أرجل مطبخ / علب", acc.legs + " رجل"]);
    if (acc.handles > 0) pairs.push(["مقابض", acc.handles + " مقبض"]);
    if (acc.builtInHandleCm > 0) pairs.push(["مقبض بلت إن ألومنيوم", fmt(acc.builtInHandleCm) + " سم"]);
    if (acc.shelfPins > 0) pairs.push(["دعامات أرفف", acc.shelfPins + " دعامة"]);
    if (acc.rods > 0) pairs.push(["مواسير شماعة", acc.rods + " ماسورة"]);
    if (acc.sinkProtectorCm > 0) pairs.push(["شريط حماية حوض ألومنيوم", fmt(acc.sinkProtectorCm) + " سم"]);
    return pairs;
  }

  function buildUnitPageHtml(rawUnit, workshop, globalSettings, opts) {
    opts = opts || {};
    const unitName = rawUnit && rawUnit.name ? String(rawUnit.name) : "وحدة";
    if (!UE || !U3) {
      return '<section class="print-page pp-unit-page"><p class="pp-note">محرك رسم الوحدات غير متاح.</p></section>';
    }
    const ws = UE.normalizeWorkshop(workshop);
    const v = UE.validateUnit(rawUnit, ws, globalSettings);
    if (!v.ok) {
      return '<section class="print-page pp-unit-page"><header class="pp-head">'
        + '<div class="pp-brand"><div class="pp-logo">حرفة</div><div><h1>بطاقة وحدة — ' + esc(unitName) + '</h1>'
        + '<p>حاسبة تقطيع الألواح — حرفة</p></div></div></header>'
        + '<p class="pp-note">مش ممكن نطبع الوحدة دي: ' + esc(v.errors.join(" · ")) + "</p></section>";
    }
    const { unit, dim } = v;
    const res = UE.generateUnitPieces(unit, ws, globalSettings);
    const meta = UE.UNIT_CATALOG[unit.type] || {};
    const typeLabel = meta.label || meta.short || unit.type;
    const totalCount = res.pieces.reduce((s, p) => s + p.n, 0);
    const totalArea = res.pieces.reduce((s, p) => s + p.l * p.w * p.n, 0);
    const rows = groupUnitPieces(res.pieces);
    const dimRows = U3.getDimensionRows(unit, dim);
    const svg = U3.buildUnit3dSvg(unit, ws, globalSettings, { doorsOpen: !!opts.doorsOpen });
    const accPairs = unitAccessoryPairs(res.accessories);

    const rowCount = rows.length;
    const split = rowCount > 18;
    const densityCls = split
      ? " pp-unit-xdense pp-unit-compact"
      : rowCount > 12 ? " pp-unit-xdense pp-unit-compact"
      : rowCount > 9 ? " pp-unit-dense" : "";
    const tableHead = '<colgroup><col style="width:6%"><col style="width:29%"><col style="width:17%"><col style="width:8%"><col style="width:17%"><col style="width:23%"></colgroup>'
      + '<thead><tr><th class="pp-c">#</th><th>القطعة</th><th class="pp-c">المقاس (سم)</th><th class="pp-c">العدد</th><th>الخامة</th><th>ملاحظات</th></tr></thead>';
    const rowHtml = (p, i) => {
      const notes = [];
      if (p.edge) notes.push((p.edgeType === "door" ? "شريط ضلف: " : "شريط: ") + sideNames(p.edge));
      if (p.groove) notes.push("مفحار: " + sideNames(p.groove));
      if (p.note) notes.push(p.note);
      return '<tr><td class="pp-c">' + (i + 1) + "</td><td><b>" + esc(p.name) + "</b></td>"
        + '<td class="pp-c">' + dims(p.l, p.w) + "</td>"
        + '<td class="pp-c">' + p.n + "</td>"
        + "<td>" + esc(p.mat || "—") + "</td>"
        + "<td>" + esc(notes.join(" · ") || "—") + "</td></tr>";
    };
    const blockTitle = "القطع المطلوبة (" + totalCount + " " + piecesWord(totalCount) + ")";
    const tableBlock = (list, startIdx, title) => '<div class="pp-block pp-unit-pieces-block">'
      + '<h2 class="pp-sec-title">' + title + "</h2>"
      + '<table class="pp-table pp-unit-table">' + tableHead + "<tbody>"
      + list.map((p, i) => rowHtml(p, startIdx + i)).join("")
      + "</tbody></table></div>";
    const accHtml = accPairs.length
      ? '<div class="pp-unit-acc"><span class="pp-unit-acc-title">الإكسسوارات:</span>'
        + accPairs.map(([k, val]) => '<span class="pp-chip">' + esc(k) + " <b>" + esc(val) + "</b></span>").join("")
        + "</div>"
      : "";
    const footHtml = '<footer class="pp-unit-foot"><span>المقاسات بالسنتيمتر (سم) — الرسم توضيحي حسب إعدادات الورشة الحالية.</span><span>حرفة · بطاقة وحدة</span></footer>';

    let h = '<section class="print-page pp-unit-page' + densityCls + '">';
    h += '<header class="pp-head">'
      + '<div class="pp-brand"><div class="pp-logo">حرفة</div><div><h1>بطاقة وحدة — ' + esc(unit.name) + "</h1>"
      + "<p>" + esc(typeLabel) + (unit.qty > 1 ? " · العدد " + unit.qty : "") + " · بطاقة مقاسات وتقطيع</p></div></div>"
      + '<div class="pp-head-meta"><div><span>عدد القطع</span><b>' + totalCount + "</b></div>"
      + "<div><span>المساحة</span><b>" + m2(totalArea) + " <small>م²</small></b></div></div>"
      + "</header>";

    h += '<figure class="pp-unit-figure"><div class="pp-unit-fig-svg">' + svg + "</div>"
      + "<figcaption>رسم ثلاثي الأبعاد — الضلف " + (opts.doorsOpen ? "مفتوحة" : "مغلقة") + " · المقاسات بالسنتيمتر (سم)</figcaption></figure>";

    h += '<div class="pp-unit-dims">' + dimRows.map(d =>
      '<div class="pp-dim"><span>' + esc(d.name) + "</span><b>" + fmt(d.value) + " <small>سم</small></b></div>").join("") + "</div>";

    const firstChunk = split ? rows.slice(0, 18) : rows;
    h += tableBlock(firstChunk, 0, blockTitle + (split ? " — 1" : ""));
    if (!split) {
      h += accHtml + footHtml + "</section>";
      return h;
    }
    h += '<p class="pp-unit-more">تكملة جدول القطع في الصفحة التالية</p></section>';

    const rest = rows.slice(18);
    const perPage = 30;
    let pageNo = 2;
    for (let off = 0; off < rest.length; off += perPage, pageNo++) {
      const chunk = rest.slice(off, off + perPage);
      const isLast = off + perPage >= rest.length;
      h += '<section class="print-page pp-unit-page pp-unit-cont-page">'
        + '<header class="pp-head pp-unit-cont-head"><div class="pp-brand"><div class="pp-logo">حرفة</div><div>'
        + "<h1>بطاقة وحدة — " + esc(unit.name) + " (تكملة)</h1>"
        + "<p>" + esc(typeLabel) + " · جدول القطع — صفحة " + pageNo + "</p></div></div>"
        + '<div class="pp-head-meta"><div><span>عدد القطع</span><b>' + totalCount + "</b></div></div></header>"
        + tableBlock(chunk, 18 + off, blockTitle + " — تكملة")
        + (isLast ? accHtml + footHtml : "")
        + "</section>";
    }
    return h;
  }

  function buildUnitsPrintHtml(units, workshop, globalSettings, opts) {
    opts = opts || {};
    const list = Array.isArray(units) ? units : [];
    if (!list.length) {
      return '<section class="print-page pp-unit-page"><p class="pp-note">مفيش وحدات مضافة للطباعة.</p></section>';
    }
    return list.map(u => buildUnitPageHtml(u, workshop, globalSettings, opts)).join("");
  }

  // ---------------------------------------------------------------------------
  // التشغيل من المتصفح
  // ---------------------------------------------------------------------------
  function init(context) {
    ctx = context || {};
    if (typeof window !== "undefined") {
      window.addEventListener("beforeprint", () => {
        const rootEl = document.getElementById("printRoot");
        if (!rootEl || rootEl.innerHTML.trim()) return;
        const plan = ctx.getPlan && ctx.getPlan();
        if (plan) rootEl.innerHTML = buildPlanHtml(plan, lastPrintOpts);
      });
    }
  }

  function printPlan(opts) {
    const plan = ctx.getPlan && ctx.getPlan();
    if (!plan) { alert("احسب التقطيع الأول عشان نجهّز الخطة للطباعة."); return; }
    lastPrintOpts = opts ? { mode: opts.mode || "full", packMultiple: !!opts.packMultiple } : { mode: "full", packMultiple: false };
    const rootEl = document.getElementById("printRoot");
    rootEl.innerHTML = buildPlanHtml(plan, lastPrintOpts);
    window.print();
  }

  function printLabels() {
    const res = ctx.readRows ? ctx.readRows() : { rows: [], errors: ["مش قادر أقرأ القطع."] };
    if (res.errors.length) { alert(res.errors.join("\n")); return; }
    if (!res.rows.length) { alert("اكتب قطعة واحدة على الأقل."); return; }
    const groove = ctx.getGroove ? ctx.getGroove() : { dist: NaN, thickMm: NaN };
    // الترقيم «لوح – قطعة» بيتاخد من الخطة بس لو مطابقة للمدخلات الحالية
    const plan = ctx.getPlan && ctx.getPlan();
    const current = !ctx.isCurrent || ctx.isCurrent();
    const placements = plan && current ? buildPlacements(plan) : null;
    const rootEl = document.getElementById("printRoot");
    rootEl.innerHTML = buildLabelsHtml(res.rows, groove.dist, groove.thickMm, placements);
    window.print();
  }

  function printUnit(opts) {
    opts = opts || {};
    if (!opts.unit) { alert("اختار وحدة للطباعة."); return; }
    if (UE) {
      const v = UE.validateUnit(opts.unit, opts.workshop, opts.globalSettings);
      if (!v.ok) {
        alert("راجع مقاسات الوحدة «" + (opts.unit.name || "وحدة") + "»:\n" + v.errors.join("\n"));
        return;
      }
    }
    const rootEl = document.getElementById("printRoot");
    rootEl.innerHTML = buildUnitPageHtml(opts.unit, opts.workshop, opts.globalSettings, opts);
    window.print();
  }

  function printUnits(opts) {
    opts = opts || {};
    const units = Array.isArray(opts.units) ? opts.units : [];
    if (!units.length) { alert("ضيف وحدة واحدة على الأقل قبل الطباعة."); return; }
    if (UE) {
      const bad = [];
      units.forEach(u => {
        const v = UE.validateUnit(u, opts.workshop, opts.globalSettings);
        if (!v.ok) bad.push("«" + (u.name || "وحدة") + "»: " + v.errors.join(" · "));
      });
      if (bad.length) { alert("راجع مقاسات الوحدات:\n" + bad.join("\n")); return; }
    }
    const rootEl = document.getElementById("printRoot");
    rootEl.innerHTML = buildUnitsPrintHtml(units, opts.workshop, opts.globalSettings, opts);
    window.print();
  }

  return {
    init, printPlan, printLabels, printUnit, printUnits,
    buildPlanHtml, buildLabelsHtml, buildBoardSvg, buildSummaryPages, buildPlacements,
    buildUnitPageHtml, buildUnitsPrintHtml, groupUnitPieces,
    planTotals, stepPlainLines, Pager
  };
});
