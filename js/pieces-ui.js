/* حاسبة تقطيع الألواح — حرفة
 * pieces-ui.js: جدول القطع، محرر الحواف (شريط الحرف/مفحار الظهر)، إعدادات الخامات.
 */
(function (root) {
  "use strict";
  const U = root.Herfa.utils, V = root.Herfa.validation;
  const $ = id => document.getElementById(id);
  const icon = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  let MATERIAL_SETTINGS = Object.create(null);
  let suspend = 0;
  const dismissedSimilar = new Set();
  const MATERIAL_INPUT_SELECTOR = "#piecesBody .mat, #uf_matBody, #uf_matDoor, #uf_matBack, "
    + "#ws_matBody, #ws_matDoor, #ws_matBack";

  // ---------------------------------------------------------------------------
  // محرر الحواف
  // ---------------------------------------------------------------------------
  function sidePickerHtml(kind, sides) {
    const isEdge = kind === "edge";
    const title = isEdge ? "شريط الحرف" : "مفحار الظهر";
    const hint = isEdge ? "اختار الحرف اللي عليه لزق الشريط" : "اختار الحرف اللي عليه المفحار";
    const aria = isEdge ? "أطراف شريط الحرف: فوق وتحت للطول، ويمين وشمال للعرض"
      : "أطراف مفحار الظهر: فوق وتحت للطول، ويمين وشمال للعرض";
    return '<div class="side-picker" data-kind="' + kind + '" data-sides="' + U.esc(sides || "") + '">'
      + '<div class="sp-head"><span class="sp-dot" aria-hidden="true"></span><strong>' + title + '</strong>'
      + '<span class="sp-hint">' + hint + '</span></div>'
      + '<div class="sp-diagram" role="group" aria-label="' + aria + '">'
      + '<button type="button" class="sp-side sp-t" data-side="t" aria-pressed="false">فوق</button>'
      + '<button type="button" class="sp-side sp-r" data-side="r" aria-pressed="false">يمين</button>'
      + '<div class="sp-center"><span>الطول <b class="sp-dim-l">—</b> <span class="sp-unit">سم</span></span><span>العرض <b class="sp-dim-w">—</b> <span class="sp-unit">سم</span></span></div>'
      + '<button type="button" class="sp-side sp-l" data-side="l" aria-pressed="false">شمال</button>'
      + '<button type="button" class="sp-side sp-b" data-side="b" aria-pressed="false">تحت</button>'
      + '</div></div>';
  }

  function markPickerSides(picker, sides) {
    picker.dataset.sides = U.orderedSides(sides);
    picker.querySelectorAll(".sp-side").forEach(btn => {
      btn.setAttribute("aria-pressed", picker.dataset.sides.includes(btn.dataset.side) ? "true" : "false");
    });
  }

  function pickerSides(row, kind) {
    const p = row.querySelector('.side-picker[data-kind="' + kind + '"]');
    return p ? p.dataset.sides || "" : "";
  }

  function updateEdgeSummary(row) {
    const edge = pickerSides(row, "edge"), groove = pickerSides(row, "groove");
    const edgeTypeSel = row.querySelector(".edge-type");
    const edgeType = edgeTypeSel ? edgeTypeSel.value : "";
    const noteInput = row.querySelector(".piece-note");
    const note = noteInput ? noteInput.value.trim() : (row.dataset.note || "");
    row.dataset.note = note;
    const chips = [];
    if (edge) {
      const prefix = edgeType === "body" ? "شريط بدن" : edgeType === "door" ? "شريط ضلف" : "شريط";
      chips.push('<span class="chip chip-edge">' + prefix + ': ' + U.esc(U.sideNames(edge)) + '</span>');
    }
    if (groove) chips.push('<span class="chip chip-groove">مفحار: ' + U.esc(U.sideNames(groove)) + '</span>');
    if (note) chips.push('<span class="chip chip-note" title="' + U.esc(note) + '">' + U.esc(note) + '</span>');
    if (!chips.length) chips.push('<span class="chip chip-empty">بدون حواف</span>');
    const btn = row.querySelector(".edge-summary");
    if (btn) btn.innerHTML = chips.join("") + icon("chevron").replace('class="icon"', 'class="icon edge-caret"');
  }

  function updateUnitBadge(row) {
    const tag = row.querySelector(".unit-tag");
    if (!tag) return;
    const uid = row.dataset.unitId || "";
    tag.hidden = !uid;
    tag.textContent = uid ? "تلقائي" : "";
    tag.title = uid ? "قطعة مولّدة تلقائياً من وحدة — أي تعديل يدوي هنا بيفك ارتباطها بالوحدة" : "";
  }

  function updateRowDims(row) {
    const l = row.querySelector(".len"), w = row.querySelector(".wid");
    const dl = row.querySelector(".sp-dim-l"), dw = row.querySelector(".sp-dim-w");
    if (dl) dl.textContent = (l && l.value.trim()) || "—";
    if (dw) dw.textContent = (w && w.value.trim()) || "—";
  }

  // ---------------------------------------------------------------------------
  // مفتاح سم/مم: الداخلي دايمًا سم، والتحويل عند الإدخال والعرض بس
  // ---------------------------------------------------------------------------
  function updateLengthUnitUi() {
    const unit = U.getLengthUnit();
    const label = U.lengthUnitLabel();
    document.querySelectorAll("[data-length-unit]").forEach(btn => {
      const active = btn.dataset.lengthUnit === unit;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    ["lenHeadUnit", "widHeadUnit"].forEach(id => { const el = $(id); if (el) el.textContent = label; });
    document.querySelectorAll("#piecesBody .pcell-len").forEach(el => { el.dataset.label = "الطول (" + label + ")"; });
    document.querySelectorAll("#piecesBody .pcell-wid").forEach(el => { el.dataset.label = "العرض (" + label + ")"; });
    document.querySelectorAll("#piecesBody .sp-unit").forEach(el => { el.textContent = label; });
    document.querySelectorAll("#piecesBody .len").forEach(el => el.setAttribute("aria-label", "الطول بوحدة " + label));
    document.querySelectorAll("#piecesBody .wid").forEach(el => el.setAttribute("aria-label", "العرض بوحدة " + label));
  }

  function setLengthUnit(mode) {
    const prev = U.getLengthUnit();
    if (prev === mode) return;
    U.setLengthUnit(mode);
    // القيم الظاهرة بتتحول، والداخلي بيفضل سم
    document.querySelectorAll("#piecesBody .len, #piecesBody .wid").forEach(input => {
      const raw = input.value;
      if (!raw.trim()) return;
      const n = U.num(raw);
      if (!isFinite(n)) return;
      const cm = prev === "mm" ? n / 10 : n;
      input.value = String(U.toDisplayLength(cm));
      const hint = input.parentElement.querySelector(".mm-hint");
      if (hint) { hint.hidden = true; hint.textContent = ""; }
    });
    document.querySelectorAll("#piecesBody .piece-row").forEach(row => updateRowDims(row));
    updateLengthUnitUi();
  }

  // تنبيه إن الرقم المكتوب في وضع السم يبان إنه بالمليمتر (مثال: 2000 → 200 سم)
  const MM_SUSPECT_CM = 1000;
  function checkMmHint(input) {
    const cell = input.closest(".pcell");
    const hint = cell && cell.querySelector(".mm-hint");
    if (!hint) return;
    if (U.getLengthUnit() !== "cm") { hint.hidden = true; hint.textContent = ""; return; }
    const n = U.num(input.value);
    if (isFinite(n) && n >= MM_SUSPECT_CM) {
      hint.innerHTML = "<span>تقصد <b>" + U.fmt(n / 10) + '</b> سم؟</span>'
        + '<button type="button" class="btn btn-soft btn-xs" data-mm-fix>حوّلها</button>';
      hint.hidden = false;
    } else {
      hint.hidden = true;
      hint.textContent = "";
    }
  }

  function createRow(data, opts) {
    data = data || {};
    const row = document.createElement("div");
    row.className = "piece-row";
    row.setAttribute("role", "row");
    const edge = U.normSides(data.edge || "");
    const groove = U.normSides(data.groove || "");
    const edgeType = V.EDGE_TYPES && V.EDGE_TYPES.includes(data.edgeType) ? data.edgeType : "";
    const unitId = data.unitId ? String(data.unitId) : "";
    const note = data.note ? String(data.note) : "";
    row.dataset.unitId = unitId;
    row.dataset.note = note;
    row.innerHTML =
      '<div class="pcell pcell-name" data-label="اسم القطعة" role="cell"><div class="name-wrap"><input class="name" type="text" placeholder="اسم القطعة" aria-label="اسم القطعة" autocomplete="off"><span class="unit-tag" hidden>تلقائي</span></div></div>'
      + '<div class="pcell pcell-len" data-label="الطول (سم)" role="cell"><input class="len" type="text" inputmode="decimal" placeholder="الطول" aria-label="الطول بالسنتيمتر" autocomplete="off"><div class="mm-hint" hidden></div></div>'
      + '<div class="pcell pcell-wid" data-label="العرض (سم)" role="cell"><input class="wid" type="text" inputmode="decimal" placeholder="العرض" aria-label="العرض بالسنتيمتر" autocomplete="off"><div class="mm-hint" hidden></div></div>'
      + '<div class="pcell pcell-qty" data-label="العدد" role="cell"><input class="qty" type="text" inputmode="numeric" value="1" aria-label="العدد" autocomplete="off"></div>'
      + '<div class="pcell pcell-mat" data-label="الخامة" role="cell"><input class="mat" type="text" placeholder="خامة (اختياري)" aria-label="الخامة" autocomplete="off" list="materialNames"><div class="mat-assist" hidden></div></div>'
      + '<div class="pcell pcell-grain" data-label="العرق" role="cell"><select class="grain" aria-label="اتجاه العرق"><option value="auto">تلقائي</option><option value="length">بالطول</option><option value="width">بالعرض</option></select></div>'
      + '<div class="pcell pcell-edges" data-label="الحواف" role="cell"><button type="button" class="edge-summary" data-row-action="toggle-edges" aria-expanded="false" title="تعديل شريط الحرف ومفحار الظهر"></button></div>'
      + '<div class="pcell pcell-actions" role="cell">'
      + '<button type="button" class="btn btn-quiet btn-row-action" data-row-action="duplicate" title="نسخ الصف (تكرار)" aria-label="نسخ الصف">' + icon("copy") + '<span class="btn-label">نسخ</span></button>'
      + '<button type="button" class="btn btn-quiet danger btn-row-action" data-row-action="delete" title="حذف الصف" aria-label="حذف الصف">' + icon("trash") + '<span class="btn-label">حذف</span></button>'
      + '</div>'
      + '<div class="piece-edges-panel" hidden>'
      + '<div class="edge-meta-row">'
      + '<div class="field"><label>نوع شريط الحرف</label><select class="edge-type" aria-label="نوع شريط الحرف"><option value="">عام / غير محدد</option><option value="body">شريط بدن (0.4 مم)</option><option value="door">شريط ضلف (2 مم)</option></select></div>'
      + '<div class="field"><label>ملاحظة القطعة <small>(اختياري)</small></label><input class="piece-note" type="text" placeholder="مثال: تفريغ زاوية L" aria-label="ملاحظة القطعة" autocomplete="off"></div>'
      + '</div>'
      + '<div class="edge-editor">' + sidePickerHtml("edge", edge) + sidePickerHtml("groove", groove) + '</div>'
      + '<p class="edge-editor-note">الحواف هنا على القطعة نفسها: فوق وتحت بطول القطعة، ويمين وشمال بعرضها. لو القطعة اتلفّت على اللوح، البرنامج بيحرّك الحواف معاها تلقائيًا.</p>'
      + '</div>';

    if (data.name !== undefined || data.l !== undefined || data.w !== undefined) {
      row.querySelector(".name").value = data.name === undefined ? "" : data.name;
      row.querySelector(".len").value = data.l === undefined ? "" : U.toDisplayLength(data.l);
      row.querySelector(".wid").value = data.w === undefined ? "" : U.toDisplayLength(data.w);
      row.querySelector(".qty").value = data.n === undefined || data.n === null ? "1" : data.n;
      row.querySelector(".mat").value = data.mat || "";
      row.querySelector(".grain").value = V.GRAINS.includes(data.grain) ? data.grain : "auto";
    }
    row.querySelector(".edge-type").value = edgeType;
    row.querySelector(".piece-note").value = note;
    markPickerSides(row.querySelector('.side-picker[data-kind="edge"]'), edge);
    markPickerSides(row.querySelector('.side-picker[data-kind="groove"]'), groove);
    updateUnitBadge(row);
    updateEdgeSummary(row);
    updateRowDims(row);
    return row;
  }

  function addRow(name, l, w, n, mat, grain, edge, groove, internal, extra) {
    extra = extra || {};
    const row = createRow(
      name === undefined ? {} : {
        name, l, w, n, mat, grain, edge, groove,
        edgeType: extra.edgeType || "",
        unitId: extra.unitId || "",
        note: extra.note || ""
      }
    );
    $("piecesBody").appendChild(row);
    if (!internal && !suspend) afterRowsChanged();
    return row;
  }

  function afterRowsChanged(extraTarget) {
    if (suspend) return;
    captureMaterialSettings();
    syncMaterialSettings();
    (extraTarget || $("piecesBody")).dispatchEvent(new Event("input", { bubbles: true }));
  }

  function duplicateRow(source) {
    if (!source) return;
    const data = {
      name: source.querySelector(".name").value,
      l: source.querySelector(".len").value,
      w: source.querySelector(".wid").value,
      n: source.querySelector(".qty").value,
      mat: source.querySelector(".mat").value,
      grain: source.querySelector(".grain").value,
      edge: pickerSides(source, "edge"),
      groove: pickerSides(source, "groove"),
      edgeType: source.querySelector(".edge-type") ? source.querySelector(".edge-type").value : "",
      unitId: "",
      note: source.dataset.note || ""
    };
    const copy = createRow(data);
    source.parentNode.insertBefore(copy, source.nextSibling);
    afterRowsChanged();
    copy.querySelector(".name").focus();
  }

  function deleteRow(row) {
    if (!row) return;
    finalizeRowUndo();
    const body = $("piecesBody");
    const next = row.nextElementSibling || row.previousElementSibling;
    const anchor = row.nextSibling;
    const label = row.querySelector(".name").value.trim() || "صف بدون اسم";
    row.remove();
    afterRowsChanged();

    // شريط تراجع مؤقت (10 ثواني) بيرجّع الصف في مكانه بالظبط
    const bar = document.createElement("div");
    bar.className = "undo-bar";
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-live", "polite");
    bar.innerHTML = '<span class="undo-text">اتحذف «' + U.esc(label) + '»</span>'
      + '<button type="button" class="btn btn-soft btn-sm">تراجع</button>'
      + '<span class="undo-count">10 ث</span>';
    if (anchor && anchor.parentNode === body) body.insertBefore(bar, anchor);
    else body.appendChild(bar);
    let remaining = 10;
    const countEl = bar.querySelector(".undo-count");
    const timer = setInterval(() => {
      remaining--;
      if (countEl) countEl.textContent = remaining + " ث";
      if (remaining <= 0) finalizeRowUndo();
    }, 1000);
    bar.querySelector("button").addEventListener("click", () => {
      if (bar.parentNode) body.insertBefore(row, bar);
      finalizeRowUndo();
      afterRowsChanged();
      row.querySelector(".name").focus();
    });
    rowUndo = { bar, timer };
    if (next) next.querySelector(".name").focus();
  }

  let rowUndo = null;
  function finalizeRowUndo() {
    if (!rowUndo) return;
    clearInterval(rowUndo.timer);
    if (rowUndo.bar.parentNode) rowUndo.bar.remove();
    rowUndo = null;
  }

  function toggleEdgePanel(row, forceOpen) {
    const panel = row.querySelector(".piece-edges-panel");
    const btn = row.querySelector(".edge-summary");
    if (!panel || !btn) return;
    const open = forceOpen === undefined ? panel.hidden : forceOpen;
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      updateRowDims(row);
      const first = panel.querySelector(".sp-side");
      if (first) first.focus({ preventScroll: true });
    }
  }

  // ---------------------------------------------------------------------------
  // قراءة الصفوف وحفظها
  // ---------------------------------------------------------------------------
  // صف فاضي تمامًا بيتجاهل؛ ولو المستخدم بدأ يكتب لازم البيانات تكون كاملة وصحيحة.
  // بترجع كمان تفاصيل كل خطأ (الصف والخانة نفسها) عشان الواجهة تعلّمها بالأحمر
  // وتنقل لها، بدل ما تمسح الخطة المعروضة.
  function collectRows() {
    const rows = [], issues = [];
    document.querySelectorAll("#piecesBody .piece-row").forEach((row, i) => {
      const rowNo = i + 1;
      const nameRaw = row.querySelector(".name").value.trim();
      const lRaw = row.querySelector(".len").value;
      const wRaw = row.querySelector(".wid").value;
      const nRaw = row.querySelector(".qty").value;
      const mat = row.querySelector(".mat").value.trim();
      const grain = row.querySelector(".grain").value;
      const edge = pickerSides(row, "edge");
      const groove = pickerSides(row, "groove");
      const edgeTypeEl = row.querySelector(".edge-type");
      const edgeType = edgeTypeEl ? edgeTypeEl.value : "";
      const unitId = row.dataset.unitId || "";
      const noteEl = row.querySelector(".piece-note");
      const note = noteEl ? noteEl.value.trim() : (row.dataset.note || "");
      const nVal = U.num(nRaw);
      const empty = !nameRaw && !lRaw.trim() && !wRaw.trim() && !mat && !edge && !groove && !edgeType && !note
        && (!nRaw.trim() || nVal === 1);
      if (empty) return;
      const name = nameRaw || "قطعة";
      const l = U.fromDisplayLength(lRaw), w = U.fromDisplayLength(wRaw);
      const errs = [];
      const pushIssue = (field, input, message) => issues.push({
        source: "rows", rowNo, field, row, input, name,
        message: "الصف " + rowNo + " («" + name + "»): " + message + "."
      });
      if (!(l > 0)) {
        const msg = lRaw.trim() ? "الطول لازم يكون رقم أكبر من صفر" : "الطول فاضي";
        errs.push(msg);
        pushIssue("len", row.querySelector(".len"), msg);
      }
      if (!(w > 0)) {
        const msg = wRaw.trim() ? "العرض لازم يكون رقم أكبر من صفر" : "العرض فاضي";
        errs.push(msg);
        pushIssue("wid", row.querySelector(".wid"), msg);
      }
      if (!U.isPosInt(nVal)) {
        const msg = nRaw.trim() ? "العدد لازم يكون رقم صحيح أكبر من صفر" : "العدد فاضي";
        errs.push(msg);
        pushIssue("qty", row.querySelector(".qty"), msg);
      }
      if (errs.length) return;
      rows.push({ name, l, w, n: nVal, mat, grain, edge, groove, edgeType, unitId, note, id: "p" + (rows.length + 1) });
    });
    return { rows, issues };
  }

  function readRows() {
    const { rows, issues } = collectRows();
    return { rows, errors: issues.map(it => it.message) };
  }

  // تحقق فوري أثناء الكتابة: بيعلّم الخانات الغلط بالأحمر ويرجع تفاصيل الأخطاء.
  function liveValidateRows() {
    const { issues } = collectRows();
    document.querySelectorAll("#piecesBody .is-invalid").forEach(el => {
      el.classList.remove("is-invalid");
      el.removeAttribute("aria-invalid");
    });
    document.querySelectorAll("#piecesBody .piece-row.has-input-error").forEach(el => el.classList.remove("has-input-error"));
    issues.forEach(it => {
      if (it.input) {
        it.input.classList.add("is-invalid");
        it.input.setAttribute("aria-invalid", "true");
      }
      if (it.row) it.row.classList.add("has-input-error");
    });
    return issues;
  }

  function snapshotLength(input) {
    const raw = input ? input.value : "";
    if (!String(raw).trim()) return raw;
    const cm = U.fromDisplayLength(raw);
    return isFinite(cm) ? String(Math.round(cm * 1000) / 1000) : raw;
  }

  function snapshotRows() {
    return Array.from(document.querySelectorAll("#piecesBody .piece-row")).map(row => {
      const edgeType = row.querySelector(".edge-type") ? row.querySelector(".edge-type").value : "";
      const unitId = row.dataset.unitId || "";
      const note = row.querySelector(".piece-note") ? row.querySelector(".piece-note").value.trim() : (row.dataset.note || "");
      const base = [
        row.querySelector(".name").value, snapshotLength(row.querySelector(".len")),
        snapshotLength(row.querySelector(".wid")), row.querySelector(".qty").value,
        row.querySelector(".mat").value, row.querySelector(".grain").value,
        pickerSides(row, "edge"), pickerSides(row, "groove")
      ];
      if (edgeType || unitId || note) base.push(edgeType, unitId, note);
      return base;
    });
  }

  function restoreRows(snap) {
    clearRows();
    suspend++;
    snap.forEach(r => addRow(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], true, { edgeType: r[8], unitId: r[9], note: r[10] }));
    suspend--;
    captureMaterialSettings();
    syncMaterialSettings();
  }

  function syncUnitRows(unitRows, opts) {
    opts = opts || {};
    const manualSnap = opts.clearAll
      ? []
      : snapshotRows().filter(r => !r[9]);
    clearRows();
    suspend++;
    (unitRows || []).forEach(r => addRow(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], true, { edgeType: r[8], unitId: r[9], note: r[10] }));
    manualSnap.forEach(r => addRow(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], true, { edgeType: r[8], unitId: r[9], note: r[10] }));
    suspend--;
    captureMaterialSettings();
    syncMaterialSettings();
    updateMaterialSettingPlaceholders();
  }

  function isDefaultSampleTable() {
    const snap = snapshotRows();
    if (snap.length !== V.DEFAULT_PIECES.length) return false;
    return snap.every((r, i) => {
      const d = V.DEFAULT_PIECES[i];
      return !r[9] && r[0] === d[0] && String(r[1]) === String(d[1]) && String(r[2]) === String(d[2])
        && String(r[3]) === String(d[3]) && (r[4] || "") === (d[4] || "") && (r[5] || "auto") === (d[5] || "auto")
        && (r[6] || "") === (d[6] || "") && (r[7] || "") === (d[7] || "");
    });
  }

  function clearRows() {
    $("piecesBody").textContent = "";
  }

  // ---------------------------------------------------------------------------
  // إعدادات الخامات
  // ---------------------------------------------------------------------------
  function materialSettingText(value) {
    return value === undefined || value === null ? "" : String(value);
  }

  function captureMaterialSettings() {
    const next = Object.assign(Object.create(null), MATERIAL_SETTINGS || {});
    document.querySelectorAll("#materialSettingsBody tr[data-material]").forEach(row => {
      const name = row.dataset.material;
      next[name] = {
        sheetL: row.querySelector(".material-sheet-l").value.trim(),
        sheetW: row.querySelector(".material-sheet-w").value.trim(),
        price: row.querySelector(".material-price").value.trim()
      };
    });
    MATERIAL_SETTINGS = next;
  }

  function materialSettingsSnapshot() {
    captureMaterialSettings();
    return Object.keys(MATERIAL_SETTINGS).sort().map(name => {
      const p = MATERIAL_SETTINGS[name] || {};
      return [name, materialSettingText(p.sheetL), materialSettingText(p.sheetW), materialSettingText(p.price)];
    });
  }

  // أسماء مجموعات الخامات المستخدمة فعلاً في جدول القطع (الفاضي = «بدون خامة»)
  function materialGroupNames() {
    const names = [];
    document.querySelectorAll("#piecesBody .piece-row").forEach(row => {
      const matEl = row.querySelector(".mat");
      const name = matEl ? matEl.value.trim() : "";
      const key = name || "بدون خامة";
      if (!names.includes(key)) names.push(key);
    });
    return names;
  }

  // أسماء الخامات المسمّاة فقط (بدون مجموعة «بدون خامة»)
  function materialNamedNames() {
    return materialGroupNames().filter(name => name && name !== "بدون خامة");
  }

  function getMaterialOverride(name, field) {
    const profile = MATERIAL_SETTINGS[name];
    if (!profile || profile[field] === undefined || profile[field] === null) return "";
    return String(profile[field]).trim();
  }

  // بتحدد قيمة خاصة لخامة واحدة (override) وتحدّث الجدول والحقل لو موجود
  function setMaterialOverride(name, field, value) {
    if (!name || name === "بدون خامة") return false;
    if (!MATERIAL_SETTINGS[name]) MATERIAL_SETTINGS[name] = { sheetL: "", sheetW: "", price: "" };
    MATERIAL_SETTINGS[name][field] = String(value == null ? "" : value).trim();
    const className = { sheetL: "material-sheet-l", sheetW: "material-sheet-w", price: "material-price" }[field];
    const tr = Array.from(document.querySelectorAll("#materialSettingsBody tr[data-material]"))
      .find(row => row.dataset.material === name);
    const input = tr && className ? tr.querySelector("." + className) : null;
    if (input) {
      input.value = MATERIAL_SETTINGS[name][field];
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    syncMaterialSettings();
    return true;
  }

  function materialSettingsSnapshotObject() {
    captureMaterialSettings();
    const result = Object.create(null);
    Object.keys(MATERIAL_SETTINGS).sort().forEach(name => {
      const p = MATERIAL_SETTINGS[name] || {};
      result[name] = {
        sheetL: materialSettingText(p.sheetL),
        sheetW: materialSettingText(p.sheetW),
        price: materialSettingText(p.price)
      };
    });
    return result;
  }

  function setMaterialSettings(obj) {
    MATERIAL_SETTINGS = Object.create(null);
    Object.keys(obj || {}).forEach(name => {
      const p = obj[name] || {};
      MATERIAL_SETTINGS[name] = {
        sheetL: materialSettingText(p.sheetL), sheetW: materialSettingText(p.sheetW),
        price: materialSettingText(p.price)
      };
    });
    $("materialSettingsBody").textContent = "";
    syncMaterialSettings();
  }

  function updateMaterialSettingPlaceholders() {
    const globalValues = {
      "material-sheet-l": $("sheetL").value,
      "material-sheet-w": $("sheetW").value,
      "material-price": $("price").value
    };
    document.querySelectorAll("#materialSettingsBody input").forEach(input => {
      const value = globalValues[input.className];
      input.placeholder = value !== "" ? value : "العام";
    });
  }

  function renderMaterialSettings(names) {
    const card = $("materialSettingsCard"), body = $("materialSettingsBody");
    body.textContent = "";
    names.forEach(name => {
      const profile = MATERIAL_SETTINGS[name] || {};
      const tr = document.createElement("tr");
      tr.dataset.material = name;
      const th = document.createElement("th");
      th.scope = "row";
      th.textContent = name;
      tr.appendChild(th);
      [["sheetL", "material-sheet-l", "طول اللوح"], ["sheetW", "material-sheet-w", "عرض اللوح"], ["price", "material-price", "سعر اللوح"]]
        .forEach(([key, className, label]) => {
          const td = document.createElement("td");
          const input = document.createElement("input");
          input.type = "text";
          input.inputMode = "decimal";
          input.className = className;
          input.value = materialSettingText(profile[key]);
          input.setAttribute("aria-label", name + " — " + label);
          input.autocomplete = "off";
          td.appendChild(input);
          tr.appendChild(td);
        });
      body.appendChild(tr);
    });
    card.hidden = names.length === 0;
    updateMaterialSettingPlaceholders();
  }

  function syncMaterialSettings() {
    captureMaterialSettings();
    const names = [...new Set([...document.querySelectorAll("#piecesBody .mat")]
      .map(input => input.value.trim()).filter(Boolean))];
    const current = [...document.querySelectorAll("#materialSettingsBody tr[data-material]")]
      .map(row => row.dataset.material);
    if (names.length !== current.length || names.some((name, i) => name !== current[i]))
      renderMaterialSettings(names);
    else updateMaterialSettingPlaceholders();
    refreshMaterialSuggestions();
  }

  // ---------------------------------------------------------------------------
  // مساعد أسماء الخامات: اقتراحات من الشغلانة + تنبيه تشابه (بدون دمج تلقائي)
  // ---------------------------------------------------------------------------
  function materialNamesInUse() {
    const names = [];
    const add = value => {
      const name = String(value == null ? "" : value).trim();
      if (name && !names.includes(name)) names.push(name);
    };
    document.querySelectorAll(MATERIAL_INPUT_SELECTOR).forEach(input => add(input.value));
    Object.keys(MATERIAL_SETTINGS || {}).forEach(add);
    const unitsUI = root.Herfa.unitsUI;
    if (unitsUI) {
      try {
        const st = unitsUI.getState();
        (st.units || []).forEach(u => { add(u.matBody); add(u.matDoor); add(u.matBack); });
        const ws = st.workshop || {};
        add(ws.matBody); add(ws.matDoor); add(ws.matBack);
      } catch (e) {}
    }
    return names;
  }

  function refreshMaterialSuggestions() {
    const list = $("materialNames");
    if (!list) return;
    list.textContent = "";
    materialNamesInUse().forEach(name => {
      const opt = document.createElement("option");
      opt.value = name;
      list.appendChild(opt);
    });
  }

  function ensureAssistBox(input) {
    if (!input || !input.parentElement) return null;
    let box = input.parentElement.querySelector(".mat-assist");
    if (!box) {
      box = document.createElement("div");
      box.className = "mat-assist";
      box.hidden = true;
      input.insertAdjacentElement("afterend", box);
    }
    if (!box.dataset.bound) {
      box.dataset.bound = "1";
      box.addEventListener("click", e => {
        const mergeBtn = e.target.closest("[data-mat-merge]");
        if (mergeBtn) {
          mergeMaterialName(box.dataset.raw || "", mergeBtn.dataset.matMerge || "");
          box.hidden = true;
          return;
        }
        if (e.target.closest("[data-mat-keep]")) {
          if (box.dataset.key) dismissedSimilar.add(box.dataset.key);
          box.hidden = true;
        }
      });
    }
    return box;
  }

  function hideMaterialAssist(input) {
    if (!input || !input.parentElement) return;
    const box = input.parentElement.querySelector(".mat-assist");
    if (box) { box.hidden = true; box.textContent = ""; }
  }

  function checkMaterialSimilarity(input) {
    const box = ensureAssistBox(input);
    if (!box) return;
    const raw = input.value.trim();
    if (!raw) { hideMaterialAssist(input); return; }
    const existing = materialNamesInUse().filter(name => name !== raw);
    const candidate = existing.find(name => U.materialsSimilar(raw, name));
    if (!candidate) { hideMaterialAssist(input); return; }
    const key = U.normalizeMaterialName(raw) + "\u0000" + U.normalizeMaterialName(candidate);
    if (dismissedSimilar.has(key)) { hideMaterialAssist(input); return; }
    box.dataset.raw = raw;
    box.dataset.candidate = candidate;
    box.dataset.key = key;
    box.innerHTML = '<span class="mat-assist-text">الاسم ده شبه خامة موجودة (<b>' + U.esc(candidate) + "</b>)، تقصدها؟</span>"
      + '<span class="mat-assist-actions">'
      + '<button type="button" class="btn btn-soft btn-xs" data-mat-merge="' + U.esc(candidate) + '">استخدم «' + U.esc(candidate) + "»</button>"
      + '<button type="button" class="btn btn-quiet btn-xs" data-mat-keep>خليها منفصلة</button>'
      + "</span>";
    box.hidden = false;
  }

  // دمج صريح بضغط المستخدم: بيوحّد الاسم في كل الحقول والصفوف وإعدادات الخامة
  function mergeMaterialName(from, to) {
    from = String(from || "").trim();
    to = String(to || "").trim();
    if (!from || !to || from === to) return;
    if (MATERIAL_SETTINGS[from]) {
      const src = MATERIAL_SETTINGS[from];
      const dst = Object.assign({ sheetL: "", sheetW: "", price: "" }, MATERIAL_SETTINGS[to] || {});
      ["sheetL", "sheetW", "price"].forEach(key => {
        if (!String(dst[key] || "").trim()) dst[key] = src[key] || "";
      });
      MATERIAL_SETTINGS[to] = dst;
      delete MATERIAL_SETTINGS[from];
    }
    document.querySelectorAll(MATERIAL_INPUT_SELECTOR).forEach(input => {
      if (input.value.trim() !== from) return;
      input.value = to;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // الجدول القديم ممكن يرجع المفتاح القديم أثناء إعادة الرسم — ننضفه بعدها
    delete MATERIAL_SETTINGS[from];
    syncMaterialSettings();
  }

  function initMaterialInputs() {
    ["uf_matBody", "uf_matDoor", "uf_matBack", "ws_matBody", "ws_matDoor", "ws_matBack"].forEach(id => {
      const input = $(id);
      if (!input) return;
      input.setAttribute("list", "materialNames");
      ensureAssistBox(input);
      input.addEventListener("change", () => checkMaterialSimilarity(input));
      input.addEventListener("input", () => hideMaterialAssist(input));
    });
  }

  function loadDefaults() {
    clearRows();
    suspend++;
    V.DEFAULT_PIECES.forEach(p => addRow(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], true));
    suspend--;
    captureMaterialSettings();
    syncMaterialSettings();
  }

  function readSettingsRaw() {
    const raw = {};
    V.SETTING_IDS.forEach(id => {
      const el = $(id);
      raw[id] = el ? el.value : undefined;
    });
    return raw;
  }

  // ---------------------------------------------------------------------------
  // التهيئة والأحداث
  // ---------------------------------------------------------------------------
  function init() {
    const body = $("piecesBody");

    $("addPieceBtn").addEventListener("click", () => {
      const row = addRow();
      row.querySelector(".name").focus();
      row.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });

    body.addEventListener("click", e => {
      const mmFix = e.target.closest("[data-mm-fix]");
      if (mmFix) {
        const input = mmFix.closest(".pcell").querySelector("input");
        const n = U.num(input.value);
        if (isFinite(n)) {
          input.value = String(U.fmt(n / 10));
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }
        return;
      }
      const actionBtn = e.target.closest("[data-row-action]");
      if (actionBtn) {
        const row = actionBtn.closest(".piece-row");
        const action = actionBtn.dataset.rowAction;
        if (action === "duplicate") duplicateRow(row);
        else if (action === "delete") deleteRow(row);
        else if (action === "toggle-edges") toggleEdgePanel(row);
        return;
      }
      const sideBtn = e.target.closest(".sp-side");
      if (sideBtn) {
        const picker = sideBtn.closest(".side-picker");
        const pressed = sideBtn.getAttribute("aria-pressed") === "true";
        sideBtn.setAttribute("aria-pressed", pressed ? "false" : "true");
        const sides = Array.from(picker.querySelectorAll('.sp-side[aria-pressed="true"]'))
          .map(b => b.dataset.side).join("");
        picker.dataset.sides = U.orderedSides(sides);
        const row = picker.closest(".piece-row");
        if (row.dataset.unitId) {
          row.dataset.unitId = "";
          updateUnitBadge(row);
        }
        updateEdgeSummary(row);
        picker.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });

    body.addEventListener("input", e => {
      const row = e.target.closest(".piece-row");
      if (!row) return;
      if (row.dataset.unitId && !e.target.closest(".piece-edges-panel .edge-summary")) {
        row.dataset.unitId = "";
        updateUnitBadge(row);
      }
      if (e.target.matches(".len, .wid")) { updateRowDims(row); checkMmHint(e.target); }
      if (e.target.matches(".mat")) { hideMaterialAssist(e.target); syncMaterialSettings(); }
      if (e.target.matches(".piece-note")) updateEdgeSummary(row);
    });
    body.addEventListener("change", e => {
      const row = e.target.closest(".piece-row");
      if (row && row.dataset.unitId) {
        row.dataset.unitId = "";
        updateUnitBadge(row);
      }
      if (e.target.matches(".mat")) { syncMaterialSettings(); checkMaterialSimilarity(e.target); }
      if (row && e.target.matches(".edge-type")) updateEdgeSummary(row);
    });

    // Enter بينقل للحقل اللي بعده في نفس الصف، ومن آخر حقل بيفتح صف جديد
    body.addEventListener("keydown", e => {
      if (e.key !== "Enter" || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const cells = [".name", ".len", ".wid", ".qty", ".mat"];
      const idx = cells.findIndex(sel => e.target.matches(sel));
      if (idx === -1) return;
      e.preventDefault();
      const row = e.target.closest(".piece-row");
      const next = row && cells[idx + 1] ? row.querySelector(cells[idx + 1]) : null;
      if (next) {
        next.focus();
        if (next.select) next.select();
      } else {
        const fresh = addRow();
        fresh.querySelector(".name").focus();
        fresh.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    });

    // إعدادات الخامة: تحديث الـ placeholders عند تغيير الإعداد العام
    ["sheetL", "sheetW", "price"].forEach(id => {
      $(id).addEventListener("input", updateMaterialSettingPlaceholders);
    });

    initMaterialInputs();
    loadDefaults();
    updateLengthUnitUi();
    document.querySelectorAll("[data-length-unit]").forEach(btn => {
      btn.addEventListener("click", () => setLengthUnit(btn.dataset.lengthUnit));
    });
  }

  root.Herfa.piecesUI = {
    init, addRow, duplicateRow, deleteRow, readRows, collectRows, liveValidateRows, snapshotRows, restoreRows, clearRows,
    loadDefaults, syncMaterialSettings, captureMaterialSettings,
    materialSettingsSnapshot, materialSettingsSnapshotObject, setMaterialSettings,
    updateMaterialSettingPlaceholders, readSettingsRaw, updateEdgeSummary,
    syncUnitRows, isDefaultSampleTable,
    materialNamesInUse, refreshMaterialSuggestions, checkMaterialSimilarity, mergeMaterialName,
    materialGroupNames, materialNamedNames, getMaterialOverride, setMaterialOverride,
    setLengthUnit, updateLengthUnitUi, checkMmHint
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
