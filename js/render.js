/* حاسبة تقطيع الألواح — حرفة
 * render.js: رسم نتيجة التقطيع — الملخص، الألواح والمخططات، قوائم القطع،
 * الفضلات، تسلسل القص (وضع القص خطوة بخطوة)، والقطع اللي مش هتتوزع.
 * بيعتمد على Herfa.packing للتحليل والتسلسل، وما بيعملش أي حسابات تقطيع بنفسه.
 */
(function (root) {
  "use strict";
  const U = root.Herfa.utils, P = root.Herfa.packing;
  const $ = id => document.getElementById(id);
  const icon = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const TONES = ["#E7D3B0", "#D8C5DE", "#C9DBC9", "#E3C2B4", "#C9D6E4", "#E6DDA8"];
  const SIDE_NAMES = { t: "فوق", b: "تحت", r: "يمين", l: "شمال" };
  const KIND_LABEL = { length: "قص طولي", width: "قص عرضي" };
  const KIND_HINT = { length: "خط أفقي موازي لطول اللوح", width: "خط رأسي موازي لعرض اللوح" };

  let PLAN = null;
  let activeStep = null; // { g, s, no }
  // حالة الواجهة اللي لازم تفضل بعد إعادة الرسم: الألواح المطوية والألواح المكررة المفتوحة
  const collapsedSheets = new Set();
  const openCloneGroups = new Set();
  // Wake Lock: منع نوم الشاشة أثناء وضع القص (بيتجاهل بهدوء لو المتصفح مش داعم)
  let wakeLock = null;
  let cutModeActive = false;
  // وضع القص المخصص للموبايل (شاشة كاملة: لوح واحد وقصّة واحدة)
  const CUT_SESSION_KEY = "herfa-cut-session";
  let mobileCut = null; // { g, s, step }
  let mobileCutProject = null;
  let mobileCutCtx = {};

  // ---------------------------------------------------------------------------
  // أدوات مساعدة
  // ---------------------------------------------------------------------------
  function fmt(n) { return U.fmt(n); }
  function fmtDown(n) { return U.fmtDown(n); }
  // أطوال بالوحدة المختارة (سم/مم) — الداخلي دايمًا سم
  function len(n) { return U.fmtLength(n); }
  function lenDown(n) { return U.fmtDownLength(n); }
  function lenUnit() { return U.lengthUnitLabel(); }
  function m2(cm2) { return U.m2(cm2); }
  function num(v) { return U.num(v); }
  // عزل اتجاهي: يمنع «242×120» إنها تنقلب لـ «120×242» جوه النص العربي
  function iso(s) { return "\u2066" + s + "\u2069"; }
  function dims(a, b) { return iso(len(a) + "×" + len(b)); }
  function piecesWord(n) { return n === 1 ? "قطعة" : n === 2 ? "قطعتان" : (n >= 3 && n <= 10) ? "قطع" : "قطعة"; }
  function sideNames(sides) {
    return (sides || "").split("").map(c => SIDE_NAMES[c]).join(" + ");
  }
  function rotateSides(sides, rot) {
    if (!rot) return sides || "";
    const m = { t: "r", b: "l", r: "b", l: "t" };
    return (sides || "").split("").map(c => m[c]).join("");
  }
  function rulerTicks(length) {
    return [0, 1, 2, 3, 4].map(i => '<span class="ruler-tick">' + len(length * i / 4) + "</span>").join("");
  }
  function makeTone() {
    const toneOf = new Map();
    return name => {
      if (!toneOf.has(name)) toneOf.set(name, TONES[toneOf.size % TONES.length]);
      return toneOf.get(name);
    };
  }

  // بصمة اللوح: نفس القطع بنفس الأماكن والاتجاه والحواف = لوح متطابق تمامًا.
  // (المعرّفات بتختلف بين النسخ، فمش داخلة في البصمة.)
  function sheetSignature(sheet) {
    return (sheet.items || []).map(p =>
      [p.x, p.y, p.l, p.w, p.rot ? 1 : 0, p.name, p.edge || "", p.groove || ""].join("\u0001")
    ).sort().join("\u0002");
  }

  // ---------------------------------------------------------------------------
  // مخطط اللوح (شاشة)
  // ---------------------------------------------------------------------------
  function pieceHtml(p, ii, gi, si, group, tone, sheetNo) {
    const sheetL = group.sheetL, sheetW = group.sheetW, trim = group.trim;
    const physEdge = rotateSides(p.edge, p.rot);
    const physGroove = rotateSides(p.groove, p.rot);
    const shadows = [];
    if (physEdge.includes("t")) shadows.push("inset 0 5px 0 #D98A00");
    if (physEdge.includes("b")) shadows.push("inset 0 -5px 0 #D98A00");
    if (physEdge.includes("r")) shadows.push("inset -5px 0 0 #D98A00");
    if (physEdge.includes("l")) shadows.push("inset 5px 0 0 #D98A00");
    const wp = p.l / sheetL * 100, hp = p.w / sheetW * 100;
    let fit;
    if (wp >= 9 && hp >= 7) fit = "full";
    else if (wp >= 5 && hp >= 4) fit = "dim";
    else fit = "no";
    const no = '<span class="piece-no">' + (ii + 1) + "</span>";
    let inner = no;
    if (fit !== "no") {
      inner += '<span class="piece-label">'
        + (fit === "full" ? '<span class="piece-name">' + U.esc(p.name) + "</span>" : "")
        + '<span class="piece-dim" dir="ltr">' + len(p.l) + "×" + len(p.w) + "</span></span>";
    }
    const gTop = "right:0;left:0;top:", gBottom = "right:0;left:0;bottom:";
    const gRight = "top:0;bottom:0;right:", gLeft = "top:0;bottom:0;left:";
    const gd = PLAN.grooveDist, gt = PLAN.grooveThick;
    if (physGroove.includes("t")) inner += '<div class="groove-line" style="' + gTop
      + Math.min(95, gd / p.w * 100) + "%;height:" + Math.max(1.5, gt / p.w * 100) + '%"></div>';
    if (physGroove.includes("b")) inner += '<div class="groove-line" style="' + gBottom
      + Math.min(95, gd / p.w * 100) + "%;height:" + Math.max(1.5, gt / p.w * 100) + '%"></div>';
    if (physGroove.includes("r")) inner += '<div class="groove-line" style="' + gRight
      + Math.min(95, gd / p.l * 100) + "%;width:" + Math.max(1.5, gt / p.l * 100) + '%"></div>';
    if (physGroove.includes("l")) inner += '<div class="groove-line" style="' + gLeft
      + Math.min(95, gd / p.l * 100) + "%;width:" + Math.max(1.5, gt / p.l * 100) + '%"></div>';
    const tip = "لوح " + sheetNo + " – قطعة " + (ii + 1) + " · " + p.name + " — " + dims(p.l, p.w) + " " + lenUnit() + (p.rot ? " (مُدوّرة)" : "")
      + (p.edge ? " • شريط: " + sideNames(physEdge) : "")
      + (p.groove ? " • مفحار: " + sideNames(physGroove) : "")
      + (p.note ? " • " + p.note : "");
    return '<div class="piece fit-' + fit + (p.rot ? " rot" : "") + '" tabindex="-1"'
      + ' data-g="' + gi + '" data-s="' + si + '" data-i="' + ii + '"'
      + ' title="' + U.esc(tip) + '" aria-label="' + U.esc(tip) + '"'
      + ' style="right:' + ((trim + p.x) / sheetL * 100) + "%;top:" + ((trim + p.y) / sheetW * 100)
      + "%;width:" + (p.l / sheetL * 100) + "%;height:" + (p.w / sheetW * 100) + "%;background:" + tone(p.name)
      + (shadows.length ? ";box-shadow:" + shadows.join(",") : "") + '">'
      + inner + "</div>";
  }

  function sheetAnalysis(sheet, group) {
    return P.analyzeSheet(sheet, group);
  }

  // أقل مقاس للفضلة المفيدة — من إعدادات الورشة (افتراضي 15 سم)
  function minOffcut(plan) {
    const v = plan && plan.workshop ? plan.workshop.minOffcutCm : null;
    return isFinite(v) && v > 0 ? v : 15;
  }

  // تقسيم الباقي على اللوح: فضلة تنفع (أصغر ضلع ≥ الحد) وهالك فعلي
  function wasteSplit(sheet, group, an, min) {
    const rects = an.wasteRects || P.computeOffcuts(sheet.items, group);
    const cls = P.classifyWaste(rects, min);
    const totalLeft = Math.max(0, group.sheetL * group.sheetW - an.pieceArea);
    const useful = Math.min(totalLeft, cls.usefulArea);
    return { rects, useful, actual: Math.max(0, totalLeft - useful), min };
  }

  function boardHtml(sheet, gi, si, group, tone, sheetNo) {
    const { sheetL, sheetW, trim, usableL, usableW } = group;
    const an = sheetAnalysis(sheet, group);
    let html = '<div class="board" style="--sheet-aspect:' + (sheetL / sheetW) + '">'
      + '<div class="ruler ruler-x" dir="ltr">' + rulerTicks(sheetL) + "</div>"
      + '<div class="ruler ruler-y" dir="ltr">' + rulerTicks(sheetW) + "</div>"
      + '<div class="sheet" data-g="' + gi + '" data-s="' + si + '">';
    if (trim) {
      html += '<div class="usable" style="right:' + (trim / sheetL * 100) + "%;top:" + (trim / sheetW * 100)
        + "%;width:" + (usableL / sheetL * 100) + "%;height:" + (usableW / sheetW * 100) + '%"></div>';
    }
    // الفضلات: من شجرة القص لو موجودة، وإلا أكبر المستطيلات الفاضية (بعد تعديل يدوي)
    const wastes = an.wasteRects || P.computeOffcuts(sheet.items, group);
    const minOff = minOffcut(PLAN);
    wastes.forEach(o => {
      const wp = o.l / sheetL * 100, hp = o.w / sheetW * 100;
      const small = wp < 7 || hp < 6;
      const useful = Math.min(o.l, o.w) >= minOff - 1e-9;
      html += '<div class="offcut' + (small ? " fit-no" : "") + (useful ? " is-useful" : "") + '" style="right:' + ((trim + o.x) / sheetL * 100)
        + "%;top:" + ((trim + o.y) / sheetW * 100) + "%;width:" + wp + "%;height:" + hp + '%">'
        + '<span>فضل<br><bdi dir="ltr">' + lenDown(o.l) + "×" + lenDown(o.w) + "</bdi></span></div>";
    });
    sheet.items.forEach((p, ii) => { html += pieceHtml(p, ii, gi, si, group, tone, sheetNo); });
    html += "</div></div>";
    return html;
  }

  // ---------------------------------------------------------------------------
  // قائمة القطع والفضلات
  // ---------------------------------------------------------------------------
  function cutListRowsHtml(sheet, gi, si, sheetNo) {
    if (!sheet.items.length) return '<li class="cut-none">مفيش قطع على اللوح ده.</li>';
    return sheet.items.map((p, ii) => {
      const tags = [];
      if (p.edge) {
        const prefix = p.edgeType === "body" ? "شريط بدن" : p.edgeType === "door" ? "شريط ضلف" : "شريط";
        tags.push('<span class="tag tag-edge">' + prefix + ': ' + U.esc(sideNames(rotateSides(p.edge, p.rot))) + "</span>");
      }
      if (p.groove) tags.push('<span class="tag tag-groove">مفحار: ' + U.esc(sideNames(rotateSides(p.groove, p.rot))) + "</span>");
      if (p.rot) tags.push('<span class="tag tag-rot">مُدوّرة ↻</span>');
      if (p.note) tags.push('<span class="tag tag-note">' + U.esc(p.note) + "</span>");
      return '<li class="cut-row" tabindex="0" data-g="' + gi + '" data-s="' + si + '" data-i="' + ii + '">'
        + '<span class="cut-no">' + (ii + 1) + "</span>"
        + '<span class="cut-main"><span class="cut-ref">لوح ' + sheetNo + " – قطعة " + (ii + 1) + "</span>"
        + '<span class="cut-name">' + U.esc(p.name) + "</span>"
        + '<span class="cut-size" dir="ltr">' + len(p.l) + "×" + len(p.w) + " " + lenUnit() + "</span></span>"
        + '<span class="cut-notes">' + tags.join("") + "</span></li>";
    }).join("");
  }

  function wasteHtml(sheet, group, an) {
    const rects = an.wasteRects || P.computeOffcuts(sheet.items, group);
    if (!rects.length) return "";
    const split = wasteSplit(sheet, group, an, minOffcut(PLAN));
    const count = an.wasteRects ? an.wasteCount : rects.length;
    const shown = rects.slice(0, 12);
    const items = shown.map(o => {
      const useful = Math.min(o.l, o.w) >= split.min - 1e-9;
      return '<li' + (useful ? ' class="is-useful"' : "") + '><b dir="ltr">' + lenDown(o.l) + "×" + lenDown(o.w) + "</b>"
        + '<span class="waste-area">' + m2(o.l * o.w) + " م² · " + (useful ? "تنفع" : "هالك") + "</span></li>";
    }).join("");
    return '<details class="waste-details"><summary>الفضلات بعد القص: ' + count + " قطعة · "
      + '<b class="waste-useful">فضلة تنفع: ' + m2(split.useful) + ' م²</b> · هالك فعلي: ' + m2(split.actual) + " م²"
      + (an.wasteRects ? "" : " (تقديرية بعد التعديل اليدوي)")
      + "</summary><ul class=\"waste-list\">" + items + "</ul>"
      + '<p class="panel-sub waste-def">الفضلة بتنفع لو أصغر ضلع فيها ' + len(split.min) + " " + lenUnit()
      + " أو أكتر (الحد من إعدادات الورشة).</p>"
      + (rects.length > shown.length ? '<p class="panel-sub">+ ' + (rects.length - shown.length) + " فضلة أصغر.</p>" : "")
      + "</details>";
  }

  // ---------------------------------------------------------------------------
  // تسلسل القص
  // ---------------------------------------------------------------------------
  function describeSide(info) {
    if (info.single) return 'قطعة «' + U.esc(info.single.name) + "» " + dims(info.single.l, info.single.w) + " " + lenUnit();
    if (info.pieceCount > 0) {
      const names = info.names.slice(0, 3).map(n => "«" + U.esc(n) + "»").join("، ");
      return info.pieceCount + " قطع (" + names + (info.pieceCount > info.names.length ? "…" : "") + ")"
        + (info.wasteCount ? " + فضلة" : "");
    }
    return "فضلة " + dims(info.l, info.w) + " " + lenUnit();
  }

  function stepParts(step) {
    const isH = step.axis === "h";
    const kind = isH ? "قص طولي" : "قص عرضي";
    const where = "على بُعد " + len(step.offset) + " " + lenUnit() + " من الحرف اللي على المسطرة.";
    const sideA = isH ? "الجزء العلوي" : "الجزء الأيمن";
    const sideB = isH ? "الجزء السفلي" : "الجزء الأيسر";
    const resultHtml = '<b>' + sideA + ":</b> " + describeSide(step.sideA)
      + '<span class="res-sep">•</span><b>' + sideB + ":</b> " + describeSide(step.sideB);
    const plain = kind + " بطول " + len(step.cutLength) + " " + lenUnit() + " — " + where + " "
      + sideA + ": " + describeSide(step.sideA).replace(/<[^>]+>/g, "") + "، "
      + sideB + ": " + describeSide(step.sideB).replace(/<[^>]+>/g, "");
    return { kind, where, resultHtml, plain };
  }

  // صياغة خطوة القص بلغة الورشة: رقم المسطرة هو البطل، والتفاصيل تحته صغيرة.
  // مفيش «بلوك» ولا «من اليمين/من أعلى» — المرجع الثابت هو الحرف اللي على المسطرة.
  function cutStepText(step) {
    const isH = step.axis === "h";
    const kind = isH ? "قص طولي" : "قص عرضي";
    const sideA = isH ? "الجزء اللي عند المسطرة (فوق)" : "الجزء اللي عند المسطرة (يمين)";
    const sideB = isH ? "الجزء اللي بعيد (تحت)" : "الجزء اللي بعيد (شمال)";
    return {
      kind,
      ruler: step.offset,
      detail: kind + " بطول " + len(step.cutLength) + " " + lenUnit() + " · حط حرف الشغل على المسطرة واضبطها على "
        + len(step.offset) + " " + lenUnit() + " — " + sideA + ": " + describeSide(step.sideA)
        + " • " + sideB + ": " + describeSide(step.sideB)
    };
  }

  // Wake Lock: الشاشة ما تنامش أثناء وضع القص، وبيتجاهل بهدوء لو مش مدعوم.
  function requestWakeLock() {
    cutModeActive = true;
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    try {
      navigator.wakeLock.request("screen").then(lock => {
        wakeLock = lock;
        lock.addEventListener("release", () => { if (wakeLock === lock) wakeLock = null; });
      }).catch(() => { /* المتصفح رفض أو مش داعم — بنكمل عادي */ });
    } catch (e) { /* تجاهل آمن */ }
  }

  function releaseWakeLock() {
    cutModeActive = false;
    try { if (wakeLock) wakeLock.release(); } catch (e) {}
    wakeLock = null;
    if (typeof document !== "undefined" && document.body) document.body.classList.remove("has-cut-bar");
  }

  function stepSvg(step, sheet, tone) {
    const b = step.block;
    const pad = Math.max(b.l, b.w) * 0.06;
    const vx = b.x - pad, vy = b.y - pad, vw = b.l + pad * 2, vh = b.w + pad * 2;
    const sw = Math.max(0.25, Math.min(b.l, b.w) * 0.025);
    let svg = '<svg viewBox="' + vx + " " + vy + " " + vw + " " + vh + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true">';
    svg += '<rect x="' + vx + '" y="' + vy + '" width="' + vw + '" height="' + vh + '" fill="#F4EDE1"/>';
    svg += '<rect x="' + b.x + '" y="' + b.y + '" width="' + b.l + '" height="' + b.w
      + '" fill="#FBF5EA" stroke="#B9A587" stroke-width="' + sw + '"/>';
    sheet.items.forEach(p => {
      if (p.x >= b.x - 1e-6 && p.y >= b.y - 1e-6 && p.x + p.l <= b.x + b.l + 1e-6 && p.y + p.w <= b.y + b.w + 1e-6) {
        svg += '<rect x="' + p.x + '" y="' + p.y + '" width="' + p.l + '" height="' + p.w
          + '" fill="' + tone(p.name) + '" stroke="#6E4323" stroke-width="' + (sw * 0.7) + '"/>';
      }
    });
    if (step.axis === "h") {
      svg += '<line x1="' + b.x + '" y1="' + step.pos + '" x2="' + (b.x + b.l) + '" y2="' + step.pos
        + '" stroke="#C0392B" stroke-width="' + (sw * 1.8) + '" stroke-linecap="round"/>';
    } else {
      svg += '<line x1="' + step.pos + '" y1="' + b.y + '" x2="' + step.pos + '" y2="' + (b.y + b.w)
        + '" stroke="#C0392B" stroke-width="' + (sw * 1.8) + '" stroke-linecap="round"/>';
    }
    svg += "</svg>";
    return svg;
  }

  function stepsHtml(sheet, gi, si, seq, tone) {
    return seq.steps.map(st => {
      const parts = stepParts(st);
      return '<li class="step-card" tabindex="0" role="button" data-g="' + gi + '" data-s="' + si
        + '" data-step="' + st.no + '" aria-label="خطوة ' + st.no + ": " + U.esc(parts.plain) + '">'
        + '<span class="step-no">' + st.no + "</span>"
        + '<span class="step-svg">' + stepSvg(st, sheet, tone) + "</span>"
        + '<span class="step-body">'
        + '<span class="step-title"><span class="step-kind kind-' + st.kind + '">' + parts.kind + "</span>"
        + '<span class="step-len">طول القص: <b>' + len(st.cutLength) + " " + lenUnit() + "</b></span></span>"
        + '<span class="step-where">' + parts.where + "</span>"
        + '<span class="step-result">' + parts.resultHtml + "</span>"
        + "</span></li>";
    }).join("");
  }

  function sequencePanelHtml(sheet, gi, si, tone) {
    const seq = P.sequenceForSheet(sheet);
    if (!seq) {
      return '<section class="sheet-panel seq-panel">'
        + '<div class="panel-head"><h4>' + icon("calc") + 'تسلسل القص</h4></div>'
        + '<div class="seq-unavailable"><strong>تسلسل القص مش متاح دلوقتي</strong>'
        + "الترتيب اتعدل يدويًا، فمفيش ترتيب قصات مضمون للوح ده. ارجع للتوزيع الآلي لو عايز تسلسل قص خطوة بخطوة."
        + '<br><button type="button" class="btn btn-soft btn-sm" data-action="back-auto">' + icon("refresh") + "رجّع التوزيع الآلي</button></div>"
        + "</section>";
    }
    return '<section class="sheet-panel seq-panel">'
      + '<div class="panel-head"><h4>' + icon("calc") + 'تسلسل القص</h4>'
      + '<span class="panel-sub">اضغط على أي خطوة تشوف خط القص على اللوح</span></div>'
      + '<div class="seq-stats">'
      + '<span class="pill">عدد القصات: <b>' + seq.cutCount + "</b></span>"
      + '<span class="pill">طولي: <b>' + seq.lengthCuts + "</b></span>"
      + '<span class="pill">عرضي: <b>' + seq.widthCuts + "</b></span>"
      + '<span class="pill pill-amber">إجمالي طول القص: <b>' + len(seq.totalCutLength) + " " + lenUnit() + "</b></span>"
      + "</div>"
      + '<ol class="steps-list">' + stepsHtml(sheet, gi, si, seq, tone) + "</ol></section>";
  }

  // ---------------------------------------------------------------------------
  // شرح النتيجة: ليه اللوح الأخير استغلاله قليل + اقتراح تعديل صغير يوفّر لوح
  // ---------------------------------------------------------------------------
  function sheetWhyLine(sheet, use) {
    if (use >= 55 || !sheet.items.length) return "";
    const byKey = new Map();
    sheet.items.forEach(p => {
      const key = p.name + "\u0000" + p.l + "\u0000" + p.w;
      if (!byKey.has(key)) byKey.set(key, { name: p.name, l: p.l, w: p.w, n: 0 });
      byKey.get(key).n++;
    });
    const parts = [...byKey.values()].slice(0, 3).map(x =>
      "«" + U.esc(x.name) + "» " + dims(x.l, x.w) + (x.n > 1 ? " ×" + x.n : ""));
    const more = byKey.size > 3 ? " وغيرها" : "";
    return '<p class="sheet-why">' + icon("alert") + "<span>استغلال اللوح ده " + use.toFixed(1)
      + "% بس، عشان فيه " + parts.join("، ") + more + ". لو مش محتاج القطع دي على اللوح لوحدها، جرّب تعدّل المقاسات أو الترتيب.</span></p>";
  }

  // لو آخر لوح فيه قطعة واحدة، بندور على فضلة في الألواح السابقة تكفيها بعد
  // تصغير بسيط (≤ 10 سم) — اقتراح بس، من غير أي تطبيق تلقائي.
  function sheetSavingSuggestion(plan) {
    let sheetNo = 0, best = null;
    plan.groups.forEach(g => {
      const groupStart = sheetNo + 1;
      g.sheets.forEach((sh, si) => {
        sheetNo++;
        if (si !== g.sheets.length - 1 || g.sheets.length < 2 || sh.items.length !== 1) return;
        const piece = sh.items[0];
        for (let pi = 0; pi < si; pi++) {
          const an = P.analyzeSheet(g.sheets[pi], g);
          const rects = an.wasteRects || P.computeOffcuts(g.sheets[pi].items, g);
          rects.forEach(r => {
            if (piece.l <= r.l + 1e-6 && piece.w <= r.w + 1e-6) return;
            const needs = [];
            if (piece.l > r.l + 1e-6) needs.push({ dim: "l", cut: piece.l - r.l, size: Math.floor(r.l * 2) / 2 });
            if (piece.w > r.w + 1e-6) needs.push({ dim: "w", cut: piece.w - r.w, size: Math.floor(r.w * 2) / 2 });
            const pick = needs.filter(x => x.cut > 0 && x.cut <= 10).sort((a, b) => a.cut - b.cut)[0];
            if (!pick) return;
            const cand = {
              name: piece.name, l: piece.l, w: piece.w,
              newL: pick.dim === "l" ? pick.size : piece.l,
              newW: pick.dim === "w" ? pick.size : piece.w,
              reduction: pick.cut, sheetNo, targetSheet: groupStart + pi
            };
            if (!best || cand.reduction < best.reduction) best = cand;
          });
        }
      });
    });
    return best;
  }

  function suggestionHtml(plan) {
    const sug = sheetSavingSuggestion(plan);
    if (!sug) return "";
    return '<p class="summary-suggest">' + icon("tag") + "<span>اقتراح: لو قصّيت «" + U.esc(sug.name) + "» من "
      + dims(sug.l, sug.w) + " لـ " + dims(sug.newL, sug.newW) + " (" + len(sug.reduction) + " " + lenUnit()
      + " أقل)، ممكن تستغنى عن اللوح " + sug.sheetNo + " وتستخدم مكانه فضلة اللوح " + sug.targetSheet
      + ". ده اقتراح بس ومش هيتطبق لوحده.</span></p>";
  }

  // ---------------------------------------------------------------------------
  // بطاقة اللوح
  // ---------------------------------------------------------------------------
  function sheetCardHtml(sheet, gi, si, sheetNo, group, tone, showGroupName, opts) {
    opts = opts || {};
    const { sheetL, sheetW, trim, usableL, usableW, price } = group;
    const an = sheetAnalysis(sheet, group);
    const split = wasteSplit(sheet, group, an, minOffcut(PLAN));
    const seq = P.sequenceForSheet(sheet);
    const use = usableL * usableW > 0 ? Math.min(100, an.pieceArea / (usableL * usableW) * 100) : 0;
    const useClass = use >= 78 ? "pill-green" : use >= 55 ? "pill-amber" : "";
    const key = gi + "-" + si;
    const collapsed = collapsedSheets.has(key);
    const twinCount = opts.twinCount || 1;
    let html = '<article class="sheet-card' + (collapsed ? " is-collapsed" : "") + '" id="sheet-' + sheetNo + '" data-g="' + gi + '" data-s="' + si + '">';
    html += '<div class="sheet-head"><div class="sheet-title"><h3>لوح ' + sheetNo
      + (showGroupName ? " — " + U.esc(group.name) : "") + "</h3>"
      + '<div class="sheet-chips">'
      + '<span class="pill">' + sheet.items.length + " " + piecesWord(sheet.items.length) + "</span>"
      + '<span class="pill ' + useClass + '">استغلال ' + use.toFixed(1) + "%</span>"
      + (twinCount > 1 ? '<span class="pill pill-dup">اللوح ده ×' + twinCount + "</span>" : "")
      + (split.useful > 0 ? '<span class="pill pill-green">فضلة تنفع: ' + m2(split.useful) + ' م²</span>' : "")
      + (seq ? '<span class="pill">' + seq.cutCount + " قصة</span>"
        : '<span class="pill pill-amber">تسلسل القص غير متاح</span>')
      + '<span class="pill">' + dims(sheetL, sheetW) + " " + lenUnit() + "</span>"
      + "</div></div>"
      + '<div class="sheet-actions no-print">'
      + (seq ? '<button type="button" class="btn btn-soft btn-sm" data-sheet-action="play">' + icon("calc") + "وضع القص</button>" : "")
      + '<button type="button" class="btn btn-soft btn-sm" data-sheet-action="zoom">' + icon("zoom") + "تكبير</button>"
      + '<button type="button" class="btn btn-quiet btn-sm" data-sheet-action="collapse" aria-expanded="'
      + (collapsed ? "false" : "true") + '" aria-controls="sheet-body-' + sheetNo + '">'
      + '<svg class="icon sheet-caret" aria-hidden="true"><use href="#i-chevron"/></svg><span>' + (collapsed ? "افتح" : "طيّ") + "</span></button>"
      + "</div></div>";

    html += '<div class="sheet-body" id="sheet-body-' + sheetNo + '"' + (collapsed ? " hidden" : "") + ">";

    html += sheetWhyLine(sheet, use);

    if (seq) {
      html += '<div class="cut-player" data-g="' + gi + '" data-s="' + si + '" hidden>'
        + '<div class="cut-player-main">'
        + '<div class="cut-ruler" aria-live="polite"><span class="cut-ruler-label">اضبط المسطرة</span>'
        + '<b class="cut-ruler-value"><span class="cut-ruler-num">—</span><small>سم</small></b></div>'
        + '<div class="cut-player-info"><span class="pill pill-wood">وضع القص</span>'
        + '<strong class="cut-player-title"></strong><span class="cut-player-desc"></span></div>'
        + "</div>"
        + '<div class="cut-bar">'
        + '<div class="cut-progress">'
        + '<div class="cut-progress-head"><span class="cut-progress-text"></span><span class="cut-progress-kind"></span></div>'
        + '<div class="cut-progress-track" role="progressbar" aria-label="تقدم وضع القص" aria-valuemin="1"><i></i></div>'
        + "</div>"
        + '<div class="cut-player-actions">'
        + '<button type="button" class="btn btn-cut-nav" data-cut-nav="prev">السابق</button>'
        + '<button type="button" class="btn btn-cut-next" data-cut-nav="next">التالي</button>'
        + '<button type="button" class="btn btn-quiet btn-cut-exit" data-cut-nav="exit">إنهاء</button>'
        + "</div></div></div>";
    }

    html += boardHtml(sheet, gi, si, group, tone, sheetNo);

    const legend = '<div class="sheet-legend">'
      + '<span class="lg"><i class="sw sw-piece"></i>قطعة موزعة</span>'
      + '<span class="lg"><i class="sw sw-edge"></i>شريط حرف</span>'
      + '<span class="lg"><i class="sw sw-groove"></i>مفحار ظهر</span>'
      + '<span class="lg"><i class="sw sw-offcut"></i>فضلة</span>'
      + (trim ? '<span class="lg"><i class="sw sw-usable"></i>المساحة الصافية</span>' : "")
      + "</div>";
    html += legend;

    html += '<div class="sheet-details">'
      + '<section class="sheet-panel cut-panel"><div class="panel-head"><h4>' + icon("tag") + "قطع اللوح</h4>"
      + '<span class="panel-sub">مرّر أو اضغط على أي قطعة تتعلّم على اللوح</span></div>'
      + '<ol class="cut-rows">' + cutListRowsHtml(sheet, gi, si, sheetNo) + "</ol>"
      + wasteHtml(sheet, group, an)
      + "</section>"
      + sequencePanelHtml(sheet, gi, si, tone)
      + "</div></div></article>";
    return html;
  }

  // ---------------------------------------------------------------------------
  // الملخص العام
  // ---------------------------------------------------------------------------
  function totals(plan) {
    let totalSheets = 0, placed = 0, totalArea = 0, totalFullArea = 0;
    let usefulOffcut = 0, actualWaste = 0;
    const minOff = minOffcut(plan);
    plan.groups.forEach(g => {
      totalSheets += g.sheets.length;
      placed += g.sheets.reduce((s, sh) => s + sh.items.length, 0);
      const a = g.sheets.reduce((s, sh) => s + sh.items.reduce((x, p) => x + p.l * p.w, 0), 0);
      totalArea += a;
      totalFullArea += g.sheets.length * g.sheetL * g.sheetW;
      g.sheets.forEach(sh => {
        const split = wasteSplit(sh, g, sheetAnalysis(sh, g), minOff);
        usefulOffcut += split.useful;
        actualWaste += split.actual;
      });
    });
    const required = plan.rows.reduce((s, r) => s + r.n, 0);
    const unplaced = plan.groups.reduce((s, g) => s + (g.tooBig ? g.tooBig.length : 0), 0);
    const waste = U.wasteMetrics(totalArea, totalFullArea, usefulOffcut, actualWaste);
    const priced = plan.groups.filter(g => g.price !== null);
    const ownPriced = priced.filter(g => g.priceIsOverride);
    const cost = priced.reduce((s, g) => s + g.sheets.length * g.price, 0);
    const emByType = U.edgeMetersByType ? U.edgeMetersByType(plan.rows) : { total: U.edgeMeters(plan.rows), body: 0, door: 0, other: 0 };
    const em = emByType.total;
    const grooveCount = plan.rows.filter(r => r.groove).reduce((s, r) => s + r.n, 0);
    return { totalSheets, placed, required, unplaced, totalArea, totalFullArea, waste, priced, ownPriced, cost, em, emByType, grooveCount, usefulOffcut, actualWaste, minOffcut: minOff };
  }

  function edgeBreakdownText(t, plan) {
    const eb = t.emByType || { body: 0, door: 0, other: 0 };
    const ws = plan.workshop || {};
    const parts = [];
    if (eb.body > 0) parts.push((ws.bodyEdgeLabel || "شريط بدن") + ": " + eb.body.toFixed(2) + " م");
    if (eb.door > 0) parts.push((ws.doorEdgeLabel || "شريط ضلف") + ": " + eb.door.toFixed(2) + " م");
    if (eb.other > 0 && parts.length) parts.push("عام: " + eb.other.toFixed(2) + " م");
    return parts.length ? parts.join(" · ") : "مجموع أطوال الحروف المشرّطة";
  }

  function accessoriesItemsList(acc) {
    if (!acc) return [];
    const items = [];
    if (acc.hinges > 0) items.push(["مفصلات عادية", acc.hinges + " مفصلة"]);
    if (acc.cornerHinges > 0) items.push(["مفصلات زاوية 165°", acc.cornerHinges + " مفصلة"]);
    if (acc.bifoldHinges > 0) items.push(["مفصلات بي-فولد (زاوية مزدوجة)", acc.bifoldHinges + " مفصلة"]);
    if (acc.flipStays > 0) items.push(["طقم باكم / قلاب علوي", acc.flipStays + " طقم"]);
    if (acc.slidingSets > 0) items.push(["طقم مجاري جرار", acc.slidingSets + " طقم"]);
    Object.keys(acc.runnersByDepth || {}).sort((a, b) => +a - +b).forEach(depth => {
      const cnt = acc.runnersByDepth[depth];
      if (cnt > 0) items.push(["طقم مجرى درج مقاس " + depth + " سم", cnt + " طقم"]);
    });
    if (acc.legs > 0) items.push(["أرجل مطبخ / علب", acc.legs + " رجل"]);
    if (acc.handles > 0) items.push(["مقابض (ضلف وأدراج)", acc.handles + " مقبض"]);
    if (acc.shelfPins > 0) items.push(["دعامات أرفف (خوابير)", acc.shelfPins + " دعامة"]);
    if (acc.rods > 0) items.push(["مواسير شماعة دولاب", acc.rods + " ماسورة"]);
    if (acc.sinkProtectorCm > 0) items.push(["شريط حماية حوض ألومنيوم", fmt(acc.sinkProtectorCm) + " سم"]);
    return items;
  }

  function unitsReportHtml(plan, t) {
    const units = plan.units || [];
    const hasUnits = units.length > 0;
    const accItems = plan.showAccessories ? accessoriesItemsList(plan.accessories) : [];
    if (!hasUnits && !accItems.length) return "";

    const matRows = plan.groups.map(g => {
      const area = g.sheets.reduce((s, sh) => s + sh.items.reduce((a, p) => a + p.l * p.w, 0), 0);
      return "<tr><td><b>" + U.esc(g.name) + "</b>"
        + (g.priceIsOverride ? ' <span class="pill pill-amber pill-xs">سعر خاص</span>' : "") + "</td>"
        + "<td dir=\"ltr\">" + len(g.sheetL) + "×" + len(g.sheetW) + " " + lenUnit() + "</td>"
        + "<td><b>" + g.sheets.length + "</b> لوح</td><td>" + m2(area) + " م²</td><td>"
        + (g.price !== null ? (g.sheets.length * g.price).toLocaleString("ar-EG-u-nu-latn") + " جنيه" : "—") + "</td></tr>";
    }).join("");

    const UE = root.Herfa && root.Herfa.unitsEngine;
    const unitsList = units.map((u, idx) => {
      const label = UE && UE.UNIT_CATALOG[u.type] ? UE.UNIT_CATALOG[u.type].short : u.type;
      const dTxt = u.type === "corner_l" ? len(u.w) + "×" + len(u.wLeft) + "×" + len(u.h) : len(u.w) + "×" + len(u.h) + "×" + len(u.d);
      return '<li><span class="unit-badge">ع' + (idx + 1) + "</span><b>" + U.esc(u.name) + "</b>"
        + '<span class="muted">(' + U.esc(label) + ")</span>"
        + '<span dir="ltr">' + dTxt + " " + lenUnit() + "</span>"
        + (u.qty > 1 ? '<span class="pill pill-amber">×' + u.qty + "</span>" : "") + "</li>";
    }).join("");

    const accHtml = accItems.length
      ? '<div class="rep-col"><h4>الإكسسوارات والخردوات المطلوبة</h4><ul class="acc-list">'
        + accItems.map(([k, v]) => "<li><span>" + U.esc(k) + "</span><b>" + U.esc(v) + "</b></li>").join("")
        + "</ul></div>"
      : "";

    return '<section class="card units-report-card">'
      + '<div class="summary-top"><div class="summary-title"><h3>ملخص الخامات والوحدات والإكسسوارات</h3>'
      + '<div class="summary-badges">'
      + (hasUnits ? '<span class="pill pill-wood">' + units.length + " وحدة</span>" : "")
      + (t.em > 0 ? '<span class="pill pill-amber">شريط حرف: ' + t.em.toFixed(2) + " م</span>" : "")
      + "</div></div></div>"
      + '<div class="rep-grid">'
      + '<div class="rep-col"><h4>ألواح الخشب المطلوبة</h4><div class="table-scroll"><table class="data-table rep-table"><thead><tr><th>الخامة</th><th>مقاس اللوح</th><th>العدد</th><th>صافي القطع</th><th>التكلفة</th></tr></thead><tbody>'
      + matRows + "</tbody></table></div>"
      + (unitsList ? '<h4 class="rep-subhead">الوحدات في الشغلانة</h4><ul class="rep-units-list">' + unitsList + "</ul>" : "")
      + "</div>"
      + accHtml
      + "</div></section>";
  }

  function summaryHtml(plan, t, sheetCount) {
    const dirNames = { auto: "تلقائي", length: "الطول", width: "العرض" };
    const costKnown = t.priced.length === plan.groups.length;
    let costSub = "أسعار بعض الخامات غير محددة";
    if (costKnown) {
      if (!t.ownPriced.length) costSub = "بسعر عام واحد لكل الخامات";
      else if (t.ownPriced.length === plan.groups.length) costSub = "بأسعار خاصة لكل خامة";
      else costSub = "بسعر عام + أسعار خاصة لـ " + t.ownPriced.length + " خامة";
    }
    const priceFmt = n => n.toLocaleString("ar-EG-u-nu-latn");
    const change = plan.materialChange;
    const isChangedGroup = g => !!change && (change.scope === "one"
      ? change.material === g.name
      : (change.materials || []).includes(g.name));
    const materialCostList = t.priced.length
      ? '<ul class="mc-list" aria-label="سعر كل خامة">'
        + t.priced.map(g => '<li class="mc-item' + (isChangedGroup(g) ? " mc-item-changed" : "") + '">'
          + '<span class="mc-name">' + U.esc(g.name) + "</span>"
          + '<span class="mc-price">' + priceFmt(g.price) + " جنيه/لوح</span>"
          + '<span class="mc-src ' + (g.priceIsOverride ? "is-own" : "is-global") + '">'
          + (g.priceIsOverride ? "سعر خاص بالخامة" : "السعر العام") + "</span>"
          + (isChangedGroup(g) ? '<span class="mc-now">اتغير دلوقتي</span>' : "")
          + "</li>").join("")
        + "</ul>"
      : "";
    const changeNote = change
      ? '<span class="kpi-sub kpi-change-note">آخر تغيير: ' + U.esc(change.fields.join(" + ")) + " ← "
        + U.esc(change.values.join(" / ")) + " · " + (change.scope === "one" ? "على «" + U.esc(change.material) + "» بس" : "على كل الخامات") + "</span>"
      : "";
    const costHtml = t.priced.length
      ? '<div class="kpi kpi-cost' + (costKnown ? "" : " kpi-amber") + '"><span class="kpi-label">تكلفة الألواح</span>'
        + '<span class="kpi-value">' + t.cost.toLocaleString("ar-EG-u-nu-latn") + ' <small>جنيه</small></span>'
        + '<span class="kpi-sub">' + costSub + "</span>" + materialCostList + changeNote + "</div>"
      : '<div class="kpi kpi-cost"><span class="kpi-label">تكلفة الألواح</span><span class="kpi-value">—</span>'
        + '<span class="kpi-sub">حدد سعر اللوح في الإعدادات (اختياري)</span></div>';
    const wm = t.waste;
    const unplacedKpi = t.unplaced
      ? '<div class="kpi kpi-alert"><span class="kpi-label">قطع لم تتوزع</span><span class="kpi-value">' + t.unplaced
        + ' <small>' + piecesWord(t.unplaced) + '</small></span><span class="kpi-sub">أكبر من اللوح أو اتجاه العرق مانعها — التفاصيل تحت</span></div>'
      : '<div class="kpi kpi-good"><span class="kpi-label">القطع الموزعة</span><span class="kpi-value">'
        + iso(t.placed + " / " + t.required) + ' <small>' + piecesWord(t.required) + '</small></span><span class="kpi-sub">كل القطع المطلوبة اتوزعت</span></div>';

    const jumps = [];
    let n = 0;
    plan.groups.forEach((g, gi) => g.sheets.forEach((sh, si) => {
      n++;
      const showName = plan.groups.length > 1 ? " · " + U.esc(g.name) : "";
      jumps.push('<a class="jump" href="#sheet-' + n + '">لوح ' + n + showName
        + ' <span class="muted">(' + sh.items.length + " قطع)</span></a>");
    }));

    const sheetsKpi = '<div class="kpi kpi-amber"><span class="kpi-label">عدد الألواح</span><span class="kpi-value">' + t.totalSheets
      + ' <small>لوح</small></span><span class="kpi-sub">إجمالي كل الخامات</span></div>';
    const edgeKpi = '<div class="kpi"><span class="kpi-label">شريط الحرف المطلوب</span><span class="kpi-value">' + t.em.toFixed(2)
      + ' <small>متر</small></span><span class="kpi-sub">'
      + (t.em > 0 ? U.esc(edgeBreakdownText(t, plan)) : "مفيش شريط حرف مطلوب") + "</span></div>";
    const useKpi = '<div class="kpi kpi-good"><span class="kpi-label">استغلال مساحة الألواح</span><span class="kpi-value">' + wm.utilizationPct.toFixed(1)
      + '%</span><span class="kpi-sub">مساحة القطع ' + m2(t.totalArea) + " م² من " + m2(t.totalFullArea) + " م²</span></div>";
    const wasteKpi = '<div class="kpi"><span class="kpi-label">الهالك الفعلي</span><span class="kpi-value">' + m2(t.actualWaste)
      + ' <small>م² هالك فعلي</small></span>'
      + '<div class="kpi-meter" aria-hidden="true"><i class="meter-useful" style="width:' + Math.min(100, t.usefulOffcut / Math.max(1, t.totalFullArea) * 100).toFixed(1) + '%"></i>'
      + '<i class="meter-waste" style="width:' + Math.min(100, t.actualWaste / Math.max(1, t.totalFullArea) * 100).toFixed(1) + '%"></i></div>'
      + '<span class="kpi-sub">' + wm.actualWastePctDisplay.toFixed(1) + '% من مساحة الألواح (الهالك ÷ المساحة) · فضلة تنفع ' + m2(t.usefulOffcut)
      + ' م² · باقي كلي ' + wm.displayRemainingM2.toFixed(2) + ' م² (' + wm.remainingPct.toFixed(1)
      + '%) · الفضلة تنفع لو أصغر ضلع فيها ' + len(t.minOffcut) + " " + lenUnit() + " أو أكتر</span></div>";
    const grooveKpi = t.grooveCount > 0
      ? '<div class="kpi"><span class="kpi-label">مفحار الظهر</span><span class="kpi-value">' + t.grooveCount
        + ' <small>قطعة</small></span><span class="kpi-sub">بعد ' + len(plan.grooveDist) + " " + lenUnit() + " من الحرف · تخانة "
        + fmt(plan.grooveThick * 10) + " مم</span></div>"
      : "";

    const moreHtml = '<div class="summary-more-body">'
      + '<div class="kpi-grid">' + unplacedKpi + useKpi + wasteKpi + grooveKpi + "</div>"
      + '<div class="summary-meta">'
      + '<span class="meta-item"><b>اللوح العام:</b> ' + iso(len(plan.sheetL) + "×" + len(plan.sheetW) + " " + lenUnit() + "") + "</span>"
      + '<span class="meta-item"><b>الصافي بعد التنظيف:</b> ' + iso(len(plan.usableL) + "×" + len(plan.usableW) + " " + lenUnit() + "") + "</span>"
      + '<span class="meta-item"><b>سمك الشفرة:</b> ' + fmt(plan.kerf * 10) + " مم</span>"
      + '<span class="meta-item"><b>التنظيف:</b> ' + len(plan.trim) + " " + lenUnit() + " من كل حرف</span>"
      + '<span class="meta-item"><b>اتجاه التقطيع العام:</b> ' + dirNames[plan.direction] + "</span>"
      + "</div>"
      + (jumps.length ? '<div class="sheet-jumps"><span class="jump-label">روح للوح:</span>' + jumps.join("") + "</div>" : "")
      + suggestionHtml(plan)
      + '<p class="summary-opt-note">' + icon("alert")
      + "<span>النتيجة دي أحسن حاجة لقاها البرنامج من محاولات كتير، مش مضمونة إنها الأمثل رياضيًا. راجع اتجاه العرق قبل التقطيع.</span></p>"
      + "</div>";

    return '<section class="card summary-card">'
      + '<div class="summary-top"><div class="summary-title"><h3>ملخص الخطة</h3>'
      + '<div class="summary-badges">'
      + '<span class="pill pill-wood">' + t.totalSheets + " لوح</span>"
      + '<span class="pill">' + plan.groups.length + (plan.groups.length > 1 ? " خامات" : " خامة") + "</span>"
      + (plan.manual ? '<span class="pill pill-amber">تعديل يدوي</span>' : "")
      + "</div></div></div>"
      + '<div class="kpi-grid kpi-grid-top">' + sheetsKpi + costHtml + edgeKpi + "</div>"
      + '<details class="summary-more"><summary>تفاصيل أكتر</summary>' + moreHtml + "</details>"
      + "</section>";
  }

  function unplacedHtml(plan) {
    const items = [];
    plan.groups.forEach(g => (g.tooBig || []).forEach(p => items.push({ g: g.name, p })));
    if (!items.length) return "";
    const multi = plan.groups.length > 1;
    return '<div class="unplaced-box"><h4>' + icon("alert") + "قطع مش هتتوزع على الألواح (" + items.length + ")</h4>"
      + '<div class="unplaced-list">' + items.map(({ g, p }) =>
        '<span class="unplaced-item"><b>' + U.esc(p.name) + '</b><span dir="ltr">' + len(p.l) + "×" + len(p.w) + " " + lenUnit() + "</span>"
        + (multi ? "<span>خامة: " + U.esc(g) + "</span>" : "")
        + (p.reason ? "<span>— " + U.esc(p.reason) + "</span>" : "") + "</span>").join("")
      + "</div></div>";
  }

  // ---------------------------------------------------------------------------
  // الرسم الرئيسي
  // ---------------------------------------------------------------------------
  function renderPlan(plan) {
    if (plan !== undefined) PLAN = plan;
    if (!PLAN) return;
    if (!Array.isArray(PLAN.history)) PLAN.history = [];
    const root = $("resultContent");
    const tone = makeTone();
    const multi = PLAN.groups.length > 1;
    if (window.Herfa && window.Herfa.manualEdit) window.Herfa.manualEdit.hidePieceActions();
    releaseWakeLock();
    activeStep = null;
    const t = totals(PLAN);

    let html = summaryHtml(PLAN, t, t.totalSheets);
    html += unitsReportHtml(PLAN, t);

    if (PLAN.manual) {
      html += '<div class="notice notice-info manual-banner no-print"><span>' + icon("alert") + "</span>"
        + '<div class="notice-body"><strong>الترتيب الحالي متعدّل يدويًا بعد الحساب.</strong> '
        + "تسلسل القص مش متاح للوحات اللي اتعدلت. الترتيب اليدوي بيتحفظ مع الشغلانة."
        + '<div class="notice-actions">'
        + '<button type="button" class="btn btn-soft btn-sm" data-action="back-auto">' + icon("refresh") + "رجّع التوزيع الآلي</button>"
        + '<button type="button" class="btn btn-soft btn-sm" data-action="undo-manual"' + (PLAN.history.length ? "" : " disabled") + ">"
        + icon("undo") + "تراجع عن آخر خطوة</button>"
        + "</div></div></div>";
    }

    html += unplacedHtml(PLAN);

    let sheetNo = 0;
    PLAN.groups.forEach((g, gi) => {
      const placed = g.sheets.reduce((s, sh) => s + sh.items.length, 0);
      const area = g.sheets.reduce((s, sh) => s + sh.items.reduce((a, p) => a + p.l * p.w, 0), 0);
      html += '<section class="group-block" data-group="' + gi + '">';
      if (multi) {
        html += '<div class="group-head"><div class="group-title"><h3>خامة: ' + U.esc(g.name) + "</h3>"
          + '<div class="group-meta">'
          + '<span class="pill pill-wood">' + g.sheets.length + " لوح</span>"
          + '<span class="pill">' + dims(g.sheetL, g.sheetW) + " " + lenUnit() + "</span>"
          + '<span class="pill">' + placed + " قطعة</span>"
          + '<span class="pill">' + m2(area) + " م²</span>"
          + (g.price !== null ? '<span class="pill pill-amber">' + (g.priceIsOverride ? "سعر خاص: " : "سعر عام: ") + g.price.toLocaleString("ar-EG-u-nu-latn") + " جنيه/لوح</span>" : "")
          + "</div></div></div>";
      }
      let run = null;
      const flushRun = () => {
        if (!run) return;
        const first = run.items[0];
        html += sheetCardHtml(first.sheet, gi, first.si, first.sheetNo, g, tone, multi, { twinCount: run.items.length });
        if (run.items.length > 1) {
          const openKey = gi + "-" + first.sheetNo;
          html += '<details class="sheet-clones" data-clone-of="' + openKey + '"'
            + (openCloneGroups.has(openKey) ? " open" : "") + ">"
            + '<summary>' + icon("copy") + "عرض الألواح المطابقة (" + (run.items.length - 1) + ")</summary>"
            + '<div class="sheet-clones-body">'
            + run.items.slice(1).map(it => sheetCardHtml(it.sheet, gi, it.si, it.sheetNo, g, tone, multi)).join("")
            + "</div></details>";
        }
        run = null;
      };
      g.sheets.forEach((sheet, si) => {
        sheetNo++;
        const sig = sheetSignature(sheet);
        if (run && run.sig === sig) run.items.push({ sheet, si, sheetNo });
        else { flushRun(); run = { sig, items: [{ sheet, si, sheetNo }] }; }
      });
      flushRun();
      if (!g.sheets.length && g.tooBig && g.tooBig.length) {
        html += '<p class="group-note">مفيش ألواح مستخدمة لهذه الخامة — كل قطعها مش داخلة على مقاس اللوح.</p>';
      }
      html += "</section>";
    });

    html += '<div class="group-note result-hint">'
      + "الخط البرتقالي على حرف القطعة = شريط حرف، والخط الغامق المتقطع = مفحار الظهر، والمربع المتقطع = فضلة مستطيلة. "
      + "تقدر تمسك أي قطعة بالماوس أو اللمس وتنقلها، أو تدوس عليها لإظهار أدوات اللف ونقلها للوح جديد والتراجع، "
      + "أو تدوس مرتين على الكمبيوتر عشان تلفها. راجع اتجاه عرق الخشب قبل التقطيع لو الاتجاه يفرق في الشغلانة.</div>";

    root.innerHTML = html;
    if (mobileCut) {
      if (!renderMobileCut()) stopMobileCut({ clearSession: true });
      else requestWakeLock();
    }
  }

  // ---------------------------------------------------------------------------
  // وضع القص: إظهار خط القص على اللوح خطوة بخطوة
  // ---------------------------------------------------------------------------
  function clearCutGuide(card) {
    const scope = card || $("resultContent");
    if (!scope) return;
    scope.querySelectorAll(".cut-guide").forEach(el => el.remove());
    scope.querySelectorAll(".step-card.step-active").forEach(el => el.classList.remove("step-active"));
  }

  function appendCutGuide(sheetEl, group, step) {
    if (!sheetEl) return;
    const guide = document.createElement("div");
    guide.className = "cut-guide";
    const line = document.createElement("i");
    line.className = "cut-line cut-line-" + (step.axis === "h" ? "h" : "v");
    const { sheetL, sheetW, trim } = group;
    if (step.axis === "h") {
      line.style.top = ((trim + step.pos) / sheetW * 100) + "%";
      line.style.right = ((trim + step.block.x) / sheetL * 100) + "%";
      line.style.width = (step.block.l / sheetL * 100) + "%";
    } else {
      line.style.top = ((trim + step.block.y) / sheetW * 100) + "%";
      line.style.height = (step.block.w / sheetW * 100) + "%";
      line.style.right = ((trim + step.pos) / sheetL * 100) + "%";
    }
    guide.appendChild(line);
    sheetEl.appendChild(guide);
  }

  function showCutStep(gi, si, no, opts) {
    opts = opts || {};
    if (!PLAN) return;
    const group = PLAN.groups[gi];
    const sheet = group && group.sheets[si];
    const seq = sheet && P.sequenceForSheet(sheet);
    if (!seq) return;
    const noClamped = Math.max(1, Math.min(seq.steps.length, no));
    const step = seq.steps[noClamped - 1];
    const card = document.querySelector('.sheet-card[data-g="' + gi + '"][data-s="' + si + '"]');
    if (!card) return;
    clearCutGuide();
    activeStep = { g: gi, s: si, no: noClamped };

    const sheetEl = card.querySelector(".sheet");
    appendCutGuide(sheetEl, group, step);
    const activeCard = card.querySelector('.step-card[data-step="' + noClamped + '"]');
    if (activeCard) activeCard.classList.add("step-active");

    const player = card.querySelector(".cut-player");
    if (player) {
      player.hidden = false;
      player.dataset.step = String(noClamped);
      const wt = cutStepText(step);
      const rulerNum = player.querySelector(".cut-ruler-num");
      if (rulerNum) rulerNum.textContent = len(wt.ruler);
      const title = player.querySelector(".cut-player-title");
      if (title) title.textContent = wt.kind;
      const desc = player.querySelector(".cut-player-desc");
      if (desc) desc.textContent = wt.detail;
      const progressText = player.querySelector(".cut-progress-text");
      if (progressText) progressText.textContent = "خطوة " + noClamped + " من " + seq.steps.length;
      const progressKind = player.querySelector(".cut-progress-kind");
      if (progressKind) progressKind.textContent = wt.kind;
      const track = player.querySelector(".cut-progress-track");
      const fill = track && track.querySelector("i");
      if (fill) fill.style.width = (noClamped / seq.steps.length * 100) + "%";
      if (track) {
        track.setAttribute("aria-valuemax", String(seq.steps.length));
        track.setAttribute("aria-valuenow", String(noClamped));
        track.setAttribute("aria-valuetext", "خطوة " + noClamped + " من " + seq.steps.length);
      }
      const prev = player.querySelector('[data-cut-nav="prev"]');
      const next = player.querySelector('[data-cut-nav="next"]');
      if (prev) prev.disabled = noClamped <= 1;
      if (next) next.disabled = noClamped >= seq.steps.length;
    }
    if (opts.scrollBoard) {
      // على الموبايل الأولوية للمسطرة والتفاصيل — اللوح تحت وكبير
      const narrow = typeof window !== "undefined" && window.innerWidth <= 760;
      const target = narrow && player ? player : card.querySelector(".board");
      if (target && target.scrollIntoView) target.scrollIntoView({ block: narrow ? "start" : "center", behavior: "smooth" });
    } else if (opts.scrollStep && activeCard && activeCard.scrollIntoView) {
      activeCard.scrollIntoView({ block: "nearest" });
    }
  }

  function exitPlay(card) {
    if (!card) return;
    const player = card.querySelector(".cut-player");
    if (player) { player.hidden = true; delete player.dataset.step; }
    card.classList.remove("cut-mode");
    clearCutGuide(card);
    activeStep = null;
    releaseWakeLock();
  }

  function setSheetCollapsed(card, collapsed) {
    if (!card) return;
    const key = card.dataset.g + "-" + card.dataset.s;
    if (collapsed) collapsedSheets.add(key); else collapsedSheets.delete(key);
    card.classList.toggle("is-collapsed", !!collapsed);
    const body = card.querySelector(".sheet-body");
    if (body) body.hidden = !!collapsed;
    const btn = card.querySelector('[data-sheet-action="collapse"]');
    if (btn) {
      btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
      const span = btn.querySelector("span");
      if (span) span.textContent = collapsed ? "افتح" : "طيّ";
    }
  }

  // أي تشغيل لوح (قص/تكبير/خطوة) بيفتح اللوح المطوي والألواح المطابقة المقفولة
  function revealSheet(card) {
    if (!card) return;
    const clones = card.closest("details.sheet-clones");
    if (clones) clones.open = true;
    setSheetCollapsed(card, false);
  }

  function playSheet(gi, si) {
    const card = document.querySelector('.sheet-card[data-g="' + gi + '"][data-s="' + si + '"]');
    if (!card) return;
    revealSheet(card);
    document.querySelectorAll(".sheet-card.cut-mode").forEach(other => { if (other !== card) exitPlay(other); });
    card.classList.add("cut-mode");
    if (document.body) document.body.classList.add("has-cut-bar");
    requestWakeLock();
    showCutStep(gi, si, 1, { scrollBoard: true });
  }

  // ---------------------------------------------------------------------------
  // وضع القص للموبايل (≤760px): لوح واحد وقصّة واحدة بخط كبير + حفظ الجلسة
  // ---------------------------------------------------------------------------
  function getMobileCutSession() {
    try {
      const raw = localStorage.getItem(CUT_SESSION_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && parsed.active && parsed.project ? parsed : null;
    } catch (e) { return null; }
  }

  function clearMobileCutSession() {
    try { localStorage.removeItem(CUT_SESSION_KEY); } catch (e) {}
  }

  function writeMobileCutSession() {
    if (!mobileCut) return;
    try {
      localStorage.setItem(CUT_SESSION_KEY, JSON.stringify({
        active: true, project: mobileCutProject,
        g: mobileCut.g, s: mobileCut.s, step: mobileCut.step, savedAt: Date.now()
      }));
    } catch (e) { /* التخزين غير متاح — وضع القص نفسه شغال عادي */ }
  }

  function cutSheetRefs() {
    const refs = [];
    if (!PLAN) return refs;
    let no = 0;
    PLAN.groups.forEach((group, gi) => {
      group.sheets.forEach((sheet, si) => {
        no++;
        const seq = P.sequenceForSheet(sheet);
        if (seq) refs.push({ gi, si, sheetNo: no, sheet, group, seq });
      });
    });
    return refs;
  }

  function renderMobileCut() {
    if (!mobileCut || !PLAN) return false;
    const el = $("mobileCutMode");
    if (!el) return false;
    const refs = cutSheetRefs();
    if (!refs.length) return false;
    let ref = refs.find(r => r.gi === mobileCut.g && r.si === mobileCut.s);
    if (!ref) {
      ref = refs[0];
      mobileCut.g = ref.gi;
      mobileCut.s = ref.si;
      mobileCut.step = 1;
    }
    const seq = ref.seq;
    mobileCut.step = Math.max(1, Math.min(seq.steps.length, +mobileCut.step || 1));
    const step = seq.steps[mobileCut.step - 1];
    const wt = cutStepText(step);
    const refIndex = refs.indexOf(ref);
    const totalSheets = PLAN.groups.reduce((sum, g) => sum + g.sheets.length, 0);

    const sheetLabel = $("mcutSheetLabel");
    if (sheetLabel) {
      sheetLabel.textContent = "لوح " + ref.sheetNo + " من " + totalSheets
        + (PLAN.groups.length > 1 ? " · " + ref.group.name : "");
    }
    const pText = $("mcutProgressText");
    if (pText) pText.textContent = "خطوة " + mobileCut.step + " من " + seq.steps.length;
    const pKind = $("mcutProgressKind");
    if (pKind) pKind.textContent = wt.kind;
    const track = $("mcutProgressTrack");
    if (track) {
      const fill = track.querySelector("i");
      if (fill) fill.style.width = (mobileCut.step / seq.steps.length * 100) + "%";
      track.setAttribute("aria-valuemax", String(seq.steps.length));
      track.setAttribute("aria-valuenow", String(mobileCut.step));
      track.setAttribute("aria-valuetext", "خطوة " + mobileCut.step + " من " + seq.steps.length);
    }
    const rulerNum = $("mcutRulerNum");
    if (rulerNum) rulerNum.textContent = len(wt.ruler);
    const rulerUnit = $("mcutRulerUnit");
    if (rulerUnit) rulerUnit.textContent = lenUnit();
    const title = $("mcutTitle");
    if (title) title.textContent = wt.kind;
    const desc = $("mcutDesc");
    if (desc) desc.textContent = wt.detail;

    const boardHost = $("mcutBoard");
    if (boardHost) {
      const tone = makeTone();
      boardHost.innerHTML = boardHtml(ref.sheet, ref.gi, ref.si, ref.group, tone, ref.sheetNo);
      const sheetEl = boardHost.querySelector(".sheet");
      appendCutGuide(sheetEl, ref.group, step);
    }
    const prev = $("mcutPrevBtn");
    if (prev) prev.disabled = !(mobileCut.step > 1 || refIndex > 0);
    return true;
  }

  function startMobileCut(opts) {
    opts = opts || {};
    if (!PLAN || !$("mobileCutMode")) return false;
    if (opts.project) mobileCutProject = opts.project;
    mobileCut = { g: +opts.g || 0, s: +opts.s || 0, step: Math.max(1, +opts.step || 1) };
    if (!renderMobileCut()) {
      mobileCut = null;
      return false;
    }
    const el = $("mobileCutMode");
    el.hidden = false;
    if (document.body) document.body.classList.add("has-mobile-cut");
    requestWakeLock();
    writeMobileCutSession();
    return true;
  }

  function stopMobileCut(opts) {
    opts = opts || {};
    const el = $("mobileCutMode");
    if (el) el.hidden = true;
    if (document.body) document.body.classList.remove("has-mobile-cut");
    const wasActive = !!mobileCut;
    mobileCut = null;
    if (opts.clearSession) {
      clearMobileCutSession();
      mobileCutProject = null;
    }
    if (wasActive) releaseWakeLock();
    if (wasActive && opts.toast && mobileCutCtx.toast) mobileCutCtx.toast(opts.toast);
    if (wasActive && opts.goPlan && mobileCutCtx.onMobileCutExit) mobileCutCtx.onMobileCutExit();
  }

  function moveMobileCut(dir) {
    if (!mobileCut || !PLAN) return;
    const refs = cutSheetRefs();
    if (!refs.length) { stopMobileCut({ clearSession: true, goPlan: true }); return; }
    let idx = refs.findIndex(r => r.gi === mobileCut.g && r.si === mobileCut.s);
    if (idx < 0) idx = 0;
    const cur = refs[idx];
    const step = mobileCut.step;
    if (dir > 0) {
      if (step < cur.seq.steps.length) mobileCut.step = step + 1;
      else if (idx < refs.length - 1) {
        mobileCut.g = refs[idx + 1].gi;
        mobileCut.s = refs[idx + 1].si;
        mobileCut.step = 1;
      } else {
        stopMobileCut({ clearSession: true, goPlan: true, toast: "خلصت خطة القص كلها ✅" });
        return;
      }
    } else {
      if (step > 1) mobileCut.step = step - 1;
      else if (idx > 0) {
        const prev = refs[idx - 1];
        mobileCut.g = prev.gi;
        mobileCut.s = prev.si;
        mobileCut.step = prev.seq.steps.length;
      } else return;
    }
    renderMobileCut();
    writeMobileCutSession();
  }

  // ---------------------------------------------------------------------------
  // التكبير
  // ---------------------------------------------------------------------------
  function zoomSheet(card) {
    const source = card && card.querySelector(".board");
    if (!source) return;
    revealSheet(card);
    const titleEl = card.querySelector(".sheet-title h3");
    const titleText = titleEl ? titleEl.textContent.trim() : "اللوح";
    $("zoomTitle").textContent = titleText;
    const target = $("zoomBoard");
    target.textContent = "";
    const clone = source.cloneNode(true);
    clone.querySelectorAll(".cut-guide").forEach(el => el.remove());
    clone.style.width = "100%";
    clone.style.maxWidth = "none";
    target.appendChild(clone);
    const dlg = $("sheetZoom");
    if (dlg && dlg.showModal) dlg.showModal();
  }

  function closeZoom() {
    const dlg = $("sheetZoom");
    if (dlg && dlg.open) dlg.close();
  }

  // ---------------------------------------------------------------------------
  // تفاعل: وضع القص، التكبير، ربط التمييز بين الجدول واللوح
  // ---------------------------------------------------------------------------
  function init(context) {
    mobileCutCtx = context || {};
    const mcutExit = $("mcutExitBtn");
    if (mcutExit) mcutExit.addEventListener("click", () => stopMobileCut({ clearSession: true, goPlan: true }));
    const mcutPrev = $("mcutPrevBtn");
    if (mcutPrev) mcutPrev.addEventListener("click", () => moveMobileCut(-1));
    const mcutDone = $("mcutDoneBtn");
    if (mcutDone) mcutDone.addEventListener("click", () => moveMobileCut(1));
    const root = $("resultContent");
    if (!root) return;

    root.addEventListener("click", e => {
      const sheetBtn = e.target.closest("[data-sheet-action]");
      if (sheetBtn) {
        const card = sheetBtn.closest(".sheet-card");
        if (!card) return;
        const gi = +card.dataset.g, si = +card.dataset.s;
        if (sheetBtn.dataset.sheetAction === "zoom") zoomSheet(card);
        else if (sheetBtn.dataset.sheetAction === "play") playSheet(gi, si);
        else if (sheetBtn.dataset.sheetAction === "collapse") setSheetCollapsed(card, !card.classList.contains("is-collapsed"));
        return;
      }
      // رابط «روح للوح»: لو اللوح جوه ألواح مطابقة مقفولة، نفتحها قبل النزول
      const jump = e.target.closest("a.jump");
      if (jump) {
        const id = (jump.getAttribute("href") || "").replace(/^#/, "");
        const target = id ? document.getElementById(id) : null;
        if (target) {
          const clones = target.closest("details.sheet-clones");
          if (clones) clones.open = true;
        }
        return;
      }
      const navBtn = e.target.closest("[data-cut-nav]");
      if (navBtn) {
        const player = navBtn.closest(".cut-player");
        const card = navBtn.closest(".sheet-card");
        const gi = +card.dataset.g, si = +card.dataset.s;
        const sheet = PLAN && PLAN.groups[gi] && PLAN.groups[gi].sheets[si];
        const seq = sheet && P.sequenceForSheet(sheet);
        if (!seq) return;
        const cur = +(player.dataset.step || 1);
        const nav = navBtn.dataset.cutNav;
        if (nav === "exit") exitPlay(card);
        else if (nav === "prev") showCutStep(gi, si, cur - 1, { scrollStep: true });
        else if (nav === "next") showCutStep(gi, si, cur + 1, { scrollStep: true });
        return;
      }
      const stepCard = e.target.closest(".step-card");
      if (stepCard) {
        showCutStep(+stepCard.dataset.g, +stepCard.dataset.s, +stepCard.dataset.step, { scrollBoard: true });
      }
    });

    root.addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const stepCard = e.target.closest(".step-card");
      if (!stepCard) return;
      e.preventDefault();
      showCutStep(+stepCard.dataset.g, +stepCard.dataset.s, +stepCard.dataset.step, { scrollBoard: true });
    });

    // ربط قائمة القطع/خطوات القص بالقطع على اللوح (hover + focus)
    const clear = () => root.querySelectorAll(".hl").forEach(el => el.classList.remove("hl"));
    const mark = e => {
      const host = e.target.closest("[data-g][data-s][data-i]");
      clear();
      if (!host) return;
      const d = host.dataset;
      root.querySelectorAll('[data-g="' + d.g + '"][data-s="' + d.s + '"][data-i="' + d.i + '"]')
        .forEach(el => el.classList.add("hl"));
    };
    root.addEventListener("mouseover", mark);
    root.addEventListener("focusin", mark);
    root.addEventListener("mouseout", e => {
      const host = e.target.closest("[data-g][data-s][data-i]");
      if (!host || !host.contains(e.relatedTarget)) clear();
    });
    root.addEventListener("focusout", clear);

    // فتح/غلق مجموعة الألواح المطابقة بيتحفظ عشان يفضل زي ما هو بعد إعادة الرسم
    root.addEventListener("toggle", e => {
      const det = e.target;
      if (!det || !det.classList || !det.classList.contains("sheet-clones")) return;
      const key = det.dataset.cloneOf || "";
      if (det.open) openCloneGroups.add(key); else openCloneGroups.delete(key);
    }, true);

    const dlg = $("sheetZoom");
    if (dlg) dlg.addEventListener("click", e => { if (e.target === dlg) closeZoom(); });
    document.addEventListener("click", e => {
      if (e.target.closest && e.target.closest('[data-action="close-zoom"]')) closeZoom();
    });

    // لما الصفحة ترجع ظاهرة أثناء وضع القص، اطلب Wake Lock تاني (المتصفح بيفلت القديم)
    document.addEventListener("visibilitychange", () => {
      if (cutModeActive && document.visibilityState === "visible" && !wakeLock) requestWakeLock();
    });
  }

  root.Herfa.render = {
    init, renderPlan, showCutStep, closeZoom, zoomSheet,
    startMobileCut, stopMobileCut, getMobileCutSession, clearMobileCutSession,
    // للاختبارات أو إعادة الاستخدام
    _helpers: { pieceHtml, stepParts, cutStepText, sheetWhyLine, sheetSavingSuggestion, describeSide, rotateSides, sideNames }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
