/* حاسبة تقطيع الألواح — حرفة
 * app.js: الحالة الرئيسية — الحساب، الشغلانات المحفوظة/الملفات، مراقبة تغيّر المدخلات،
 * وربط كل الوحدات (pieces-ui / io / storage / render / manual-edit / print) مع بعض.
 */
(function (root) {
  "use strict";
  const U = root.Herfa.utils, V = root.Herfa.validation, P = root.Herfa.packing;
  const UE = root.Herfa.unitsEngine, UnitsUI = root.Herfa.unitsUI;
  const UI = root.Herfa.piecesUI, IO = root.Herfa.io, Store = root.Herfa.storage;
  const R = root.Herfa.render, ME = root.Herfa.manualEdit, Print = root.Herfa.print;
  const $ = id => document.getElementById(id);
  const DEFAULTS = {
    sheetL: "244", sheetW: "122", kerf: "3", trim: "1", price: "",
    grooveDist: "1", grooveThick: "6", direction: "auto"
  };

  let PLAN = null;
  let toastTimer = null;

  // ---------------------------------------------------------------------------
  // إشعارات
  // ---------------------------------------------------------------------------
  function showToast(msg) {
    const t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.classList.remove("show"); t.textContent = ""; }, 3600);
  }

  // ---------------------------------------------------------------------------
  // قراءة الإعدادات والملفات
  // ---------------------------------------------------------------------------
  function readSettings() {
    return V.parseSettings(UI.readSettingsRaw());
  }

  function readMaterialProfiles(rows, s) {
    const settings = UI.materialSettingsSnapshotObject();
    const profiles = Object.create(null), errors = [];
    const names = [...new Set(rows.map(row => row.mat || "بدون خامة"))];
    names.forEach(name => {
      const result = V.parseMaterialProfile(name, settings[name], s);
      errors.push(...result.errors);
      profiles[name] = result.profile;
    });
    return { profiles, errors };
  }

  function projectSignature() {
    const materials = UI.materialSettingsSnapshot();
    const uState = UnitsUI ? UnitsUI.getState() : null;
    return JSON.stringify([
      $("sheetL").value, $("sheetW").value, $("kerf").value, $("trim").value,
      $("price").value, $("direction").value, $("grooveDist").value, $("grooveThick").value,
      UI.snapshotRows(), materials, uState
    ]);
  }

  function layoutSignature() {
    const { rows, errors } = UI.readRows();
    const settings = ["sheetL", "sheetW", "kerf", "trim", "direction"].map(id => $(id).value);
    const materialSizes = UI.materialSettingsSnapshot().map(([name, sheetL, sheetW]) => [name, sheetL, sheetW]);
    const pieces = errors.length
      ? UI.snapshotRows().map(r => r.slice(1, 6))
      : rows.map(r => [r.id, r.l, r.w, r.n, r.mat, r.grain]);
    return JSON.stringify([settings, materialSizes, pieces]);
  }

  function isCurrent() {
    return !!(PLAN && PLAN.layoutSignature === layoutSignature() && PLAN.signature === projectSignature());
  }

  // تحديث الاسم/الحواف/المفحار/السعر بدون إعادة تقطيع لو التوزيع نفسه ما اتغيرش
  function refreshPlanMetadata() {
    if (!PLAN) return false;
    const { s, errors: settingErrors } = readSettings();
    if (settingErrors.length) return false;
    const { rows, errors: rowErrors } = UI.readRows();
    if (rowErrors.length) return false;
    const { profiles, errors: profileErrors } = readMaterialProfiles(rows, s);
    if (profileErrors.length) return false;
    const byId = new Map(rows.map(row => [row.id, row]));
    PLAN.rows = rows;
    PLAN.grooveDist = s.grooveDist;
    PLAN.grooveThick = s.grooveThick;
    if (UnitsUI) {
      const st = UnitsUI.getState();
      PLAN.workshop = st.workshop;
      PLAN.units = st.units;
      PLAN.showAccessories = st.showAccessories;
      PLAN.accessories = UE ? UE.generateAllUnits(st.units, st.workshop, { grooveDist: s.grooveDist, grooveThick: s.grooveThickMm }).accessories : null;
    }
    PLAN.groups.forEach(group => {
      const profile = profiles[group.name];
      if (profile) Object.assign(group, profile);
    });
    PLAN.groups.forEach(group => group.sheets.forEach(sheet => sheet.items.forEach(piece => {
      const match = /^(p\d+)-\d+$/.exec(piece.id || "");
      const row = match && byId.get(match[1]);
      if (!row) return;
      piece.name = row.name;
      piece.edge = row.edge;
      piece.groove = row.groove;
      piece.edgeType = row.edgeType || "";
      piece.note = row.note || "";
    })));
    PLAN.layoutSignature = layoutSignature();
    PLAN.signature = projectSignature();
    return true;
  }

  // ---------------------------------------------------------------------------
  // حالة «المدخلات اتغيرت» (stale)
  // ---------------------------------------------------------------------------
  function clearStaleUi() {
    const banner = $("staleBanner");
    if (banner) banner.hidden = true;
    const content = $("resultContent");
    if (content) content.classList.remove("is-stale");
  }

  function markStale() {
    const banner = $("staleBanner");
    if (banner) banner.hidden = false;
    const content = $("resultContent");
    if (content) content.classList.add("is-stale");
  }

  // ---------------------------------------------------------------------------
  // الحساب
  // ---------------------------------------------------------------------------
  function showCalcError(html) {
    PLAN = null;
    ME.hidePieceActions();
    clearStaleUi();
    $("resultContent").innerHTML = '<div class="result-error">' + html + "</div>";
  }

  function scrollToResult() {
    const el = $("resultSection");
    if (!el) return;
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }

  function calc(opts) {
    opts = opts || {};
    clearStaleUi();
    const { s, errors: setErrors } = readSettings();
    if (setErrors.length) {
      showCalcError("<strong>راجع إعدادات اللوح والتقطيع:</strong>" + setErrors.map(U.esc).join("<br>"));
      if (opts.scroll) scrollToResult();
      return;
    }
    const { rows, errors } = UI.readRows();
    if (errors.length) {
      showCalcError("<strong>راجع جدول القطع:</strong>" + errors.map(U.esc).join("<br>"));
      if (opts.scroll) scrollToResult();
      return;
    }
    if (!rows.length) {
      showCalcError("<strong>اكتب قطعة واحدة على الأقل.</strong>");
      if (opts.scroll) scrollToResult();
      return;
    }
    const { profiles, errors: profileErrors } = readMaterialProfiles(rows, s);
    if (profileErrors.length) {
      showCalcError("<strong>راجع إعدادات الخامات:</strong>" + profileErrors.map(U.esc).join("<br>"));
      if (opts.scroll) scrollToResult();
      return;
    }
    const groups = new Map();
    rows.forEach(r => {
      const key = r.mat || "بدون خامة";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    });
    const uState = UnitsUI ? UnitsUI.getState() : { workshop: null, units: [], showAccessories: false };
    const unitAcc = (UE && uState.units && uState.units.length)
      ? UE.generateAllUnits(uState.units, uState.workshop, { grooveDist: s.grooveDist, grooveThick: s.grooveThickMm }).accessories
      : null;
    PLAN = {
      sheetL: s.sheetL, sheetW: s.sheetW, trim: s.trim, usableL: s.usableL, usableW: s.usableW,
      price: s.price, kerf: s.kerf, grooveDist: s.grooveDist, grooveThick: s.grooveThick,
      direction: s.direction, rows, groups: [], manual: false,
      workshop: uState.workshop, units: uState.units, showAccessories: uState.showAccessories, accessories: unitAcc,
      signature: projectSignature(), layoutSignature: layoutSignature(), history: []
    };
    groups.forEach((groupRows, gname) => {
      const pieces = [];
      groupRows.forEach(r => {
        for (let k = 0; k < r.n; k++) {
          pieces.push({
            id: r.id + "-" + (k + 1), name: r.name, l: r.l, w: r.w,
            grain: r.grain, edge: r.edge, groove: r.groove,
            edgeType: r.edgeType || "", note: r.note || ""
          });
        }
      });
      const profile = profiles[gname];
      const res = P.pack(pieces, profile.usableL, profile.usableW, s.kerf, s.direction);
      PLAN.groups.push({
        name: gname,
        sheets: res.sheets.map(sh => ({ items: sh.items, tree: sh.tree })),
        tooBig: res.tooBig, runs: res.runs, ...profile
      });
    });
    if (UnitsUI) UnitsUI.updateTabBadges();
    R.renderPlan(PLAN);
    clearStaleUi();
    if (opts.scroll) scrollToResult();
  }

  // ---------------------------------------------------------------------------
  // تطبيق شغلانة محمّلة (بعد التحقق منها)
  // ---------------------------------------------------------------------------
  function setSettingsValues(values) {
    V.SETTING_IDS.forEach(id => {
      const el = $(id);
      if (el) el.value = values[id] === undefined || values[id] === null ? "" : values[id];
    });
  }

  function fillRows(rows, internal) {
    UI.clearRows();
    rows.forEach(r => UI.addRow(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], internal !== false, { edgeType: r[8], unitId: r[9], note: r[10] }));
    UI.captureMaterialSettings();
    UI.syncMaterialSettings();
    UI.updateMaterialSettingPlaceholders();
  }

  function applyProject(p) {
    const snap = {
      settings: UI.readSettingsRaw(), rows: UI.snapshotRows(),
      material: UI.materialSettingsSnapshotObject(), plan: PLAN,
      unitsState: UnitsUI ? UnitsUI.getState() : null
    };
    try {
      setSettingsValues(p);
      fillRows(p.rows, true);
      UI.setMaterialSettings(p.materialSettings || {});
      UI.syncMaterialSettings();
      UI.updateMaterialSettingPlaceholders();
      if (UnitsUI) UnitsUI.setState({ workshop: p.workshop, units: p.units, showAccessories: p.showAccessories });
      IO.clearUndo();
      const box = $("importBox"); if (box) box.hidden = true;
      const exp = $("exportBox"); if (exp) exp.hidden = true;
      clearStaleUi();
      calc();
      if (!PLAN) throw new Error("الحساب لم ينتج خطة.");
      if (p.manual && p.manualPlan && p.manualPlan.length) {
        const settingsByName = new Map(PLAN.groups.map(g => [g.name, {
          sheetL: g.sheetL, sheetW: g.sheetW, price: g.price, trim: g.trim, kerf: g.kerf,
          usableL: g.usableL, usableW: g.usableW, runs: g.runs || 0
        }]));
        PLAN.groups = JSON.parse(JSON.stringify(p.manualPlan)).map(g => ({
          ...g, ...(settingsByName.get(g.name) || {}), tree: null
        }));
        PLAN.manual = true;
        PLAN.history = [];
        R.renderPlan(PLAN);
      }
      return true;
    } catch (err) {
      // رجّع كل حاجة زي ما كانت بدل ما نسيب الصفحة نص مقدّمة ونص قديمة
      setSettingsValues(snap.settings);
      fillRows(snap.rows, true);
      UI.setMaterialSettings(snap.material);
      UI.syncMaterialSettings();
      UI.updateMaterialSettingPlaceholders();
      if (UnitsUI && snap.unitsState) UnitsUI.setState(snap.unitsState, { keepTab: true });
      PLAN = snap.plan;
      if (PLAN) R.renderPlan(PLAN);
      else $("resultContent").innerHTML = "";
      clearStaleUi();
      if (PLAN && !isCurrent()) markStale();
      alert("مش قادر أفتح الشغلانة، رجعت للي كان معروض قبلها. السبب: " + (err && err.message ? err.message : err));
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // تجميع/حفظ/فتح/حذف الشغلانات
  // ---------------------------------------------------------------------------
  function collectProject(name) {
    const uState = UnitsUI ? UnitsUI.getState() : {};
    const proj = {
      app: "herfa-sheet-cutter", v: V.PROJECT_VERSION, name: name || "شغلانة",
      sheetL: $("sheetL").value, sheetW: $("sheetW").value,
      kerf: $("kerf").value, trim: $("trim").value, price: $("price").value,
      direction: $("direction").value, grooveDist: $("grooveDist").value,
      grooveThick: $("grooveThick").value,
      materialSettings: UI.materialSettingsSnapshotObject(),
      workshop: uState.workshop || undefined,
      units: uState.units && uState.units.length ? uState.units : [],
      showAccessories: !!uState.showAccessories,
      rows: UI.snapshotRows()
    };
    // نحفظ الترتيب اليدوي كذلك بشرط إن مفيش حاجة اتغيرت بعد الحساب
    if (PLAN && PLAN.signature === projectSignature()) {
      proj.manualPlan = JSON.parse(JSON.stringify(PLAN.groups));
      proj.manual = !!PLAN.manual;
    }
    return proj;
  }

  function saveProject() {
    const name = (prompt("اسم الشغلانة:") || "").trim();
    if (!name) return;
    const res = Store.putProject(name, collectProject(name));
    if (res.ok) showToast("اتحفظت «" + name + "» في المتصفح ✅");
    else if (!res.cancelled && res.error) alert(res.error);
  }

  function saveProjectFile() {
    const name = (prompt("اسم الشغلانة:", "شغلانة") || "").trim();
    if (!name) return;
    Store.downloadJSON(collectProject(name), name);
    showToast("اتنزّل ملف «" + name + ".json» ✅");
  }

  function openProjectFile(input) {
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      let parsed;
      try { parsed = JSON.parse(reader.result); }
      catch (e) { alert("الملف مش JSON صالح. البيانات الحالية زي ما هي."); return; }
      const { project, error } = V.validateProject(parsed);
      if (error) { alert("مش هفتح الملف: " + error + "\nالبيانات الحالية زي ما هي."); return; }
      if (applyProject(project)) {
        showToast("اتفتحت «" + project.name + "» ✅");
        clearStaleUi();
      }
    };
    reader.onerror = function () { alert("مش قادر أقرأ الملف."); };
    reader.readAsText(file);
  }

  function loadProject() {
    const name = $("projectList").value;
    if (!name) { alert("اختار شغلانة محفوظة الأول."); return; }
    const p = Store.getProject(name);
    if (!p) { alert("الشغلانة مش موجودة."); return; }
    const { project, error } = V.validateProject(p);
    if (error) { alert("الشغلانة المحفوظة تالفة: " + error); return; }
    if (applyProject(project)) {
      showToast("اتفتحت «" + project.name + "» ✅");
      clearStaleUi();
    }
  }

  function deleteProject() {
    const name = $("projectList").value;
    if (!name) { alert("اختار شغلانة محفوظة الأول."); return; }
    if (!confirm("أمسح «" + name + "»؟")) return;
    const res = Store.removeProject(name);
    if (!res.ok) { alert(res.error); return; }
    showToast("اتمسحت «" + name + "».");
  }

  function setSheetSize(length, width) {
    const sheetL = $("sheetL"), sheetW = $("sheetW");
    sheetL.value = length;
    sheetW.value = width;
    sheetL.dispatchEvent(new Event("input", { bubbles: true }));
    sheetW.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function newProject() {
    if (!confirm("هتبدأ شغلانة جديدة وترجع للقطع والإعدادات الافتراضية. تكمل؟")) return;
    setSettingsValues(DEFAULTS);
    UI.loadDefaults();
    UI.setMaterialSettings({});
    UI.syncMaterialSettings();
    UI.updateMaterialSettingPlaceholders();
    if (UnitsUI) UnitsUI.resetToDefaults();
    IO.clearUndo();
    const imp = $("importBox"); if (imp) imp.hidden = true;
    const exp = $("exportBox"); if (exp) exp.hidden = true;
    clearStaleUi();
    calc({ scroll: false });
    showToast("شغلانة جديدة جاهزة — عدّل القطع واضغط «احسب التقطيع».");
  }

  // ---------------------------------------------------------------------------
  // مراقبة تغيّر المدخلات
  // ---------------------------------------------------------------------------
  function bindInputWatch() {
    const handler = e => {
      const target = e.target;
      if (!target || !target.closest) return;
      if (target.closest(".topbar")) return;
      UI.captureMaterialSettings();
      if (["sheetL", "sheetW", "price"].includes(target.id)) UI.updateMaterialSettingPlaceholders();
      if (!PLAN) return;
      const sameLayout = PLAN.layoutSignature === layoutSignature();
      if (sameLayout && refreshPlanMetadata()) {
        R.renderPlan(PLAN);
        clearStaleUi();
        return;
      }
      markStale();
    };
    const app = $("app");
    app.addEventListener("input", handler);
    app.addEventListener("change", handler);
  }

  function openPrintOptions() {
    const dlg = $("printOptionsDialog");
    if (!dlg || !dlg.showModal) {
      Print.printPlan();
      return;
    }
    dlg.showModal();
    const confirmBtn = $("confirmPrintBtn");
    if (confirmBtn) confirmBtn.focus({ preventScroll: true });
  }

  function closePrintOptions() {
    const dlg = $("printOptionsDialog");
    if (dlg && dlg.open) dlg.close();
  }

  function bindPrintOptionsDialog() {
    const dlg = $("printOptionsDialog");
    if (!dlg) return;
    const packWrap = $("printPackOptWrap");
    const updatePackVisibility = () => {
      const checked = dlg.querySelector('input[name="printMode"]:checked');
      if (packWrap) packWrap.hidden = !(checked && checked.value === "sheets_only");
    };
    dlg.addEventListener("change", updatePackVisibility);
    dlg.addEventListener("click", e => { if (e.target === dlg) closePrintOptions(); });
    if ($("printOptCloseBtn")) $("printOptCloseBtn").addEventListener("click", closePrintOptions);
    if ($("printOptCancelBtn")) $("printOptCancelBtn").addEventListener("click", closePrintOptions);
    if ($("confirmPrintBtn")) {
      $("confirmPrintBtn").addEventListener("click", () => {
        const checked = dlg.querySelector('input[name="printMode"]:checked');
        const mode = checked ? checked.value : "full";
        const packMultiple = !!($("printPackMultiple") && $("printPackMultiple").checked);
        closePrintOptions();
        Print.printPlan({ mode, packMultiple });
      });
    }
    updatePackVisibility();
  }

  function bindActions() {
    const calcBtn = $("calcBtn");
    if (calcBtn) calcBtn.addEventListener("click", () => calc({ scroll: true }));
    bindPrintOptionsDialog();

    document.addEventListener("click", e => {
      const preset = e.target.closest("[data-preset]");
      if (preset) {
        const [l, w] = preset.dataset.preset.split(",");
        setSheetSize(l, w);
        return;
      }
      const actionEl = e.target.closest("[data-action]");
      if (!actionEl) return;
      const action = actionEl.dataset.action;
      switch (action) {
        case "save-local": saveProject(); break;
        case "load-project": loadProject(); break;
        case "delete-project": deleteProject(); break;
        case "save-file": saveProjectFile(); break;
        case "open-file": $("projectFile").click(); break;
        case "new-project": newProject(); break;
        case "export-excel": IO.exportExcel(); break;
        case "toggle-import": IO.toggleImport(); break;
        case "undo-import": IO.undoImport(); break;
        case "copy-export": IO.copyExport(); break;
        case "do-import": IO.doImport(); break;
        case "print-plan":
          if (!PLAN) { alert("احسب التقطيع الأول عشان نجهّز الخطة للطباعة."); break; }
          if (!isCurrent()) {
            showToast("المدخلات اتغيرت من آخر حساب — اضغط «احسب التقطيع» الأول قبل الطباعة.");
            $("calcBtn").focus({ preventScroll: false });
            calc({ scroll: true });
            break;
          }
          openPrintOptions();
          break;
        case "print-labels": Print.printLabels(); break;
        case "recalc": calc({ scroll: true }); break;
        case "back-auto": calc(); break;
        case "undo-manual": ME.undoManual(); break;
        case "close-zoom": R.closeZoom(); break;
        default: break;
      }
    });

    const fileInput = $("projectFile");
    if (fileInput) fileInput.addEventListener("change", () => openProjectFile(fileInput));
  }

  // ---------------------------------------------------------------------------
  // التهيئة
  // ---------------------------------------------------------------------------
  function init() {
    UI.init();
    R.init();
    ME.init({
      getPlan: () => PLAN,
      isCurrent: () => isCurrent(),
      render: () => R.renderPlan(PLAN),
      toast: showToast
    });
    IO.init({ toast: showToast, rowsReplaced: () => { if (UnitsUI) UnitsUI.updateTabBadges(); calc(); } });
    Store.init({ toast: showToast });
    if (UnitsUI) {
      UnitsUI.init({
        toast: showToast,
        getSettingsRaw: () => UI.readSettingsRaw(),
        onUnitsChanged: opts => {
          if (opts && opts.recalc) calc({ scroll: false });
          else if (PLAN) markStale();
        },
        onWorkshopChanged: () => {
          if (PLAN) {
            refreshPlanMetadata();
            R.renderPlan(PLAN);
          }
        },
        onAccessoriesToggled: () => {
          if (PLAN) {
            PLAN.showAccessories = UnitsUI.getState().showAccessories;
            R.renderPlan(PLAN);
          }
        }
      });
    }
    Print.init({
      getPlan: () => PLAN,
      readRows: () => UI.readRows(),
      getGroove: () => {
        const raw = UI.readSettingsRaw();
        const d = U.num(raw.grooveDist), t = U.num(raw.grooveThick);
        return { dist: raw.grooveDist !== "" && isFinite(d) && d >= 0 ? d : NaN,
          thickMm: raw.grooveThick !== "" && isFinite(t) && t >= 0 ? t : NaN };
      }
    });
    bindInputWatch();
    bindActions();
    calc();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  root.Herfa.app = {
    calc, applyProject, collectProject, isCurrent, refreshPlanMetadata,
    getPlan: () => PLAN, showToast
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
