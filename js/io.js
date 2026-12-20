/* حاسبة تقطيع الألواح — حرفة
 * io.js: التصدير والاستيراد من/إلى إكسيل (CSV + نسخ ولصق TSV).
 */
(function (root) {
  "use strict";
  const U = root.Herfa.utils, UI = root.Herfa.piecesUI;
  const $ = id => document.getElementById(id);
  const GRAIN_NAMES = { auto: "تلقائي", length: "بالطول", width: "بالعرض" };
  const EDGE_TYPE_NAMES = { "": "", body: "شريط بدن", door: "شريط ضلف" };
  let ctx = {};
  let undoSnapshot = null;

  function init(context) {
    ctx = context || {};
  }

  function cell(v) {
    return String(v).replace(/[\t\r\n]+/g, " ");
  }

  // ---------------------------------------------------------------------------
  // التصدير
  // ---------------------------------------------------------------------------
  function buildExport(rows) {
    let tsv = "اسم القطعة\tالطول (سم)\tالعرض (سم)\tالعدد\tالخامة\tالعرق\tشريط الحرف\tمفحار ظهر\tنوع الشريط\tملاحظات\n";
    rows.forEach(r => {
      tsv += [cell(r.name), r.l, r.w, r.n, cell(r.mat), GRAIN_NAMES[r.grain] || "تلقائي",
        U.sideNames(r.edge), U.sideNames(r.groove), EDGE_TYPE_NAMES[r.edgeType || ""] || "", cell(r.note || "")].join("\t") + "\n";
    });
    const esc = v => '"' + String(v).replace(/"/g, '""') + '"';
    let csv = "اسم القطعة,الطول (سم),العرض (سم),العدد,الخامة,العرق,شريط الحرف,مفحار ظهر,نوع الشريط,ملاحظات\n";
    rows.forEach(r => {
      csv += [esc(r.name), r.l, r.w, r.n, esc(r.mat),
        esc(GRAIN_NAMES[r.grain] || "تلقائي"), esc(U.sideNames(r.edge)), esc(U.sideNames(r.groove)),
        esc(EDGE_TYPE_NAMES[r.edgeType || ""] || ""), esc(r.note || "")].join(",") + "\n";
    });
    return { tsv, csv };
  }

  function exportExcel() {
    const { rows, errors } = UI.readRows();
    if (errors.length) { if (ctx.toast) ctx.toast(errors[0]); return; }
    if (!rows.length) { if (ctx.toast) ctx.toast("اكتب قطعة واحدة على الأقل."); return; }
    const { tsv, csv } = buildExport(rows);
    const box = $("exportBox"), text = $("exportText");
    text.value = tsv;
    box.hidden = false;
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "مقاسات-القطع.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    if (ctx.toast) ctx.toast("اتنزّل ملف CSV — وتقدر كمان تنسخ الجدول من الصندوق اللي تحت.");
  }

  function copyExport() {
    const t = $("exportText");
    t.focus(); t.select();
    const done = () => { if (ctx.toast) ctx.toast("اتنسخ ✅ الصقه في إكسيل على طول."); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t.value).then(done).catch(() => { document.execCommand("copy"); done(); });
    } else {
      document.execCommand("copy");
      done();
    }
  }

  // ---------------------------------------------------------------------------
  // الاستيراد
  // ---------------------------------------------------------------------------
  function toggleImport(force) {
    const box = $("importBox");
    const show = force === undefined ? box.hidden : !!force;
    box.hidden = !show;
    if (show) $("importText").focus();
  }

  // يفصل سطر واحد لخلايا، مع احترام علامات التنصيص "a, b" و "".
  // الأسبقية للتاب (نسخ من إكسيل)، ثم الأكثر تكرارًا بين ; و , خارج التنصيص.
  function detectDelim(line) {
    const counts = { "\t": 0, ";": 0, ",": 0 };
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') i++;
        else quoted = !quoted;
      } else if (!quoted && counts[ch] !== undefined) counts[ch]++;
    }
    if (counts["\t"]) return "\t";
    if (counts[";"] > counts[","]) return ";";
    if (counts[","]) return ",";
    return "\t";
  }

  function splitLine(line) {
    const delim = detectDelim(line);
    const cells = []; let cur = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; }
          else quoted = false;
        } else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delim) { cells.push(cur); cur = ""; }
      else cur += ch;
    }
    cells.push(cur);
    return cells.map(c => c.trim());
  }

  function parseImport(text) {
    const lines = String(text || "").split(/\r?\n/);
    const parsed = [], rejected = [];
    let total = 0, sawFirst = false;
    lines.forEach((line, li) => {
      if (!line.trim()) return;
      const cells = splitLine(line);
      const looksHeader = cells.some(c => /^(اسم|الاسم|name|الطول|length|العرض|width|العدد|qty|quantity|الخامة|material)$/i.test(c));
      if (!sawFirst && looksHeader) { sawFirst = true; return; }
      sawFirst = true;
      total++;
      const name = cells[0] || "قطعة";
      const l = U.num(cells[1]), w = U.num(cells[2]);
      const nRaw = cells[3] === undefined ? "" : cells[3];
      const n = nRaw.trim() === "" ? 1 : U.num(nRaw);
      const errs = [];
      if (!(l > 0)) errs.push("الطول غير صالح");
      if (!(w > 0)) errs.push("العرض غير صالح");
      if (!U.isPosInt(n)) errs.push("العدد غير صالح");
      if (errs.length) { rejected.push("السطر " + (li + 1) + " («" + name + "»): " + errs.join("، ")); return; }
      const grainRaw = (cells[5] || "").trim();
      const grain = { "بالطول": "length", "بالعرض": "width", length: "length", width: "width", auto: "auto" }[grainRaw] || "auto";
      const etRaw = (cells[8] || "").trim();
      const edgeType = (etRaw === "body" || etRaw.includes("بدن")) ? "body"
        : (etRaw === "door" || etRaw.includes("ضلف")) ? "door" : "";
      const note = (cells[9] || "").trim();
      parsed.push([name, l, w, n, (cells[4] || "").trim(), grain,
        U.parseSides(cells[6]), U.parseSides(cells[7]), edgeType, "", note]);
    });
    return { parsed, rejected, total };
  }

  function doImport() {
    const { parsed, rejected, total } = parseImport($("importText").value);
    if (!parsed.length) {
      alert("مفيش صفوف صالحة للاستيراد." + (rejected.length ? "\n\nالمرفوض:\n" + rejected.join("\n") : "")
        + "\n\nانسخ من إكسيل: الاسم، الطول، العرض، العدد.");
      return;
    }
    const report = "هيتم استبدال جدول القطع الحالي بـ " + parsed.length + " صف صالح من " + total + " صف."
      + (rejected.length ? "\n\nهيتم رفض " + rejected.length + " صف:\n" + rejected.join("\n") : "")
      + "\n\nتكمل؟ (تقدر ترجع بـ «تراجع عن الاستيراد»)";
    if (!confirm(report)) return;
    undoSnapshot = UI.snapshotRows();
    UI.clearRows();
    parsed.forEach(r => UI.addRow(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], true, { edgeType: r[8], unitId: r[9], note: r[10] }));
    UI.syncMaterialSettings();
    if (root.Herfa.unitsUI) root.Herfa.unitsUI.updateTabBadges();
    $("undoBtn").hidden = false;
    $("importBox").hidden = true;
    $("importText").value = "";
    if (ctx.rowsReplaced) ctx.rowsReplaced();
  }

  function undoImport() {
    if (!undoSnapshot) return;
    UI.restoreRows(undoSnapshot);
    undoSnapshot = null;
    $("undoBtn").hidden = true;
    if (ctx.rowsReplaced) ctx.rowsReplaced();
  }

  function clearUndo() {
    undoSnapshot = null;
    const btn = $("undoBtn");
    if (btn) btn.hidden = true;
  }

  root.Herfa.io = {
    init, exportExcel, copyExport, toggleImport, doImport, undoImport, clearUndo,
    buildExport, detectDelim, splitLine, parseImport
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
