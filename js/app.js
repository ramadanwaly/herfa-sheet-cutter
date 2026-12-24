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
  const Dialog = root.Herfa.dialog;
  const $ = id => document.getElementById(id);
  const DEFAULTS = {
    sheetL: "244", sheetW: "122", kerf: "3", trim: "1", price: "",
    grooveDist: "1", grooveThick: "6", direction: "auto", cutObjective: "sheets"
  };

  const DRAFT_KEY = "herfa-cutter-draft";
  const THEME_KEY = "herfa-theme";

  let PLAN = null;
  let toastTimer = null;
  let draftTimer = null;
  let dirty = false;      // فيه تعديلات مش محفوظة في شغلانة
  let draftOk = true;     // آخر حفظ تلقائي للمسودة نجح
  let draftFailed = false;
  let INPUT_ISSUES = []; // أخطاء الإدخال الحالية (خانة + رسالة)
  let inputIssueIndex = 0;
  const FLOW_STEPS = ["pieces", "sheet", "plan"];
  let FLOW_STEP = "pieces";
  let applyCalcBarHeight = null;
  const GLOBAL_FIELDS = ["sheetL", "sheetW", "price"];
  // قرارات الخامات المتشابهة في نفس الشغلانة: أزواج المستخدم قال عليها «خامتين مختلفتين».
  // بتترجع فاضية مع شغلانة جديدة/مثال/فتح شغلانة، وبتتحفظ مع الشغلانة والمسودة.
  let materialDecisions = new Set();
  let calcRun = 0;
  let scopeApplying = false;   // جاري تطبيق تغيير إعداد عام (نمنع تحديث الخطة من الأحداث الوسيطة)
  let scopeBusy = false;       // فيه سؤال نطاق مفتوح
  let pendingMaterialChange = null; // تغيير نطاق هيظهر في بطاقة التكلفة بعد الحساب
  const globalCommitted = Object.create(null); // آخر قيم إعدادات عامة مطبقة فعلاً

  // ---------------------------------------------------------------------------
  // إشعارات
  // ---------------------------------------------------------------------------
  function showToast(msg, action) {
    const t = $("toast");
    if (!t) return;
    clearTimeout(toastTimer);
    t.textContent = "";
    const text = document.createElement("span");
    text.className = "toast-msg";
    text.textContent = msg;
    t.appendChild(text);
    t.classList.toggle("has-action", !!action);
    if (action) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toast-action";
      btn.textContent = action.label;
      btn.addEventListener("click", () => {
        clearTimeout(toastTimer);
        t.classList.remove("show", "has-action");
        t.textContent = "";
        action.onClick();
      }, { once: true });
      t.appendChild(btn);
    }
    t.classList.add("show");
    toastTimer = setTimeout(() => {
      t.classList.remove("show", "has-action");
      t.textContent = "";
    }, action ? 7000 : 3600);
  }

  // ---------------------------------------------------------------------------
  // المسودة التلقائية: أي تعديل بيتحفظ في المتصفح، ولو قفلت الصفحة تقدر تكمل
  // ---------------------------------------------------------------------------
  function readDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && parsed.project ? parsed : null;
    } catch (e) { return null; }
  }

  function writeDraftNow() {
    if (!dirty) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), project: collectProject("مسودة") }));
      draftOk = true;
      draftFailed = false;
      updateAutosaveIndicator();
    } catch (e) {
      draftOk = false;
      if (!draftFailed) {
        draftFailed = true;
        showToast("مش قادر أحفظ المسودة تلقائيًا (التخزين ممتلئ؟) — احفظ الشغلانة كملف.");
      }
    }
  }

  function scheduleDraftSave() {
    dirty = true;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(writeDraftNow, 700);
  }

  function clearDraft() {
    dirty = false;
    draftOk = true;
    draftFailed = false;
    clearTimeout(draftTimer);
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
    const banner = $("draftBanner");
    if (banner) banner.hidden = true;
    updateAutosaveIndicator();
  }

  // مؤشر صغير دائم: آخر حفظ تلقائي إمتى (بيتحدث كل نص دقيقة)
  function relativeSaveTime(ts) {
    const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (sec < 45) return "دلوقتي";
    const min = Math.max(1, Math.round(sec / 60));
    if (min === 1) return "من دقيقة";
    if (min === 2) return "من دقيقتين";
    if (min <= 10) return "من " + min + " دقايق";
    return "من " + min + " دقيقة";
  }

  function updateAutosaveIndicator() {
    const el = $("autosaveIndicator");
    if (!el) return;
    const draft = readDraft();
    if (!draft || !draft.savedAt) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = "آخر حفظ تلقائي: " + relativeSaveTime(draft.savedAt);
    try { el.title = new Date(draft.savedAt).toLocaleString("ar-EG-u-nu-latn"); } catch (e) { el.title = ""; }
  }

  function renderDraftBanner() {
    const banner = $("draftBanner");
    if (!banner) return;
    const draft = readDraft();
    if (!draft) { banner.hidden = true; return; }
    let when = "";
    try {
      when = new Date(draft.savedAt).toLocaleString("ar-EG-u-nu-latn", {
        hour: "2-digit", minute: "2-digit", day: "numeric", month: "short"
      });
    } catch (e) {}
    const rows = Array.isArray(draft.project.rows) ? draft.project.rows.length : 0;
    const units = Array.isArray(draft.project.units) ? draft.project.units.length : 0;
    banner.innerHTML = '<span class="draft-text"><svg class="icon" aria-hidden="true"><use href="#i-undo"/></svg>'
      + "<span>لقينا شغل محفوظ تلقائياً" + (when ? " (" + U.esc(when) + ")" : "")
      + " · " + rows + " قطعة" + (units ? " · " + units + " وحدة" : "") + ".</span></span>"
      + '<span class="draft-actions">'
      + '<button type="button" class="btn btn-primary btn-sm" data-action="restore-draft">استكمال الشغل</button>'
      + '<button type="button" class="btn btn-quiet btn-sm" data-action="discard-draft">ابدأ من جديد</button>'
      + "</span>";
    banner.hidden = false;
    updateAutosaveIndicator();
  }

  // ---------------------------------------------------------------------------
  // الوضع الليلي
  // ---------------------------------------------------------------------------
  function currentTheme() {
    return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  }

  function applyTheme(theme, persist) {
    if (theme === "dark") document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    if (persist) {
      try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
    }
    const dark = theme === "dark";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#16120E" : "#F3EDE2");
    const btn = $("themeToggle");
    if (!btn) return;
    btn.setAttribute("aria-pressed", dark ? "true" : "false");
    btn.setAttribute("aria-label", dark ? "الوضع النهاري" : "الوضع الليلي");
    btn.title = dark ? "الوضع النهاري" : "الوضع الليلي";
    const use = btn.querySelector("use");
    if (use) use.setAttribute("href", dark ? "#i-sun" : "#i-moon");
  }

  function initTheme() {
    const btn = $("themeToggle");
    applyTheme(currentTheme(), false);
    if (btn) btn.addEventListener("click", () => {
      const next = currentTheme() === "dark" ? "light" : "dark";
      applyTheme(next, true);
    });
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
      const own = settings[name] || {};
      const has = key => String(own[key] === undefined || own[key] === null ? "" : own[key]).trim() !== "";
      profiles[name] = Object.assign({}, result.profile, {
        priceIsOverride: has("price"),
        sizeIsOverride: has("sheetL") || has("sheetW")
      });
    });
    return { profiles, errors };
  }

  function projectSignature() {
    const materials = UI.materialSettingsSnapshot();
    const uState = UnitsUI ? UnitsUI.getState() : null;
    return JSON.stringify([
      $("sheetL").value, $("sheetW").value, $("kerf").value, $("trim").value,
      $("price").value, $("direction").value, $("cutObjective").value,
      $("grooveDist").value, $("grooveThick").value,
      UI.snapshotRows(), materials, uState
    ]);
  }

  function layoutSignature() {
    const { rows, errors } = UI.readRows();
    const settings = ["sheetL", "sheetW", "kerf", "trim", "direction", "cutObjective"].map(id => $(id).value);
    const materialSizes = UI.materialSettingsSnapshot().map(([name, sheetL, sheetW]) => [name, sheetL, sheetW]);
    const pieces = errors.length
      ? UI.snapshotRows().map(r => r.slice(1, 6))
      : rows.map(r => [r.id, r.l, r.w, r.n, r.mat, r.grain]);
    return JSON.stringify([settings, materialSizes, pieces]);
  }

  function isCurrent() {
    // وحدات لسه قطعها مش مدموجة = الخطة مش مطابقة للمدخلات مهما اتشبهت التوقيعات
    if (UnitsUI && UnitsUI.hasPendingUnits && UnitsUI.hasPendingUnits()) return false;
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

  function setResultDimmed(on) {
    const content = $("resultContent");
    if (content) content.classList.toggle("is-stale", !!on);
  }

  // إشارة بصرية قصيرة إن تحديث آمن (سعر/تكلفة) حصل فورًا
  function flashSafeUpdate(target) {
    if (!target) return;
    const isPrice = target.id === "price"
      || (target.classList && target.classList.contains("material-price"));
    if (!isPrice) return;
    const kpi = document.querySelector("#resultContent .kpi-cost");
    if (!kpi) return;
    kpi.classList.remove("is-safe-updated");
    void kpi.offsetWidth;
    kpi.classList.add("is-safe-updated");
    const badge = document.createElement("span");
    badge.className = "kpi-live-badge";
    badge.textContent = "اتحدّث فورًا";
    kpi.appendChild(badge);
    setTimeout(() => {
      kpi.classList.remove("is-safe-updated");
      if (badge.parentNode) badge.remove();
    }, 1800);
  }

  // ---------------------------------------------------------------------------
  // أخطاء الإدخال: الخطة القديمة تفضل معروضة، والخانة الغلط بتتعلم بالأحمر
  // ---------------------------------------------------------------------------
  const SETTING_ERROR_FIELDS = [
    ["طول اللوح", "sheetL"], ["عرض اللوح", "sheetW"], ["سمك الشفرة", "kerf"],
    ["تنظيف/قص حروف اللوح", "trim"], ["سعر اللوح", "price"],
    ["بعد مفحار الظهر", "grooveDist"], ["تخانة المفحار", "grooveThick"],
    ["اتجاه التقطيع", "direction"], ["طريقة التوزيع", "cutObjective"]
  ];

  function settingTargetForError(message) {
    if (/تنظيف الحروف أكبر/.test(message)) return $("trim");
    const hit = SETTING_ERROR_FIELDS.find(([label]) => String(message).startsWith(label));
    return hit ? $(hit[1]) : null;
  }

  // بترجع كل أخطاء الإدخال الحالية بالترتيب: صفوف جدول القطع الأول، بعدها الإعدادات.
  function collectInputIssues() {
    document.querySelectorAll(".settings-card .is-invalid").forEach(el => {
      el.classList.remove("is-invalid");
      el.removeAttribute("aria-invalid");
    });
    const issues = [];
    if (UI.liveValidateRows) issues.push(...UI.liveValidateRows());
    const { errors } = V.parseSettings(UI.readSettingsRaw());
    errors.forEach(message => {
      const input = settingTargetForError(message);
      if (input) {
        input.classList.add("is-invalid");
        input.setAttribute("aria-invalid", "true");
      }
      issues.push({ source: "settings", input, message });
    });
    return issues;
  }

  function sameIssue(a, b) {
    return !!(a && b && a.input === b.input && a.message === b.message);
  }

  function renderInputIssueBanner() {
    const banner = $("inputErrorBanner");
    if (!banner) return;
    if (!INPUT_ISSUES.length) { banner.hidden = true; banner.textContent = ""; return; }
    if (inputIssueIndex >= INPUT_ISSUES.length) inputIssueIndex = 0;
    if (inputIssueIndex < 0) inputIssueIndex = 0;
    const issue = INPUT_ISSUES[inputIssueIndex];
    const counter = INPUT_ISSUES.length > 1
      ? '<span class="input-error-count">(' + (inputIssueIndex + 1) + " من " + INPUT_ISSUES.length + ") · اضغط للتنقل</span>"
      : "";
    banner.innerHTML = '<button type="button" class="input-error-link" data-action="focus-input-error">'
      + '<svg class="icon" aria-hidden="true"><use href="#i-alert"/></svg>'
      + '<span class="input-error-text"><strong>في خطأ في الإدخال، دي آخر نتيجة سليمة</strong>'
      + "<span>" + U.esc(issue.message) + "</span>" + counter + "</span>"
      + '<span class="input-error-go">روح للخانة</span></button>';
    banner.hidden = false;
    // شريط «النتيجة قديمة» مش محتاج يظهر معاه — رسالة الخطأ أوضح
    const stale = $("staleBanner");
    if (stale) stale.hidden = true;
  }

  function updateInputIssueBanner(issues) {
    const previous = INPUT_ISSUES[inputIssueIndex];
    INPUT_ISSUES = issues || [];
    if (!INPUT_ISSUES.length) {
      inputIssueIndex = 0;
      renderInputIssueBanner();
      if (PLAN && !isCurrent()) markStale();
      return;
    }
    if (previous) {
      const idx = INPUT_ISSUES.findIndex(it => sameIssue(it, previous));
      inputIssueIndex = idx >= 0 ? idx : Math.min(inputIssueIndex, INPUT_ISSUES.length - 1);
    } else {
      inputIssueIndex = 0;
    }
    renderInputIssueBanner();
  }

  function focusInputIssue(issue) {
    if (!issue) return;
    if (issue.source === "rows" && UnitsUI) UnitsUI.switchTab("pieces");
    if (issue.input) {
      const panel = issue.input.closest && issue.input.closest("[data-flow-panel]");
      if (panel) setFlowStep(panel.dataset.flowPanel);
      else if (issue.source === "settings") setFlowStep("sheet");
      else if (issue.source === "rows") setFlowStep("pieces");
    }
    if (!issue.input) return;
    try { issue.input.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
    issue.input.focus({ preventScroll: true });
    if (issue.input.select) issue.input.select();
  }

  // مشكلة مانعة للحساب من غير خانة محددة (مفيش قطع، إعدادات خامة تالفة...)
  function reportBlockingProblem(message) {
    ME.hidePieceActions();
    updateInputIssueBanner([{ source: "general", input: null, message }]);
    if (PLAN) { setResultDimmed(true); return; }
    clearStaleUi();
    const last = $("calcLast");
    if (last) last.hidden = true;
    $("resultContent").innerHTML = '<div class="result-error">' + U.esc(message) + "</div>";
  }

  function updateCalcLast() {
    const el = $("calcLast");
    if (!el) return;
    if (!PLAN) { el.hidden = true; return; }
    const sheets = PLAN.groups.reduce((n, g) => n + g.sheets.length, 0);
    const pieces = PLAN.rows.reduce((n, r) => n + (r.n || 0), 0);
    const sheetsWord = sheets === 1 ? "لوح واحد" : sheets === 2 ? "لوحين" : (sheets <= 10 ? sheets + " ألواح" : sheets + " لوح");
    el.hidden = false;
    el.textContent = "آخر حساب: " + sheetsWord + " · " + pieces + " قطعة";
  }

  function setFlowStep(step, opts) {
    opts = opts || {};
    if (!FLOW_STEPS.includes(step)) return;
    FLOW_STEP = step;
    document.querySelectorAll("[data-flow-panel]").forEach(el => {
      el.hidden = el.dataset.flowPanel !== step;
    });
    document.querySelectorAll("#flowSteps [data-flow-step]").forEach(btn => {
      const active = btn.dataset.flowStep === step;
      btn.classList.toggle("is-active", active);
      if (active) btn.setAttribute("aria-current", "step");
      else btn.removeAttribute("aria-current");
    });
    const bar = $("calcBar");
    if (bar) bar.hidden = step === "plan";
    if (applyCalcBarHeight) applyCalcBarHeight();
    if (opts.scroll) {
      const target = step === "plan" ? $("resultSection")
        : step === "sheet" ? $("stepSheetPanel") : $("stepPiecesPanel");
      if (target && target.scrollIntoView) {
        const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        try { target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); } catch (e) {}
      }
    }
  }

  function scrollToResult() {
    const el = $("resultSection");
    if (!el) return;
    if (FLOW_STEP !== "plan") setFlowStep("plan");
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }

  // «إضافة قطعة» من الشريط الثابت: يفتح تبويب القطع ويضيف صف جاهز للكتابة
  function addPieceFromBar() {
    setFlowStep("pieces", { scroll: true });
    if (UnitsUI) UnitsUI.switchTab("pieces");
    const row = UI.addRow();
    if (!row) return;
    const name = row.querySelector(".name");
    if (name) name.focus({ preventScroll: true });
    try { row.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (e) {}
  }

  // «روح للنتيجة»: ينزل لخطة التقطيع لو موجودة، وإلا يوضح إن لسه مفيش نتيجة
  function goToResult() {
    if (!PLAN) { showToast("لسه مفيش نتيجة — اضغط «احسب التقطيع» الأول."); return; }
    scrollToResult();
  }

  // ارتفاع الشريط الثابت بيتقاس ويتحط في CSS عشان يبقى للمحتوى padding سفلي بقده
  function watchCalcBarHeight() {
    const bar = $("calcBar");
    if (!bar) return;
    const apply = () => {
      const h = Math.ceil(bar.getBoundingClientRect().height);
      document.documentElement.style.setProperty("--calc-bar-h", h + "px");
    };
    applyCalcBarHeight = apply;
    apply();
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(apply).observe(bar);
    else window.addEventListener("resize", apply);
  }

  // ---------------------------------------------------------------------------
  // الخامات المتشابهة: قرار إلزامي قبل الحساب (مش تحذير إرشادي)
  // ---------------------------------------------------------------------------
  function setMaterialDecisions(list) {
    materialDecisions = new Set();
    (Array.isArray(list) ? list : []).forEach(key => {
      if (typeof key === "string" && key) materialDecisions.add(key);
    });
  }

  function clearDecisionsForName(name) {
    const norm = U.normalizeMaterialName(name);
    if (!norm) return;
    Array.from(materialDecisions).forEach(key => {
      if (key.split("\u0001").includes(norm)) materialDecisions.delete(key);
    });
  }

  function undecidedSimilarPairs() {
    const { rows } = UI.readRows();
    const names = rows.map(r => String(r.mat || "").trim()).filter(Boolean);
    return U.findSimilarMaterialPairs(names).filter(p => !materialDecisions.has(p.key));
  }

  async function resolveSimilarMaterials() {
    while (true) {
      const pairs = undecidedSimilarPairs();
      if (!pairs.length) return { ok: true };
      const pair = pairs[0];
      let res = null;
      try {
        res = await Dialog.choose({
          title: "خامتين شبه بعض",
          message: "الخامتين دول شبه بعض: " + pair.a + " / " + pair.b + ". نفس الخامة ولا خامتين؟",
          choices: [
            { value: "merge", label: "نفس الخامة، وحّد الاسم", primary: true },
            { value: "keep", label: "خامتين مختلفتين، كمّل زي ما هما" }
          ],
          cancelLabel: "إلغاء الحساب"
        });
      } catch (e) { res = null; }
      if (!res || !res.choice) return { ok: false, cancelled: true };
      if (res.choice === "merge") {
        clearDecisionsForName(pair.a);
        clearDecisionsForName(pair.b);
        UI.mergeMaterialName(pair.b, pair.a);
        UI.captureMaterialSettings();
        UI.syncMaterialSettings();
        UI.updateMaterialSettingPlaceholders();
        updateSampleBanner();
        scheduleDraftSave();
        continue;
      }
      if (res.choice === "keep") {
        materialDecisions.add(pair.key);
        scheduleDraftSave();
        continue;
      }
      return { ok: false, cancelled: true };
    }
  }

  async function calc(opts) {
    opts = opts || {};
    const runId = ++calcRun;
    const issues = collectInputIssues();
    updateInputIssueBanner(issues);
    if (issues.length) {
      // آخر خطة سليمة تفضل معروضة زي ما هي
      setResultDimmed(!!PLAN);
      if (opts.focusError) focusInputIssue(issues[0]);
      return false;
    }
    // لو فيه قيمة عامة مكتوبة لسه محتاجة قرار نطاق (مثلاً ضغط Ctrl+Enter قبل الخروج من الحقل)
    const pendingGlobal = GLOBAL_FIELDS.filter(id => $(id) && $(id).value !== globalCommitted[id]);
    if (pendingGlobal.length) {
      const ok = await commitGlobalFields(pendingGlobal, { deferPlan: true });
      if (runId !== calcRun) return false;
      if (!ok) return false;
    }
    if (undecidedSimilarPairs().length) {
      const sim = await resolveSimilarMaterials();
      if (runId !== calcRun) return false;
      if (!sim.ok) {
        if (PLAN) markStale();
        showToast("الحساب اتلغى — الخامات الشبيهة محتاجة قرار الأول.");
        return false;
      }
    }
    const freshIssues = collectInputIssues();
    updateInputIssueBanner(freshIssues);
    if (freshIssues.length) {
      setResultDimmed(!!PLAN);
      if (opts.focusError) focusInputIssue(freshIssues[0]);
      return false;
    }
    clearStaleUi();
    const { s } = readSettings();
    const { rows } = UI.readRows();
    if (!rows.length) {
      reportBlockingProblem("اكتب قطعة واحدة على الأقل.");
      return false;
    }
    const { profiles, errors: profileErrors } = readMaterialProfiles(rows, s);
    if (profileErrors.length) {
      reportBlockingProblem("راجع إعدادات الخامات: " + profileErrors.join(" "));
      return false;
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
      direction: s.direction, cutObjective: s.cutObjective, rows, groups: [], manual: false,
      workshop: uState.workshop, units: uState.units, showAccessories: uState.showAccessories, accessories: unitAcc,
      signature: projectSignature(), layoutSignature: layoutSignature(), history: []
    };
    if (pendingMaterialChange) {
      PLAN.materialChange = pendingMaterialChange;
      pendingMaterialChange = null;
    }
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
      const res = P.pack(pieces, profile.usableL, profile.usableW, s.kerf, s.direction, {
        objective: s.cutObjective,
        minOffcutCm: uState.workshop ? uState.workshop.minOffcutCm : undefined
      });
      PLAN.groups.push({
        name: gname,
        sheets: res.sheets.map(sh => ({ items: sh.items, tree: sh.tree })),
        tooBig: res.tooBig, runs: res.runs, ...profile
      });
    });
    if (UnitsUI) UnitsUI.updateTabBadges();
    R.renderPlan(PLAN);
    updateCalcLast();
    clearStaleUi();
    if (opts.scroll) scrollToResult();
    if (opts.enterCut && narrowScreen()) startMobileCutFromPlan();
    return true;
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

  async function applyProject(p, options) {
    options = options || {};
    if (R.stopMobileCut) R.stopMobileCut({ clearSession: true });
    const snap = {
      settings: UI.readSettingsRaw(), rows: UI.snapshotRows(),
      material: UI.materialSettingsSnapshotObject(), plan: PLAN,
      unitsState: UnitsUI ? UnitsUI.getState() : null,
      decisions: Array.from(materialDecisions),
      globals: Object.assign({}, globalCommitted),
      sampleBanner: $("sampleBanner") ? $("sampleBanner").hidden : true
    };
    try {
      setSettingsValues(p);
      fillRows(p.rows, true);
      UI.setMaterialSettings(p.materialSettings || {});
      UI.syncMaterialSettings();
      UI.updateMaterialSettingPlaceholders();
      if (UnitsUI) UnitsUI.setState({ workshop: p.workshop, units: p.units, showAccessories: p.showAccessories });
      setMaterialDecisions(p.materialDecisions);
      snapshotCommittedGlobals();
      IO.clearUndo();
      const box = $("importBox"); if (box) box.hidden = true;
      const exp = $("exportBox"); if (exp) exp.hidden = true;
      clearStaleUi();
      const ok = await calc();
      if (!ok || !PLAN) throw new Error("الحساب لم ينتج خطة.");
      if (p.manual && p.manualPlan && p.manualPlan.length) {
        const settingsByName = new Map(PLAN.groups.map(g => [g.name, {
          sheetL: g.sheetL, sheetW: g.sheetW, price: g.price, trim: g.trim, kerf: g.kerf,
          usableL: g.usableL, usableW: g.usableW, runs: g.runs || 0,
          priceIsOverride: !!g.priceIsOverride, sizeIsOverride: !!g.sizeIsOverride
        }]));
        PLAN.groups = JSON.parse(JSON.stringify(p.manualPlan)).map(g => ({
          ...g, ...(settingsByName.get(g.name) || {}), tree: null
        }));
        PLAN.manual = true;
        PLAN.history = [];
        R.renderPlan(PLAN);
      }
      updateSampleBanner();
      if (options.enterCut !== false && narrowScreen()) startMobileCutFromPlan();
      return true;
    } catch (err) {
      // رجّع كل حاجة زي ما كانت بدل ما نسيب الصفحة نص مقدّمة ونص قديمة
      setSettingsValues(snap.settings);
      fillRows(snap.rows, true);
      UI.setMaterialSettings(snap.material);
      UI.syncMaterialSettings();
      UI.updateMaterialSettingPlaceholders();
      if (UnitsUI && snap.unitsState) UnitsUI.setState(snap.unitsState, { keepTab: true });
      setMaterialDecisions(snap.decisions);
      GLOBAL_FIELDS.forEach(id => { if (snap.globals[id] !== undefined) globalCommitted[id] = snap.globals[id]; });
      const banner = $("sampleBanner"); if (banner) banner.hidden = snap.sampleBanner;
      PLAN = snap.plan;
      if (PLAN) R.renderPlan(PLAN);
      else $("resultContent").innerHTML = "";
      clearStaleUi();
      if (PLAN && !isCurrent()) markStale();
      showToast("مش قادر أفتح الشغلانة، رجعت للي كان معروض قبلها. السبب: " + (err && err.message ? err.message : err));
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
      direction: $("direction").value, cutObjective: $("cutObjective").value,
      grooveDist: $("grooveDist").value,
      grooveThick: $("grooveThick").value,
      materialSettings: UI.materialSettingsSnapshotObject(),
      workshop: uState.workshop || undefined,
      units: uState.units && uState.units.length ? uState.units : [],
      showAccessories: !!uState.showAccessories,
      materialDecisions: Array.from(materialDecisions),
      rows: UI.snapshotRows()
    };
    // نحفظ الترتيب اليدوي كذلك بشرط إن مفيش حاجة اتغيرت بعد الحساب
    if (PLAN && PLAN.signature === projectSignature()) {
      proj.manualPlan = JSON.parse(JSON.stringify(PLAN.groups));
      proj.manual = !!PLAN.manual;
    }
    return proj;
  }

  async function saveProject() {
    const name = await Dialog.prompt("اسم الشغلانة:", {
      title: "حفظ الشغلانة", placeholder: "مثال: مطبخ العميل", confirmLabel: "حفظ"
    });
    if (!name) return;
    if (Store.getProject(name)) {
      const ok = await Dialog.confirm("فيه شغلانة محفوظة بنفس الاسم «" + name + "». أستبدلها؟", {
        title: "استبدال شغلانة؟", confirmLabel: "استبدل", danger: true
      });
      if (!ok) return;
    }
    const res = Store.putProject(name, collectProject(name), { overwrite: true });
    if (res.ok) { clearDraft(); showToast("اتحفظت «" + name + "» في المتصفح ✅"); }
    else if (!res.cancelled && res.error) showToast(res.error);
  }

  async function saveProjectFile() {
    const name = await Dialog.prompt("اسم الشغلانة:", {
      title: "حفظ كملف شغلانة", value: "شغلانة", confirmLabel: "تنزيل الملف"
    });
    if (!name) return;
    Store.downloadJSON(collectProject(name), name);
    clearDraft();
    showToast("اتنزّل ملف الشغلانة «" + name + ".json» ✅");
  }

  function openProjectFile(input) {
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async function () {
      let parsed;
      try { parsed = JSON.parse(reader.result); }
      catch (e) { showToast("ملف الشغلانة مش صالح. البيانات الحالية زي ما هي."); return; }
      const { project, error } = V.validateProject(parsed);
      if (error) { showToast("مش هفتح الملف: " + error); return; }
      if (await applyProject(project)) {
        clearDraft();
        showToast("اتفتحت «" + project.name + "» ✅");
        clearStaleUi();
      }
    };
    reader.onerror = function () { showToast("مش قادر أقرأ الملف."); };
    reader.readAsText(file);
  }

  async function loadProject() {
    const name = $("projectList").value;
    if (!name) { showToast("اختار شغلانة محفوظة الأول."); return; }
    const p = Store.getProject(name);
    if (!p) { showToast("الشغلانة مش موجودة."); return; }
    const { project, error } = V.validateProject(p);
    if (error) { showToast("الشغلانة المحفوظة تالفة: " + error); return; }
    if (await applyProject(project)) {
      clearDraft();
      showToast("اتفتحت «" + project.name + "» ✅");
      clearStaleUi();
    }
  }

  async function deleteProject() {
    const name = $("projectList").value;
    if (!name) { showToast("اختار شغلانة محفوظة الأول."); return; }
    const ok = await Dialog.confirm("أمسح «" + name + "» من الشغلانات المحفوظة؟", {
      title: "حذف شغلانة", confirmLabel: "امسح", danger: true
    });
    if (!ok) return;
    const backup = Store.getProject(name);
    const res = Store.removeProject(name);
    if (!res.ok) { showToast(res.error); return; }
    showToast("اتمسحت «" + name + "».", {
      label: "تراجع",
      onClick: () => {
        if (!backup) return;
        const back = Store.putProject(name, backup, { overwrite: true });
        showToast(back.ok ? "رجعت «" + name + "» ✅" : (back.error || "مش قادر أرجعها."));
      }
    });
  }

  function setSheetSize(length, width) {
    const sheetL = $("sheetL"), sheetW = $("sheetW");
    sheetL.value = length;
    sheetW.value = width;
    sheetL.dispatchEvent(new Event("input", { bubbles: true }));
    sheetW.dispatchEvent(new Event("input", { bubbles: true }));
  }

  async function newProject() {
    const ok = await Dialog.confirm("هتبدأ شغلانة جديدة فاضية وترجع للإعدادات الافتراضية. تكمل؟", {
      title: "شغلانة جديدة", confirmLabel: "ابدأ جديدة"
    });
    if (!ok) return;
    if (R.stopMobileCut) R.stopMobileCut({ clearSession: true });
    setSettingsValues(DEFAULTS);
    setMaterialDecisions([]);
    snapshotCommittedGlobals();
    pendingMaterialChange = null;
    UI.clearRows();
    UI.addRow(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, true);
    UI.setMaterialSettings({});
    UI.syncMaterialSettings();
    UI.updateMaterialSettingPlaceholders();
    if (UnitsUI) UnitsUI.resetToDefaults();
    IO.clearUndo();
    const imp = $("importBox"); if (imp) imp.hidden = true;
    const exp = $("exportBox"); if (exp) exp.hidden = true;
    PLAN = null;
    $("resultContent").innerHTML = "";
    updateCalcLast();
    clearStaleUi();
    updateInputIssueBanner([]);
    clearDraft();
    updateSampleBanner();
    updateAutosaveIndicator();
    setFlowStep("pieces", { scroll: true });
    showToast("شغلانة جديدة فاضية — اكتب أول قطعة واضغط «احسب التقطيع».");
  }

  function loadExample() {
    if (R.stopMobileCut) R.stopMobileCut({ clearSession: true });
    setSettingsValues(DEFAULTS);
    setMaterialDecisions([]);
    snapshotCommittedGlobals();
    pendingMaterialChange = null;
    UI.loadDefaults();
    UI.setMaterialSettings({});
    UI.syncMaterialSettings();
    UI.updateMaterialSettingPlaceholders();
    if (UnitsUI) UnitsUI.resetToDefaults();
    IO.clearUndo();
    const imp = $("importBox"); if (imp) imp.hidden = true;
    const exp = $("exportBox"); if (exp) exp.hidden = true;
    clearStaleUi();
    clearDraft();
    calc({ scroll: false });
    setFlowStep("pieces", { scroll: true });
    updateSampleBanner();
    showToast("دي قطع المثال للتجربة — عدّلها أو ابدأ من جديد.");
  }

  // بانر واضح إن الجدول الحالي هو المثال الافتراضي
  function updateSampleBanner() {
    const banner = $("sampleBanner");
    if (!banner) return;
    banner.hidden = !UI.isDefaultSampleTable();
  }

  // ---------------------------------------------------------------------------
  // الإعدادات العامة: قبل التطبيق لازم قرار واضح (كل الخامات ولا خامة واحدة)
  // ---------------------------------------------------------------------------
  function globalFieldLabel(id) {
    return { sheetL: "طول اللوح", sheetW: "عرض اللوح", price: "سعر اللوح" }[id] || id;
  }

  // آخر قيم عامة مطبقة فعلاً (بعد قرار المستخدم) عشان نعرف إيه اللي لسه معلّق
  function snapshotCommittedGlobals() {
    GLOBAL_FIELDS.forEach(id => {
      const el = $(id);
      if (el) globalCommitted[id] = el.value;
    });
  }

  function revertGlobalDom(changes, opts) {
    changes.forEach(c => {
      const el = $(c.id);
      if (!el) return;
      el.value = c.oldValue;
      if (!(opts && opts.silent)) el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    UI.updateMaterialSettingPlaceholders();
  }

  // تطبيق تغيير في الإعدادات العامة. لو فيه أكتر من خامة مسمّاة، بيسأل الأول:
  // كل الخامات ولا خامة واحدة (بالاسم)؟ الإلغاء ما بيطبقش حاجة ويرجع القيم القديمة.
  async function commitGlobalFields(ids, opts) {
    opts = opts || {};
    if (scopeBusy) return false;
    const list = (ids && ids.length ? ids : GLOBAL_FIELDS).filter(id => GLOBAL_FIELDS.includes(id));
    const changes = list.map(id => {
      const el = $(id);
      const oldValue = globalCommitted[id] === undefined ? "" : globalCommitted[id];
      return el ? { id, oldValue, newValue: el.value } : null;
    }).filter(c => c && String(c.newValue) !== String(c.oldValue));
    if (!changes.length) return true;

    const named = UI.materialNamedNames();
    let scope = "all";
    let chosen = named[0] || null;

    if (named.length > 1) {
      scopeBusy = true;
      let res = null;
      try {
        res = await Dialog.choose({
          title: "تطبيق الإعداد العام",
          message: "تغيير «" + changes.map(c => globalFieldLabel(c.id)).join(" + ") + "» لـ «"
            + changes.map(c => c.newValue).join(" / ") + "» — يطبق على كل الخامات ولا خامة واحدة؟",
          select: { label: "الخامة (لو اخترت خامة واحدة)", options: named.map(n => ({ value: n, label: n })) },
          choices: [
            { value: "all", label: "كل الخامات", primary: true },
            { value: "one", label: "الخامة المختارة بس" }
          ],
          cancelLabel: "إلغاء التغيير"
        });
      } catch (e) { res = null; }
      scopeBusy = false;
      if (!res || !res.choice) {
        revertGlobalDom(changes);
        showToast("اتلغى التغيير — القيم القديمة زي ما هي.");
        return false;
      }
      if (res.choice === "one") { scope = "one"; chosen = res.selection || named[0]; }
    }

    scopeApplying = true;
    try {
      if (scope === "one" && chosen) {
        changes.forEach(c => UI.setMaterialOverride(chosen, c.id, c.newValue));
        // القيمة العامة ترجع زي ما كانت — التطبيق على الخامة المختارة بس
        revertGlobalDom(changes, { silent: true });
        pendingMaterialChange = {
          scope: "one", material: chosen, materials: [chosen],
          fields: changes.map(c => globalFieldLabel(c.id)),
          values: changes.map(c => c.newValue)
        };
      } else {
        named.forEach(name => changes.forEach(c => UI.setMaterialOverride(name, c.id, "")));
        changes.forEach(c => { globalCommitted[c.id] = c.newValue; });
        pendingMaterialChange = {
          scope: "all", material: null, materials: named,
          fields: changes.map(c => globalFieldLabel(c.id)),
          values: changes.map(c => c.newValue)
        };
      }
    } finally {
      scopeApplying = false;
    }
    UI.updateMaterialSettingPlaceholders();
    scheduleDraftSave();
    if (!opts.deferPlan && PLAN) calc({ scroll: false });
    return true;
  }

  // ---------------------------------------------------------------------------
  // مراقبة تغيّر المدخلات
  // ---------------------------------------------------------------------------
  function bindInputWatch() {
    const handler = e => {
      const target = e.target;
      if (!target || !target.closest) return;
      if (target.closest(".topbar")) return;
      // تغييرات برمجية جوه قرار النطاق: ما تعملش حسابات ولا تعديلات جانبية
      if (scopeApplying) return;
      // الإعدادات العامة: لحد ما المستخدم يقرر النطاق، الخطة ما تتلمسش
      if (GLOBAL_FIELDS.includes(target.id)) {
        const oldValue = globalCommitted[target.id] === undefined ? "" : globalCommitted[target.id];
        if (String(target.value) !== String(oldValue)) {
          if (e.type === "change") commitGlobalFields([target.id]);
          else {
            scheduleDraftSave();
            UI.updateMaterialSettingPlaceholders();
          }
          return;
        }
      }
      if (target.classList && target.classList.contains("mat")) {
        // اسم الخامة اتغير؟ أي قرار قديم على الاسم القديم أو الجديد يتشال
        const prevMat = target.dataset.prevMat;
        if (prevMat !== undefined && prevMat !== target.value) clearDecisionsForName(prevMat);
        if (prevMat !== target.value) clearDecisionsForName(target.value);
        target.dataset.prevMat = target.value;
        pruneMaterialDecisions();
      }
      scheduleDraftSave();
      updateSampleBanner();
      UI.captureMaterialSettings();
      if (GLOBAL_FIELDS.includes(target.id)) UI.updateMaterialSettingPlaceholders();
      const issues = collectInputIssues();
      updateInputIssueBanner(issues);
      if (issues.length) { setResultDimmed(!!PLAN); return; }
      if (!PLAN) return;
      const sameLayout = PLAN.layoutSignature === layoutSignature();
      if (sameLayout && refreshPlanMetadata()) {
        R.renderPlan(PLAN);
        // تحديث آمن (سعر/مفحار...) من غير إعادة تقطيع — لكن لو فيه وحدات مستنية
        // الدمج أو توقيع مختلف، النتيجة تفضل معلّمة إنها قديمة.
        if (isCurrent()) clearStaleUi(); else markStale();
        flashSafeUpdate(target);
        return;
      }
      markStale();
    };
    const app = $("app");
    app.addEventListener("input", handler);
    app.addEventListener("change", handler);
  }

  // قرارات الخامات المتشابهة بتتشال لما الاسم يتغير (زوج مش موجود بالاسم ده تاني)
  function pruneMaterialDecisions() {
    if (!materialDecisions.size) return;
    const { rows } = UI.readRows();
    const names = new Set(rows.map(r => U.normalizeMaterialName(r.mat || "")).filter(Boolean));
    Array.from(materialDecisions).forEach(key => {
      const sides = key.split("\u0001");
      if (!sides.every(side => names.has(side))) materialDecisions.delete(key);
    });
  }

  async function restoreDraft() {
    const draft = readDraft();
    if (!draft) { renderDraftBanner(); return; }
    const { project, error } = V.validateProject(draft.project);
    if (error) { showToast("المسودة مش صالحة للفتح: " + error); return; }
    if (await applyProject(project)) { clearDraft(); showToast("اترجعت المسودة ✅"); }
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
    if (calcBtn) calcBtn.addEventListener("click", () => calc({ scroll: true, focusError: true, enterCut: true }));
    bindPrintOptionsDialog();
    document.querySelectorAll("#flowSteps [data-flow-step]").forEach(btn => {
      btn.addEventListener("click", () => {
        const step = btn.dataset.flowStep;
        if (step === "plan" && !PLAN) { showToast("لسه مفيش نتيجة — اضغط «احسب التقطيع» الأول."); return; }
        setFlowStep(step, { scroll: true });
      });
    });

    document.addEventListener("click", e => {
      document.querySelectorAll(".proj-menu[open]").forEach(d => { if (!d.contains(e.target)) d.open = false; });
      const preset = e.target.closest("[data-preset]");
      if (preset) {
        const [l, w] = preset.dataset.preset.split(",");
        setSheetSize(l, w);
        commitGlobalFields(["sheetL", "sheetW"]);
        return;
      }
      const actionEl = e.target.closest("[data-action]");
      if (!actionEl) return;
      const openMenu = actionEl.closest(".proj-menu");
      if (openMenu) openMenu.open = false;
      const action = actionEl.dataset.action;
      switch (action) {
        case "save-local": saveProject(); break;
        case "restore-draft":
          restoreDraft();
          break;
        case "discard-draft":
          clearDraft();
          calc({ scroll: false });
          updateSampleBanner();
          showToast("اتمسحت المسودة — بدأنا من جديد.");
          break;
        case "load-example": loadExample(); break;
        case "load-project": loadProject(); break;
        case "delete-project": deleteProject(); break;
        case "save-file": saveProjectFile(); break;
        case "open-file": $("projectFile").click(); break;
        case "new-project": newProject(); break;
        case "add-piece": addPieceFromBar(); break;
        case "go-result": goToResult(); break;
        case "export-excel": if (UnitsUI) UnitsUI.switchTab("pieces"); IO.exportExcel(); break;
        case "toggle-import": if (UnitsUI) UnitsUI.switchTab("pieces"); IO.toggleImport(); break;
        case "undo-import": IO.undoImport(); break;
        case "copy-export": IO.copyExport(); break;
        case "do-import": IO.doImport(); break;
        case "print-plan":
          if (!PLAN) { showToast("احسب التقطيع الأول عشان نجهّز الخطة للطباعة."); break; }
          if (!isCurrent()) {
            showToast("المدخلات اتغيرت من آخر حساب — اضغط «احسب التقطيع» الأول قبل الطباعة.");
            $("calcBtn").focus({ preventScroll: false });
            calc({ scroll: true });
            break;
          }
          openPrintOptions();
          break;
        case "print-labels": Print.printLabels(); break;
        case "focus-input-error": {
          const issue = INPUT_ISSUES[inputIssueIndex];
          focusInputIssue(issue);
          if (INPUT_ISSUES.length > 1) {
            inputIssueIndex = (inputIssueIndex + 1) % INPUT_ISSUES.length;
            renderInputIssueBanner();
          }
          break;
        }
        case "recalc": calc({ scroll: true, enterCut: true }); break;
        case "back-auto": calc(); break;
        case "undo-manual": ME.undoManual(); break;
        case "close-zoom": R.closeZoom(); break;
        default: break;
      }
    });

    const fileInput = $("projectFile");
    if (fileInput) fileInput.addEventListener("change", () => openProjectFile(fileInput));

    // Ctrl/Cmd+Enter = احسب التقطيع من أي مكان
    document.addEventListener("keydown", e => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        if (document.querySelector("dialog[open]")) return;
        e.preventDefault();
        calc({ scroll: true, enterCut: true });
      }
    });

    // كتابة المسودة قبل قفل الصفحة مباشرة، وتحذير لو التخزين مش متاح
    window.addEventListener("pagehide", () => { if (dirty) writeDraftNow(); });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && dirty) writeDraftNow();
    });
    window.addEventListener("beforeunload", e => {
      if (dirty && !draftOk) { e.preventDefault(); e.returnValue = ""; }
    });
  }

  // ---------------------------------------------------------------------------
  // وضع القص للموبايل: الدخول التلقائي بعد الحساب/فتح الشغلانة واسترجاع الجلسة
  // ---------------------------------------------------------------------------
  function narrowScreen() {
    return typeof window !== "undefined" && window.innerWidth <= 760;
  }

  function startMobileCutFromPlan() {
    if (!PLAN || !narrowScreen() || !R.startMobileCut) return false;
    let first = null;
    PLAN.groups.some((g, gi) => g.sheets.some((sh, si) => {
      if (P.sequenceForSheet(sh)) { first = { gi, si }; return true; }
      return false;
    }));
    if (!first) return false;
    return R.startMobileCut({
      g: first.gi, s: first.si, step: 1,
      project: collectProject("شغلانة")
    });
  }

  function handleMobileCutExit() {
    setFlowStep("plan", { scroll: true });
  }

  // ---------------------------------------------------------------------------
  // التهيئة
  // ---------------------------------------------------------------------------
  async function init() {
    initTheme();
    if (Dialog) Dialog.init();
    UI.init();
    R.init({
      toast: showToast,
      onMobileCutExit: handleMobileCutExit
    });
    ME.init({
      getPlan: () => PLAN,
      isCurrent: () => isCurrent(),
      render: () => R.renderPlan(PLAN),
      toast: showToast
    });
    IO.init({ toast: showToast, rowsReplaced: () => { scheduleDraftSave(); updateSampleBanner(); if (UnitsUI) UnitsUI.updateTabBadges(); calc(); } });
    Store.init({ toast: showToast });
    if (UnitsUI) {
      UnitsUI.init({
        toast: showToast,
        getSettingsRaw: () => UI.readSettingsRaw(),
        snapshotPlan: () => PLAN ? JSON.parse(JSON.stringify(PLAN)) : null,
        restorePlan: snap => {
          PLAN = snap || null;
          if (!PLAN) {
            $("resultContent").innerHTML = "";
            const last = $("calcLast");
            if (last) last.hidden = true;
            return;
          }
          R.renderPlan(PLAN);
          clearStaleUi();
          updateCalcLast();
          updateInputIssueBanner(collectInputIssues());
        },
        onUnitsChanged: opts => {
          scheduleDraftSave();
          if (opts && opts.recalc) calc({ scroll: false });
          else if (opts && (opts.pending || opts.restored)) {
            // pending: شريط الدمج هو التنبيه. restored: الخطة رجعت بالظبط.
          } else if (PLAN) markStale();
        },
        onWorkshopChanged: () => {
          scheduleDraftSave();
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
      isCurrent: () => isCurrent(),
      readRows: () => UI.readRows(),
      getGroove: () => {
        const raw = UI.readSettingsRaw();
        const d = U.num(raw.grooveDist), t = U.num(raw.grooveThick);
        return { dist: raw.grooveDist !== "" && isFinite(d) && d >= 0 ? d : NaN,
          thickMm: raw.grooveThick !== "" && isFinite(t) && t >= 0 ? t : NaN };
      }
    });
    bindInputWatch();
    snapshotCommittedGlobals();
    bindActions();
    watchCalcBarHeight();
    renderDraftBanner();
    updateSampleBanner();
    updateAutosaveIndicator();
    setInterval(updateAutosaveIndicator, 30000);
    setFlowStep("pieces");
    // لو المستخدم كان جوه وضع القص على الموبايل وقفل الصفحة، نرجّعه لنفس القصّة
    const savedCut = narrowScreen() && R.getMobileCutSession ? R.getMobileCutSession() : null;
    let restoredCut = false;
    if (savedCut) {
      const { project, error } = V.validateProject(savedCut.project);
      if (!error && await applyProject(project, { enterCut: false })) {
        clearDraft();
        restoredCut = R.startMobileCut({
          g: savedCut.g, s: savedCut.s, step: savedCut.step,
          project: savedCut.project
        });
        if (restoredCut) { updateSampleBanner(); updateAutosaveIndicator(); }
        else if (R.clearMobileCutSession) R.clearMobileCutSession();
      } else if (R.clearMobileCutSession) {
        R.clearMobileCutSession();
      }
    }
    if (!restoredCut) {
      // لو فيه شغل محفوظ تلقائياً، ما نعرضش نتيجة المثال قبل ما المستخدم يختار
      if (readDraft()) {
        $("resultContent").innerHTML = "";
        updateCalcLast();
      } else {
        calc();
      }
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  root.Herfa.app = {
    calc, applyProject, collectProject, isCurrent, refreshPlanMetadata,
    getPlan: () => PLAN, showToast
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
