/* حاسبة تقطيع الألواح — حرفة
 * units-ui.js: واجهة مصمم الوحدات، إعدادات الورشة، المعاينة 2D، ومزامنة القطع مع جدول التقطيع.
 */
(function (root) {
  "use strict";
  const U = root.Herfa.utils;
  const UE = root.Herfa.unitsEngine;
  const U3 = root.Herfa.units3d;
  const UI = root.Herfa.piecesUI;
  const Store = root.Herfa.storage;
  const Dialog = root.Herfa.dialog;
  const $ = id => document.getElementById(id);

  let ctx = {};
  let WORKSHOP = UE.normalizeWorkshop(UE.DEFAULT_WORKSHOP);
  let UNITS = [];
  let activeCategory = "all";
  let editingId = null;
  let draft = makeInitialDraft("base_cabinet");
  let nextUnitSeq = 1;
  let showAccessories = true;
  let previewMode = "3d";
  let doorsOpen = false;
  // زاوية معاينة 3D — حالة مؤقتة للعرض بس، مش بتتحفظ مع الشغلانة.
  let previewView = U3 ? U3.normalizeView() : { yaw: -35, pitch: 28 };
  function resetPreviewView() {
    previewView = U3 ? U3.normalizeView() : { yaw: -35, pitch: 28 };
  }
  function isDefaultPreviewView() {
    const def = U3 ? U3.DEFAULT_VIEW : { yaw: -35, pitch: 28 };
    return Math.abs(previewView.yaw - def.yaw) < 0.05 && Math.abs(previewView.pitch - def.pitch) < 0.05;
  }
  // تغييرات الوحدات اللي لسه محتاجة «دمج القطع وحساب» صريح
  let pendingMode = null;   // "pending" | "merged" | null
  let pendingUndo = null;   // حالة ما قبل الدمج
  let mergeUndo = null;     // حالة ما قبل الدمج بعد ما يتم الدمج (للتراجع)
  let pendingMessage = "";
  let unitUndo = null;

  function makeInitialDraft(type) {
    const meta = UE.UNIT_CATALOG[type] || UE.UNIT_CATALOG.base_cabinet;
    const countOfType = UNITS.filter(u => u.type === type).length + 1;
    return UE.normalizeUnit({
      ...meta.defaults,
      type,
      name: meta.defaultName + " " + countOfType,
      qty: 1
    }, WORKSHOP);
  }

  function nextId() {
    let id;
    const used = new Set(UNITS.map(u => u.id));
    do { id = "u" + (nextUnitSeq++); } while (used.has(id));
    return id;
  }

  function readGlobalSettingsSafe() {
    if (ctx.getSettingsRaw) {
      const raw = ctx.getSettingsRaw();
      return {
        grooveDist: U.num(raw.grooveDist),
        grooveThick: U.num(raw.grooveThick)
      };
    }
    const gd = $("grooveDist"), gt = $("grooveThick");
    return {
      grooveDist: gd ? U.num(gd.value) : 1,
      grooveThick: gt ? U.num(gt.value) : 6
    };
  }

  // ---------------------------------------------------------------------------
  // التبويبات وشارة العدد
  // ---------------------------------------------------------------------------
  function switchTab(tab) {
    const isUnits = tab === "units";
    const uBtn = $("tabUnitsBtn"), pBtn = $("tabPiecesBtn");
    const uPanel = $("unitsTabPanel"), pPanel = $("piecesTabPanel");
    if (uBtn) { uBtn.classList.toggle("is-active", isUnits); uBtn.setAttribute("aria-selected", isUnits ? "true" : "false"); uBtn.tabIndex = isUnits ? 0 : -1; }
    if (pBtn) { pBtn.classList.toggle("is-active", !isUnits); pBtn.setAttribute("aria-selected", !isUnits ? "true" : "false"); pBtn.tabIndex = isUnits ? -1 : 0; }
    if (uPanel) uPanel.hidden = !isUnits;
    if (pPanel) pPanel.hidden = isUnits;
  }

  function updateTabBadges() {
    const uBadge = $("tabUnitsCount");
    if (uBadge) uBadge.textContent = String(UNITS.length);
    const pBadge = $("tabPiecesCount");
    if (pBadge) {
      const count = document.querySelectorAll("#piecesBody .piece-row").length;
      pBadge.textContent = String(count);
    }
  }

  // ---------------------------------------------------------------------------
  // حقول المحرر الديناميكية
  // ---------------------------------------------------------------------------
  function fieldNumber(name, label, val, attrs) {
    attrs = attrs || "";
    return '<div class="field"><label for="uf_' + name + '">' + label + "</label>"
      + '<input id="uf_' + name + '" data-uf="' + name + '" type="text" inputmode="decimal" value="' + U.esc(val === undefined || val === null ? "" : val) + '" ' + attrs + ' autocomplete="off"></div>';
  }

  function fieldSelect(name, label, val, options) {
    const opts = options.map(([v, t]) => '<option value="' + U.esc(v) + '"' + (String(val) === String(v) ? " selected" : "") + ">" + U.esc(t) + "</option>").join("");
    return '<div class="field"><label for="uf_' + name + '">' + label + "</label>"
      + '<select id="uf_' + name + '" data-uf="' + name + '">' + opts + "</select></div>";
  }

  function populateTypeSelect() {
    const sel = $("uf_type");
    if (!sel) return;
    const prev = draft.type;
    const entries = Object.values(UE.UNIT_CATALOG).filter(m => activeCategory === "all" || m.category === activeCategory);
    sel.innerHTML = entries.map(m => '<option value="' + m.id + '">' + U.esc(m.label) + "</option>").join("");
    if (entries.some(m => m.id === prev)) sel.value = prev;
    else if (entries.length) {
      draft = makeInitialDraft(entries[0].id);
      resetPreviewView();
      sel.value = draft.type;
    }
  }

  function renderTopFields(u) {
    const outside = u.topMode === "outside";
    let html = fieldSelect("topMode", "وضع القرصة", u.topMode, [
      ["inside", "داخلية (سقف عادي داخل العلبة)"],
      ["outside", "خارجية (قرصة فوق الأجناب)"]
    ]);
    if (!outside) return html;
    html += fieldNumber("frontOverhangCm", "البروز من قدام <small>سم</small>", u.frontOverhangCm);
    html += fieldNumber("sideOverhangCm", "البروز من كل جنب <small>سم</small>", u.sideOverhangCm);
    html += fieldNumber("backOverhangCm", "البروز من ورا <small>سم</small>", u.backOverhangCm);
    html += fieldSelect("frontOverhangFrom", "البروز الأمامي يتحسب من", u.frontOverhangFrom, [
      ["face", "وش الدرج / الضلفة"],
      ["carcass", "حرف العلبة"]
    ]);
    html += fieldNumber("topThicknessMm", "تخانة القرصة <small>مم (فارغ = تخانة البدن)</small>", u.topThicknessMm,
      'placeholder="' + WORKSHOP.tBodyMm + '"');
    const edge = u.topEdge === undefined ? "trl" : String(u.topEdge);
    const edgeOpts = [["t", "قدام"], ["b", "ورا"], ["r", "جنب يمين"], ["l", "جنب شمال"]];
    html += '<div class="field field-span-2"><label>شريط حرف القرصة</label>'
      + '<div class="top-edge-group" role="group" aria-label="شريط حرف القرصة">'
      + edgeOpts.map(([letter, label]) =>
        '<label class="top-edge-opt"><input id="uf_topEdge_' + letter + '" data-uf="topEdge" type="checkbox" value="' + letter + '"'
        + (edge.includes(letter) ? " checked" : "") + '><span>' + label + "</span></label>"
      ).join("")
      + "</div></div>";
    return html;
  }

  function renderDrawerFields(u) {
    const isCustom = u.drawerMode === "custom";
    const isRunnerCustom = u.runnerPreset === "custom";
    const isDepthCustom = u.drawerBoxDMode === "custom";
    const isHCustom = u.drawerBoxHMode === "custom";
    let html = "";
    if (u.type === "chest_komod") {
      html += fieldNumber("openShelfH", "فتحة رف مفتوح أعلى الأدراج <small>سم (0 = بدون)</small>", u.openShelfH);
    }
    html += fieldNumber("drawerCount", "عدد الأدراج", u.drawerCount);
    html += fieldSelect("drawerMode", "ارتفاع وشوش الأدراج", u.drawerMode, [
      ["equal", "أدراج متساوية"],
      ["custom", "مقاسات مخصصة لكل درج"]
    ]);
    if (isCustom) {
      html += '<div class="field field-span-2"><label for="uf_customHeights">ارتفاع كل وش درج بالترتيب <small>سم مفصولة بفاصلة</small></label>'
        + '<input id="uf_customHeights" data-uf="customHeights" type="text" value="' + U.esc(u.customHeights) + '" placeholder="مثال: 16, 28, 28" autocomplete="off"></div>';
    }
    html += fieldSelect("runnerPreset", "نوع وخصم مجرى الدرج", u.runnerPreset, [
      ["workshop", "افتراضي الورشة (" + WORKSHOP.drawerRunnerDeductionMm + " مم)"],
      ["telescopic", "تلسكوبي جانبي (خصم 26 مم)"],
      ["tandem", "مخفي تندم (خصم 10 مم)"],
      ["custom", "خصم مخصص بالمللي"]
    ]);
    if (isRunnerCustom) {
      html += fieldNumber("runnerDeductionMm", "إجمالي خصم المجرى <small>مم</small>", u.runnerDeductionMm || WORKSHOP.drawerRunnerDeductionMm);
    }
    html += fieldSelect("drawerBoxDMode", "عمق صندوق الدرج", u.drawerBoxDMode, [
      ["auto", "تلقائي حسب العمق"],
      ["30", "30 سم"], ["35", "35 سم"], ["40", "40 سم"], ["45", "45 سم"], ["50", "50 سم"], ["55", "55 سم"],
      ["custom", "عمق مخصص (سم)"]
    ]);
    if (isDepthCustom) {
      html += fieldNumber("drawerBoxD", "عمق صندوق الدرج <small>سم</small>", u.drawerBoxD || 45);
    }
    if (u.drawerBoxHMode !== undefined) {
      const autoBoxLabel = u.doorShortenMode === "handle"
        ? "تلقائي (بلت إن: خصم قطاع " + WORKSHOP.drawerHandleProfileCm + " + مجرى " + WORKSHOP.drawerRunnerHeightCm + " + خلوص " + WORKSHOP.drawerHandleGapCm + " سم)"
        : "تلقائي (وش الدرج − " + WORKSHOP.drawerBoxHeightClearance + " سم)";
      html += fieldSelect("drawerBoxHMode", "ارتفاع صندوق الدرج", u.drawerBoxHMode, [
        ["auto", autoBoxLabel],
        ["custom", "ارتفاع مخصص (سم)"]
      ]);
      if (isHCustom) {
        html += fieldNumber("drawerBoxH", "ارتفاع صندوق الدرج <small>سم</small>", u.drawerBoxH || 14);
      }
    }
    html += fieldSelect("drawerBottomMode", "تركيب قاع الدرج", u.drawerBottomMode, [
      ["groove", "بمفحار داخل الصندوق"],
      ["flush", "لطش من الأسفل"]
    ]);
    return html;
  }

  function renderUnitForm() {
    const u = draft;
    populateTypeSelect();
    $("uf_name").value = u.name;
    $("uf_qty").value = u.qty;
    $("uf_w").value = u.w;
    $("uf_h").value = u.h;
    $("uf_d").value = u.d;
    $("uf_heightMode").value = u.heightMode;
    $("uf_legHeight").value = u.legHeight === "" ? "" : u.legHeight;
    $("uf_legHeight").placeholder = String(WORKSHOP.legHeight);
    $("uf_legField").hidden = u.heightMode !== "total";
    $("uf_depthMode").value = u.depthMode;

    // خيارات متقدمة
    $("uf_assembly").value = u.assembly;
    $("uf_topType").value = u.topType;
    $("uf_topType").disabled = u.assembly !== "base";
    $("uf_stretcherW").value = u.stretcherW === "" ? "" : u.stretcherW;
    $("uf_stretcherW").placeholder = String(WORKSHOP.stretcherW);
    const showRails = u.assembly === "base" && u.topType === "stretchers";
    $("uf_stretcherField").hidden = !showRails;
    $("uf_railOrientField").hidden = !showRails;
    $("uf_frontRailModeField").hidden = !showRails;
    $("uf_frontRailInsetField").hidden = !showRails || u.frontRailMode !== "inset";
    $("uf_railOrient").value = u.railOrient;
    $("uf_frontRailMode").value = u.frontRailMode;
    $("uf_frontRailInset").value = u.frontRailInset === "" ? "" : u.frontRailInset;
    $("uf_frontRailInset").placeholder = "3.5";
    const hasDoors = u.doors !== undefined || u.bottomDoors !== undefined;
    const hasDrawers = u.drawerCount !== undefined || u.type === "oven_unit" || u.bottomDrawers !== undefined;
    const hasDoorSetting = hasDoors || hasDrawers;
    const activeDoors = (Number(u.doors) || 0) + (Number(u.bottomDoors) || 0);
    const activeDrawers = (Number(u.drawerCount) || 0) > 0 || (Number(u.bottomDrawers) || 0) > 0 || u.type === "oven_unit";
    const drawerOnly = activeDrawers && activeDoors === 0;
    const mixedFronts = activeDrawers && activeDoors > 0;
    const modeLabel = drawerOnly
      ? (u.type === "oven_unit" ? "قصر وش الدرج للمقبض البلتي" : "قصر وشوش الأدراج للمقبض البلتي")
      : mixedFronts
        ? "قصر الضلف والأدراج للمقبض البلتي"
        : "قصر الضلف للمقبض البلتي";
    const handleOptionLabel = drawerOnly
      ? (u.type === "oven_unit" ? "قصر وش الدرج (مقبض بلت إن)" : "قصر وشوش الأدراج (مقبض بلت إن)")
      : mixedFronts
        ? "قصر الضلف والأدراج (مقبض بلت إن)"
        : "قصر الضلف (مقبض بلت إن)";
    const cmLabel = drawerOnly
      ? (u.type === "oven_unit" ? "مقدار قصر وش الدرج <small>سم</small>" : "مقدار قصر وشوش الأدراج <small>سم</small>")
      : mixedFronts
        ? "مقدار قصر الضلف والأدراج <small>سم</small>"
        : "مقدار قصر الضلف <small>سم</small>";
    if ($("uf_doorShortenModeLabel")) $("uf_doorShortenModeLabel").textContent = modeLabel;
    if ($("uf_doorShortenHandleOpt")) $("uf_doorShortenHandleOpt").textContent = handleOptionLabel;
    if ($("uf_doorShortenCmLabel")) $("uf_doorShortenCmLabel").innerHTML = cmLabel;
    $("uf_doorShortenModeField").hidden = !hasDoorSetting;
    $("uf_doorShortenCmField").hidden = !hasDoorSetting || u.doorShortenMode !== "handle";
    $("uf_doorShortenMode").value = u.doorShortenMode;
    $("uf_doorShortenCm").value = u.doorShortenCm === "" ? "" : u.doorShortenCm;
    $("uf_doorShortenCm").placeholder = "3.5";
    $("uf_backMode").value = u.backMode;
    $("uf_sideEdgeMode").value = u.sideEdgeMode;
    $("uf_matBody").value = u.matBody;
    $("uf_matBody").placeholder = WORKSHOP.matBody;
    $("uf_matDoor").value = u.matDoor;
    $("uf_matDoor").placeholder = WORKSHOP.matDoor;
    $("uf_matBack").value = u.matBack;
    $("uf_matBack").placeholder = WORKSHOP.matBack;

    // الحقول الخاصة بكل نوع وحدة
    let spec = "";
    switch (u.type) {
      case "base_cabinet":
        spec += fieldNumber("doors", "عدد الضلف", u.doors);
        spec += fieldNumber("shelves", "عدد الأرفف", u.shelves);
        break;
      case "upper_cabinet":
        spec += fieldNumber("doors", "عدد الضلف", u.doors);
        spec += fieldSelect("doorType", "نوع الضلف", u.doorType, [
          ["hinged", "ضلف مفصلية عادية"],
          ["flip", "ضلف قلاب أفقي"]
        ]);
        spec += fieldNumber("shelves", "عدد الأرفف", u.shelves);
        break;
      case "sink_cabinet":
        spec += fieldNumber("doors", "عدد الضلف", u.doors);
        spec += fieldNumber("shelves", "عدد الأرفف", u.shelves);
        if (u.backMode === "partial") {
          spec += fieldNumber("partialBackH", "ارتفاع الضهر النصفي <small>سم</small>", u.partialBackH);
        }
        break;
      case "drawer_unit":
        spec += renderDrawerFields(u);
        break;
      case "chest_komod":
        spec += renderTopFields(u);
        spec += renderDrawerFields(u);
        break;
      case "oven_unit":
        spec += fieldNumber("ovenOpeningH", "ارتفاع فتحة الفرن <small>سم</small>", u.ovenOpeningH);
        spec += fieldSelect("runnerPreset", "مجرى الدرج السفلي", u.runnerPreset, [
          ["workshop", "افتراضي الورشة (" + WORKSHOP.drawerRunnerDeductionMm + " مم)"],
          ["telescopic", "تلسكوبي (26 مم)"],
          ["tandem", "مخفي تندم (10 مم)"],
          ["custom", "مخصص"]
        ]);
        if (u.runnerPreset === "custom") {
          spec += fieldNumber("runnerDeductionMm", "خصم المجرى <small>مم</small>", u.runnerDeductionMm || WORKSHOP.drawerRunnerDeductionMm);
        }
        spec += fieldSelect("drawerBoxDMode", "عمق صندوق الدرج", u.drawerBoxDMode, [
          ["auto", "تلقائي حسب العمق"], ["35", "35 سم"], ["40", "40 سم"], ["45", "45 سم"], ["50", "50 سم"], ["custom", "مخصص"]
        ]);
        if (u.drawerBoxDMode === "custom") spec += fieldNumber("drawerBoxD", "عمق الدرج <small>سم</small>", u.drawerBoxD || 45);
        break;
      case "tall_cabinet":
        spec += fieldSelect("tallLayout", "تقسيم الدولاب الطولي", u.tallLayout, [
          ["pantry", "بانتري تخزين (سفلي + علوي)"],
          ["oven_tall", "دولاب فرن وميكروويف"],
          ["fridge", "وحدة فوق الثلاجة"]
        ]);
        spec += fieldNumber("doors", "عدد الضلف بالعرض", u.doors);
        if (u.tallLayout === "fridge") {
          spec += fieldNumber("fridgeH", "ارتفاع مكان الثلاجة <small>سم</small>", u.fridgeH);
        } else if (u.tallLayout === "oven_tall") {
          spec += fieldNumber("lowerH", "ارتفاع الجزء السفلي <small>سم</small>", u.lowerH);
          spec += fieldNumber("ovenH", "ارتفاع فتحة الفرن <small>سم</small>", u.ovenH);
          spec += fieldNumber("microH", "فتحة الميكروويف <small>سم (0 = بدون)</small>", u.microH);
          spec += fieldNumber("shelvesLower", "أرفف سفلي", u.shelvesLower);
          spec += fieldNumber("shelvesUpper", "أرفف علوي", u.shelvesUpper);
        } else {
          spec += fieldNumber("lowerH", "ارتفاع الجزء السفلي <small>سم</small>", u.lowerH);
          spec += fieldNumber("shelvesLower", "أرفف سفلي", u.shelvesLower);
          spec += fieldNumber("shelvesUpper", "أرفف علوي", u.shelvesUpper);
        }
        break;
      case "corner_l":
        spec += fieldNumber("wLeft", "العرض الشمال <small>سم</small>", u.wLeft);
        spec += fieldNumber("dLeft", "العمق الشمال <small>سم</small>", u.dLeft);
        spec += fieldNumber("doors", "عدد ضلف الزاوية (1 أو 2)", u.doors);
        spec += fieldNumber("shelves", "عدد الأرفف", u.shelves);
        break;
      case "corner_blind":
        spec += fieldNumber("blindW", "عرض السُدّة الميتة <small>سم</small>", u.blindW);
        spec += fieldNumber("fillerW", "عرض الفيلر <small>سم</small>", u.fillerW);
        spec += fieldNumber("doors", "عدد الضلف", u.doors);
        spec += fieldNumber("shelves", "عدد الأرفف", u.shelves);
        break;
      case "wardrobe":
        spec += fieldNumber("baysCount", "عدد الأقسام الرأسية", u.baysCount);
        spec += fieldSelect("doorType", "نوع الضلف", u.doorType, [
          ["hinged", "ضلف مفصلية"],
          ["sliding", "ضلف جرار"]
        ]);
        spec += fieldNumber("doors", "عدد الضلف", u.doors);
        spec += fieldNumber("shelvesPerBay", "أرفف لكل قسم", u.shelvesPerBay);
        spec += fieldNumber("rodsCount", "عدد مواسير الشماعة", u.rodsCount);
        spec += fieldNumber("internalDrawers", "أدراج داخلية", u.internalDrawers);
        if (u.internalDrawers > 0) {
          spec += fieldSelect("runnerPreset", "مجرى الأدراج الداخلية", u.runnerPreset, [
            ["workshop", "افتراضي الورشة (" + WORKSHOP.drawerRunnerDeductionMm + " مم)"],
            ["telescopic", "تلسكوبي (26 مم)"],
            ["tandem", "مخفي تندم (10 مم)"],
            ["custom", "مخصص"]
          ]);
          if (u.runnerPreset === "custom") {
            spec += fieldNumber("runnerDeductionMm", "خصم المجرى <small>مم</small>", u.runnerDeductionMm || WORKSHOP.drawerRunnerDeductionMm);
          }
        }
        break;
      case "bookcase_tv":
        spec += renderTopFields(u);
        spec += fieldNumber("baysCount", "عدد الأقسام الرأسية", u.baysCount);
        spec += fieldNumber("shelvesPerBay", "أرفف لكل قسم", u.shelvesPerBay);
        spec += fieldNumber("bottomDoors", "عدد الضلف", u.bottomDoors);
        spec += fieldNumber("bottomDrawers", "عدد الأدراج", u.bottomDrawers);
        break;
    }
    $("unitSpecificFields").innerHTML = spec;

    // أزرار الحفظ/التعديل
    const titleEl = $("unitEditorTitle");
    const saveBtn = $("saveUnitBtn");
    const cancelBtn = $("cancelUnitBtn");
    if (editingId) {
      if (titleEl) titleEl.textContent = "تعديل الوحدة: " + u.name;
      if (saveBtn) saveBtn.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>حفظ تعديل الوحدة';
      if (cancelBtn) cancelBtn.hidden = false;
    } else {
      if (titleEl) titleEl.textContent = "إضافة وحدة جديدة";
      if (saveBtn) saveBtn.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-plus"/></svg>إضافة الوحدة للمشروع';
      if (cancelBtn) cancelBtn.hidden = true;
    }

    renderUnitPreview();
  }

  function readDraftFromDom() {
    const raw = { ...draft };
    raw.type = $("uf_type").value;
    raw.name = $("uf_name").value;
    raw.qty = $("uf_qty").value;
    raw.w = $("uf_w").value;
    raw.h = $("uf_h").value;
    raw.d = $("uf_d").value;
    raw.heightMode = $("uf_heightMode").value;
    raw.legHeight = $("uf_legHeight").value;
    raw.depthMode = $("uf_depthMode").value;
    raw.assembly = $("uf_assembly").value;
    raw.topType = $("uf_topType").value;
    raw.stretcherW = $("uf_stretcherW").value;
    raw.railOrient = $("uf_railOrient").value;
    raw.frontRailMode = $("uf_frontRailMode").value;
    raw.frontRailInset = $("uf_frontRailInset").value;
    raw.doorShortenMode = $("uf_doorShortenMode").value;
    raw.doorShortenCm = $("uf_doorShortenCm").value;
    raw.backMode = $("uf_backMode").value;
    raw.sideEdgeMode = $("uf_sideEdgeMode").value;
    raw.matBody = $("uf_matBody").value;
    raw.matDoor = $("uf_matDoor").value;
    raw.matBack = $("uf_matBack").value;
    document.querySelectorAll("#unitSpecificFields [data-uf]").forEach(el => {
      if (el.type === "checkbox") return;
      raw[el.dataset.uf] = el.value;
    });
    const topEdgeBoxes = document.querySelectorAll('#unitSpecificFields input[type="checkbox"][data-uf="topEdge"]');
    if (topEdgeBoxes.length) {
      raw.topEdge = Array.from(topEdgeBoxes).filter(el => el.checked).map(el => el.value).join("");
    }
    return raw; // القيم الخام زي ما اتكتبت عشان التحقق يشوف المدخلات قبل التطبيع
  }

  // ---------------------------------------------------------------------------
  // معاينة الوحدة الحالية (SVG ثنائي/ثلاثي الأبعاد + قائمة القطع)
  // ---------------------------------------------------------------------------
  function updatePreviewTools() {
    document.querySelectorAll("[data-unit-preview]").forEach(btn => {
      const active = btn.dataset.unitPreview === previewMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const doorsBtn = $("unitDoorsToggle");
    if (doorsBtn) {
      doorsBtn.hidden = previewMode !== "3d";
      doorsBtn.classList.toggle("is-open", doorsOpen);
      doorsBtn.setAttribute("aria-pressed", doorsOpen ? "true" : "false");
      const label = doorsBtn.querySelector("span");
      if (label) label.textContent = doorsOpen ? "غلق الضلف" : "فتح الضلف";
    }
    const wrap = $("unitPreviewSvg");
    if (wrap) wrap.classList.toggle("is-3d", previewMode === "3d");
    const resetViewBtn = $("unitResetViewBtn");
    if (resetViewBtn) {
      resetViewBtn.hidden = previewMode !== "3d";
      const atDefault = isDefaultPreviewView();
      resetViewBtn.disabled = atDefault;
      resetViewBtn.setAttribute("aria-disabled", atDefault ? "true" : "false");
    }
  }

  function renderPreviewDrawing(gs) {
    const svgEl = $("unitPreviewSvg");
    if (!svgEl) return;
    gs = gs || readGlobalSettingsSafe();
    if (previewMode === "3d" && U3) {
      svgEl.innerHTML = U3.buildUnit3dSvg(draft, WORKSHOP, gs, {
        doorsOpen,
        yaw: previewView.yaw,
        pitch: previewView.pitch
      });
    } else {
      svgEl.innerHTML = UE.buildUnitSvg(draft, WORKSHOP, gs);
    }
  }

  function printDraftUnit() {
    draft = readDraftFromDom();
    const gs = readGlobalSettingsSafe();
    const v = UE.validateUnit(draft, WORKSHOP, gs);
    if (!v.ok) {
      renderUnitPreview();
      if (ctx.toast) ctx.toast("راجع مقاسات الوحدة — الأخطاء ظاهرة تحت المعاينة.");
      return;
    }
    if (root.Herfa.print && root.Herfa.print.printUnit) {
      root.Herfa.print.printUnit({ unit: v.unit, workshop: WORKSHOP, globalSettings: gs, doorsOpen });
    }
  }

  function renderUnitPreview() {
    const gs = readGlobalSettingsSafe();
    const res = UE.generateUnitPieces(draft, WORKSHOP, gs);
    updatePreviewTools();

    const alertsEl = $("unitPreviewAlerts");
    let alertHtml = "";
    if (res.errors.length) {
      alertHtml += '<div class="unit-alert unit-alert-err">' + res.errors.map(U.esc).join("<br>") + "</div>";
    }
    if (res.warnings.length) {
      const needGrooveSync = res.warnings.some(w => w.includes("تخانة المفحار"));
      alertHtml += '<div class="unit-alert unit-alert-warn">' + res.warnings.map(U.esc).join("<br>")
        + (needGrooveSync ? ' <button type="button" class="btn btn-quiet btn-xs" data-unit-action="sync-groove">اضبط تخانة المفحار لـ ' + WORKSHOP.tBackMm + ' مم</button>' : "")
        + "</div>";
    }
    if (alertsEl) alertsEl.innerHTML = alertHtml;

    renderPreviewDrawing(gs);

    const kpisEl = $("unitPreviewKpis");
    const piecesEl = $("unitPreviewPieces");
    if (!res.pieces.length) {
      if (kpisEl) kpisEl.innerHTML = "";
      if (piecesEl) piecesEl.innerHTML = '<p class="muted">لا توجد قطع صالحة للمعاينة.</p>';
      return;
    }

    const totalCount = res.pieces.reduce((s, p) => s + p.n, 0);
    const totalArea = res.pieces.reduce((s, p) => s + p.l * p.w * p.n, 0);
    const edges = U.edgeMetersByType(res.pieces);

    if (kpisEl) {
      kpisEl.innerHTML = '<span class="pill">' + totalCount + " قطعة</span>"
        + '<span class="pill">' + U.m2(totalArea) + " م²</span>"
        + (edges.body > 0 ? '<span class="pill pill-amber">شريط بدن: ' + edges.body.toFixed(2) + " م</span>" : "")
        + (edges.door > 0 ? '<span class="pill pill-wood">شريط ضلف: ' + edges.door.toFixed(2) + " م</span>" : "")
        + (res.accessories.hinges > 0 ? '<span class="pill">مفصلات: ' + res.accessories.hinges + "</span>" : "")
        + (res.accessories.runners.length > 0 ? '<span class="pill">مجاري: ' + res.accessories.runners.reduce((s, r) => s + r.count, 0) + " طقم</span>" : "");
    }

    if (piecesEl) {
      piecesEl.innerHTML = '<table class="unit-mini-table"><thead><tr><th>القطعة</th><th>المقاس (سم)</th><th>العدد</th><th>الخامة</th><th>الحواف / الملاحظات</th></tr></thead><tbody>'
        + res.pieces.map(p => {
          const tags = [];
          if (p.edge) tags.push((p.edgeType === "door" ? "شريط ضلف: " : "شريط: ") + U.sideNames(p.edge));
          if (p.groove) tags.push("مفحار: " + U.sideNames(p.groove));
          if (p.note) tags.push(p.note);
          return "<tr><td><b>" + U.esc(p.name) + '</b></td><td dir="ltr" class="tabular">'
            + U.fmt(p.l) + " × " + U.fmt(p.w) + '</td><td class="tabular">' + p.n + "</td><td>"
            + U.esc(p.mat) + "</td><td>" + U.esc(tags.join(" · ") || "—") + "</td></tr>";
        }).join("") + "</tbody></table>";
    }
  }

  // ---------------------------------------------------------------------------
  // قائمة وحدات المشروع والمزامنة مع جدول القطع
  // ---------------------------------------------------------------------------
  function renderUnitsList() {
    const host = $("unitsListContainer");
    const strip = $("unitsSummaryStrip");
    if (!host) return;
    updateTabBadges();
    if (UI.refreshMaterialSuggestions) UI.refreshMaterialSuggestions();

    if (!UNITS.length) {
      host.innerHTML = '<div class="units-empty">لسه مفيش وحدات مضافة في المشروع. اختار نوع الوحدة واكتب مقاساتها تحت واضغط <b>«إضافة الوحدة للمشروع»</b>، وهيتولّد جدول القطع وحساب الخامات والإكسسوارات أوتوماتيك.</div>';
      if (strip) strip.hidden = true;
      return;
    }

    const gs = readGlobalSettingsSafe();
    const all = UE.generateAllUnits(UNITS, WORKSHOP, gs);
    let totalPieces = 0;
    const cards = UNITS.map((u, idx) => {
      const res = all.unitResults[idx];
      const count = res.pieces.reduce((s, p) => s + p.n, 0);
      totalPieces += count;
      const meta = UE.UNIT_CATALOG[u.type] || {};
      const dimsLabel = u.type === "corner_l"
        ? U.fmt(u.w) + "×" + U.fmt(u.wLeft) + " × ارتفاع " + U.fmt(res.dim.netH)
        : U.fmt(u.w) + " × " + U.fmt(res.dim.netH) + " × " + U.fmt(res.dim.netD);
      const isEditing = editingId === u.id;
      return '<article class="unit-card' + (isEditing ? " is-editing" : "") + '" data-uid="' + U.esc(u.id) + '">'
        + '<div class="unit-card-main">'
        + '<div class="unit-card-head"><span class="unit-badge">ع' + (idx + 1) + "</span>"
        + "<strong>" + U.esc(u.name) + "</strong>"
        + (u.qty > 1 ? '<span class="pill pill-amber">×' + u.qty + "</span>" : "")
        + '<span class="unit-type-tag">' + U.esc(meta.short || meta.label || u.type) + "</span>"
        + "</div>"
        + '<div class="unit-card-meta"><span dir="ltr">' + dimsLabel + " سم</span>"
        + "<span>" + count + " قطعة</span>"
        + (u.heightMode === "total" ? "<span>صافي بعد خصم الأرجل</span>" : "")
        + "</div></div>"
        + '<div class="unit-card-actions">'
        + '<button type="button" class="btn btn-icon btn-soft btn-sm" data-unit-item="print" title="طباعة صورة الوحدة" aria-label="طباعة صورة الوحدة"><svg class="icon"><use href="#i-print"/></svg></button>'
        + '<button type="button" class="btn btn-soft btn-sm" data-unit-item="edit">تعديل</button>'
        + '<button type="button" class="btn btn-quiet btn-sm" data-unit-item="duplicate" title="تكرار الوحدة">تكرار</button>'
        + '<button type="button" class="btn btn-icon btn-quiet btn-sm danger" data-unit-item="delete" title="حذف الوحدة" aria-label="حذف الوحدة"><svg class="icon"><use href="#i-trash"/></svg></button>'
        + "</div></article>";
    }).join("");

    host.innerHTML = '<div class="units-grid">' + cards + "</div>";

    if (strip) {
      const fakeRows = all.rows.map(r => ({ l: r[1], w: r[2], n: r[3], edge: r[6], edgeType: r[8] }));
      const em = U.edgeMetersByType(fakeRows);
      strip.hidden = false;
      strip.innerHTML = '<span class="pill pill-wood">' + UNITS.length + " وحدة</span>"
        + '<span class="pill">' + totalPieces + " قطعة مولّدة</span>"
        + (em.body > 0 ? '<span class="pill pill-amber">' + U.esc(WORKSHOP.bodyEdgeLabel) + ": <b>" + em.body.toFixed(2) + " م</b></span>" : "")
        + (em.door > 0 ? '<span class="pill pill-wood">' + U.esc(WORKSHOP.doorEdgeLabel) + ": <b>" + em.door.toFixed(2) + " م</b></span>" : "")
        + '<button type="button" class="btn btn-soft btn-xs units-print-all" data-unit-action="print-all"><svg class="icon"><use href="#i-print"/></svg>طباعة صور الوحدات</button>';
    }
  }

  // ---------------------------------------------------------------------------
  // تغييرات الوحدات: تسجيل «مستني الدمج» بدل ما القطع تتدمج وتتحسب لوحدها
  // ---------------------------------------------------------------------------
  function captureUnitsState() {
    return {
      units: JSON.parse(JSON.stringify(UNITS)),
      workshop: JSON.parse(JSON.stringify(WORKSHOP)),
      showAccessories: !!showAccessories,
      rows: UI.snapshotRows(),
      material: UI.materialSettingsSnapshotObject(),
      plan: ctx.snapshotPlan ? ctx.snapshotPlan() : null
    };
  }

  // لازم تتنده قبل أي تغيير في الوحدات عشان اللقطة تكون للحالة اللي قبله
  function ensurePendingSnapshot() {
    if (pendingMode === "merged") mergeUndo = null;
    if (!pendingUndo) pendingUndo = captureUnitsState();
    pendingMode = "pending";
  }

  function recomputeNextUnitSeq() {
    nextUnitSeq = UNITS.reduce((m, u) => {
      const match = /^u(\d+)$/.exec(u.id || "");
      return match ? Math.max(m, +match[1] + 1) : m;
    }, 1);
  }

  function clearUnitsPending() {
    pendingMode = null;
    pendingUndo = null;
    mergeUndo = null;
    pendingMessage = "";
    renderPendingBanner();
  }

  // تراجع مؤقت (10 ثواني على الأقل) بعد حذف وحدة — بيرجّعها في مكانها
  function clearUnitUndo() {
    if (!unitUndo) return;
    clearInterval(unitUndo.timer);
    if (unitUndo.bar.parentNode) unitUndo.bar.remove();
    unitUndo = null;
  }

  function showUnitUndo(unit, idx) {
    clearUnitUndo();
    const host = $("unitsListContainer");
    if (!host || !host.parentNode) return;
    const bar = document.createElement("div");
    bar.className = "undo-bar";
    bar.innerHTML = '<span class="undo-text">اتمسحت الوحدة «' + U.esc(unit.name) + '»</span>'
      + '<button type="button" class="btn btn-soft btn-sm">تراجع</button>'
      + '<span class="undo-count">10 ث</span>';
    host.parentNode.insertBefore(bar, host.nextSibling);
    let remaining = 10;
    const countEl = bar.querySelector(".undo-count");
    const timer = setInterval(() => {
      remaining--;
      if (countEl) countEl.textContent = remaining + " ث";
      if (remaining <= 0) clearUnitUndo();
    }, 1000);
    bar.querySelector("button").addEventListener("click", () => {
      const at = Math.max(0, Math.min(idx, UNITS.length));
      UNITS.splice(at, 0, unit);
      clearUnitUndo();
      renderUnitsList();
      stageUnitsChange("رجعت الوحدة «" + unit.name + "»");
      if (ctx.toast) ctx.toast("رجعت «" + unit.name + "» ✅");
    });
    unitUndo = { bar, timer };
  }

  function renderPendingBanner() {
    const host = $("unitsPendingBanner");
    if (!host) return;
    if (!pendingMode) {
      host.hidden = true;
      host.className = "units-pending";
      host.textContent = "";
      return;
    }
    const canUndo = pendingMode === "merged" ? !!mergeUndo : !!pendingUndo;
    const undoBtn = canUndo
      ? '<button type="button" class="btn btn-quiet btn-sm" data-unit-action="undo-units">تراجع</button>' : "";
    host.className = "units-pending " + (pendingMode === "merged" ? "is-merged" : "is-pending");
    host.innerHTML = pendingMode === "merged"
      ? '<span class="up-text"><b>اتدمجت قطع الوحدات واتحسبت الخطة.</b></span>'
        + '<span class="up-actions">' + undoBtn + "</span>"
      : '<span class="up-text"><b>' + U.esc(pendingMessage || "فيه تغيير في الوحدات") + '</b> — القطع لسه مش مدموجة في جدول القطع.</span>'
        + '<span class="up-actions"><button type="button" class="btn btn-primary btn-sm" data-unit-action="merge-units">دمج القطع وحساب</button>'
        + undoBtn + "</span>";
    host.hidden = false;
  }

  function stageUnitsChange(message) {
    if (!pendingUndo && pendingMode !== "pending") ensurePendingSnapshot();
    pendingMode = "pending";
    if (message) pendingMessage = message;
    renderUnitsList();
    renderPendingBanner();
    if (ctx.onUnitsChanged) ctx.onUnitsChanged({ pending: true });
  }

  function restoreUnitsState(snap) {
    clearUnitUndo();
    UNITS = JSON.parse(JSON.stringify(snap.units || []));
    recomputeNextUnitSeq();
    if (snap.workshop) WORKSHOP = UE.normalizeWorkshop(snap.workshop);
    showAccessories = snap.showAccessories === undefined ? showAccessories : !!snap.showAccessories;
    const accToggle = $("showAccessoriesToggle");
    if (accToggle) accToggle.checked = showAccessories;
    editingId = null;
    resetPreviewView();
    // الصفوف الأول وبعدها إعدادات الخامات — عشان جدول الخامات القديم ما يتقراش بالغلط
    UI.restoreRows(snap.rows || []);
    UI.setMaterialSettings(snap.material || {});
    UI.syncMaterialSettings();
    draft = makeInitialDraft(draft.type);
    renderUnitForm();
    renderUnitsList();
    if (ctx.restorePlan) ctx.restorePlan(snap.plan);
    if (ctx.onUnitsChanged) ctx.onUnitsChanged({ restored: true });
  }

  function undoUnitsChange() {
    const snap = pendingMode === "merged" ? mergeUndo : pendingUndo;
    if (!snap) return;
    clearUnitsPending();
    restoreUnitsState(snap);
    if (ctx.toast) ctx.toast("رجعت الحالة اللي قبل التغيير ✅");
  }

  // الدمج وإعادة الحساب بزر صريح فقط
  async function syncUnitsToPiecesAndCalc(opts) {
    opts = opts || {};
    if (pendingMode !== "pending") return;
    clearUnitUndo();
    let clearSamples = false;
    if (UNITS.length && UI.isDefaultSampleTable()) {
      clearSamples = await Dialog.confirm("جدول القطع فيه القطع التجريبية الافتراضية. أمسحها وأبدأ بقطع وحداتك؟", {
        title: "مسح القطع التجريبية؟", confirmLabel: "امسح وابدأ"
      });
    }
    const gs = readGlobalSettingsSafe();
    const all = UE.generateAllUnits(UNITS, WORKSHOP, gs);
    UI.syncUnitRows(all.rows, { clearAll: clearSamples });
    renderUnitsList();
    updateTabBadges();
    mergeUndo = pendingUndo;
    pendingUndo = null;
    pendingMode = "merged";
    renderPendingBanner();
    if (ctx.onUnitsChanged) ctx.onUnitsChanged({ recalc: true });
  }

  // هل فيه وحدات في القائمة وقطعها مش مدموجة في الجدول؟ (بعد فتح شغلانة قديمة)
  function unitsRowsOutOfSync() {
    if (!UNITS.length) return false;
    const gs = readGlobalSettingsSafe();
    const all = UE.generateAllUnits(UNITS, WORKSHOP, gs);
    const norm = row => JSON.stringify((row || []).slice(0, 11).map(v => v === undefined || v === null ? "" : String(v)));
    const generated = all.rows.map(norm).sort();
    const current = UI.snapshotRows().filter(row => row[9]).map(norm).sort();
    return generated.length !== current.length || generated.some((row, i) => row !== current[i]);
  }

  function saveUnitFromForm() {
    draft = readDraftFromDom();
    const gs = readGlobalSettingsSafe();
    const v = UE.validateUnit(draft, WORKSHOP, gs);
    if (!v.ok) {
      renderUnitPreview();
      if (ctx.toast) ctx.toast("راجع مقاسات الوحدة — الأخطاء ظاهرة تحت المعاينة.");
      return;
    }

    ensurePendingSnapshot();
    let message;
    if (editingId) {
      const idx = UNITS.findIndex(u => u.id === editingId);
      if (idx >= 0) UNITS[idx] = { ...v.unit, id: editingId };
      editingId = null;
      message = "اتحدّثت الوحدة «" + v.unit.name + "»";
    } else {
      const newUnit = { ...v.unit, id: nextId() };
      UNITS.push(newUnit);
      message = "اتضافت الوحدة «" + newUnit.name + "»";
    }

    draft = makeInitialDraft(v.unit.type);
    resetPreviewView();
    renderUnitForm();
    stageUnitsChange(message);
    if (ctx.toast) ctx.toast(message + " — ادمج القطع لما تكون جاهز.");
  }

  // ---------------------------------------------------------------------------
  // نافذة إعدادات الورشة
  // ---------------------------------------------------------------------------
  function populateWorkshopDialog() {
    const ws = WORKSHOP;
    const set = (id, v) => { const el = $(id); if (el) el.value = v; };
    set("ws_tBodyMm", ws.tBodyMm);
    set("ws_tDoorMm", ws.tDoorMm);
    set("ws_backThickPreset", ws.backThickPreset);
    set("ws_tBackMm", ws.tBackMm);
    if ($("ws_tBackMmWrap")) $("ws_tBackMmWrap").hidden = ws.backThickPreset !== "custom";
    set("ws_drawerBottomPreset", ws.drawerBottomPreset);
    set("ws_tDrawerBottomMm", ws.tDrawerBottomMm);
    if ($("ws_tDrawerBottomWrap")) $("ws_tDrawerBottomWrap").hidden = ws.drawerBottomPreset !== "custom";
    set("ws_grooveDepthMm", ws.grooveDepthMm);
    set("ws_backClearanceMm", ws.backClearanceMm);
    set("ws_stretcherW", ws.stretcherW);
    set("ws_legHeight", ws.legHeight);
    set("ws_doorGapMm", ws.doorGapMm);
    set("ws_shelfWidthGapMm", ws.shelfWidthGapMm);
    set("ws_shelfDepthSetback", ws.shelfDepthSetback);
    set("ws_drawerRunnerPreset", ws.drawerRunnerPreset);
    set("ws_drawerRunnerDeductionMm", ws.drawerRunnerDeductionMm);
    if ($("ws_runnerDedWrap")) $("ws_runnerDedWrap").hidden = ws.drawerRunnerPreset !== "custom";
    set("ws_drawerBoxBackGap", ws.drawerBoxBackGap);
    set("ws_drawerBoxHeightClearance", ws.drawerBoxHeightClearance);
    set("ws_drawerHandleProfileCm", ws.drawerHandleProfileCm);
    set("ws_drawerRunnerHeightCm", ws.drawerRunnerHeightCm);
    set("ws_drawerHandleGapCm", ws.drawerHandleGapCm);
    set("ws_minOffcutCm", ws.minOffcutCm);
    set("ws_matBody", ws.matBody);
    set("ws_matDoor", ws.matDoor);
    set("ws_matBack", ws.matBack);
    set("ws_bodyEdgeLabel", ws.bodyEdgeLabel);
    set("ws_doorEdgeLabel", ws.doorEdgeLabel);
    set("ws_grainMode", ws.grainMode);
    const tk = $("ws_includeToeKick");
    if (tk) tk.checked = !!ws.includeToeKick;
  }

  function readWorkshopFromDialog() {
    const val = id => ($(id) ? $(id).value : "");
    const raw = {
      tBodyMm: val("ws_tBodyMm"),
      tDoorMm: val("ws_tDoorMm"),
      backThickPreset: val("ws_backThickPreset"),
      tBackMm: val("ws_tBackMm"),
      drawerBottomPreset: val("ws_drawerBottomPreset"),
      tDrawerBottomMm: val("ws_tDrawerBottomMm"),
      grooveDepthMm: val("ws_grooveDepthMm"),
      backClearanceMm: val("ws_backClearanceMm"),
      stretcherW: val("ws_stretcherW"),
      legHeight: val("ws_legHeight"),
      doorGapMm: val("ws_doorGapMm"),
      shelfWidthGapMm: val("ws_shelfWidthGapMm"),
      shelfDepthSetback: val("ws_shelfDepthSetback"),
      drawerRunnerPreset: val("ws_drawerRunnerPreset"),
      drawerRunnerDeductionMm: val("ws_drawerRunnerDeductionMm"),
      drawerBoxBackGap: val("ws_drawerBoxBackGap"),
      drawerBoxHeightClearance: val("ws_drawerBoxHeightClearance"),
      drawerHandleProfileCm: val("ws_drawerHandleProfileCm"),
      drawerRunnerHeightCm: val("ws_drawerRunnerHeightCm"),
      drawerHandleGapCm: val("ws_drawerHandleGapCm"),
      minOffcutCm: val("ws_minOffcutCm"),
      matBody: val("ws_matBody"),
      matDoor: val("ws_matDoor"),
      matBack: val("ws_matBack"),
      bodyEdgeLabel: val("ws_bodyEdgeLabel"),
      doorEdgeLabel: val("ws_doorEdgeLabel"),
      grainMode: val("ws_grainMode"),
      includeToeKick: $("ws_includeToeKick") ? $("ws_includeToeKick").checked : false
    };
    return UE.normalizeWorkshop(raw);
  }

  function openWorkshopDialog() {
    populateWorkshopDialog();
    const dlg = $("workshopDialog");
    if (dlg && dlg.showModal) dlg.showModal();
  }

  function closeWorkshopDialog() {
    const dlg = $("workshopDialog");
    if (dlg && dlg.open) dlg.close();
  }

  function applyWorkshop(saveAsDefault) {
    if (UNITS.length) ensurePendingSnapshot();
    WORKSHOP = readWorkshopFromDialog();
    renderUnitForm();
    if (UNITS.length) stageUnitsChange("إعدادات الورشة اتغيرت");
    else if (ctx.onWorkshopChanged) ctx.onWorkshopChanged();
    if (saveAsDefault) {
      const res = Store.saveWorkshopDefaults(WORKSHOP);
      if (ctx.toast) ctx.toast(res.ok ? "اتحفظت إعدادات الورشة كافتراضي واتطبقت ✅" : res.error);
    } else if (ctx.toast) {
      ctx.toast("اتطبقت إعدادات الورشة على الشغلانة ✅");
    }
    closeWorkshopDialog();
  }

  // ---------------------------------------------------------------------------
  // الحالة العامة للمشروع (حفظ/تحميل/تهيئة)
  // ---------------------------------------------------------------------------
  function getState() {
    return {
      workshop: JSON.parse(JSON.stringify(WORKSHOP)),
      units: JSON.parse(JSON.stringify(UNITS)),
      showAccessories: !!showAccessories
    };
  }

  function setState(state, opts) {
    opts = opts || {};
    state = state || {};
    const savedDefaults = Store.getWorkshopDefaults();
    WORKSHOP = UE.normalizeWorkshop(state.workshop || savedDefaults || UE.DEFAULT_WORKSHOP);
    UNITS = Array.isArray(state.units) ? state.units.map(u => UE.normalizeUnit(u, WORKSHOP)) : [];
    showAccessories = state.showAccessories === undefined ? true : !!state.showAccessories;
    const accToggle = $("showAccessoriesToggle");
    if (accToggle) accToggle.checked = showAccessories;
    recomputeNextUnitSeq();
    editingId = null;
    clearUnitsPending();
    draft = makeInitialDraft(draft.type);
    resetPreviewView();
    renderUnitForm();
    renderUnitsList();
    // شغلانة محفوظة فيها وحدات من غير قطعها المدموجة؟ نوضّح ونستنى الدمج الصريح.
    if (unitsRowsOutOfSync()) {
      pendingMode = "pending";
      pendingMessage = "فيه وحدات قطعها مش مدموجة في الجدول";
      renderPendingBanner();
    }
    if (!opts.keepTab) {
      switchTab(UNITS.length > 0 ? "units" : "pieces");
    }
  }

  function resetToDefaults() {
    const savedDefaults = Store.getWorkshopDefaults();
    WORKSHOP = UE.normalizeWorkshop(savedDefaults || UE.DEFAULT_WORKSHOP);
    UNITS = [];
    editingId = null;
    nextUnitSeq = 1;
    showAccessories = true;
    clearUnitsPending();
    const accToggle = $("showAccessoriesToggle");
    if (accToggle) accToggle.checked = true;
    draft = makeInitialDraft("base_cabinet");
    resetPreviewView();
    renderUnitForm();
    renderUnitsList();
  }

  function setShowAccessories(val) {
    showAccessories = !!val;
    const accToggle = $("showAccessoriesToggle");
    if (accToggle) accToggle.checked = showAccessories;
  }

  function init(context) {
    ctx = context || {};
    const savedDefaults = Store.getWorkshopDefaults();
    if (savedDefaults) WORKSHOP = UE.normalizeWorkshop(savedDefaults);
    draft = makeInitialDraft("base_cabinet");

    // التبويبات
    const uBtn = $("tabUnitsBtn"), pBtn = $("tabPiecesBtn");
    if (uBtn) uBtn.addEventListener("click", () => switchTab("units"));
    if (pBtn) pBtn.addEventListener("click", () => switchTab("pieces"));
    // تنقل بالكيبورد جوه التبويبات (RTL: شمال = التالي)
    const tablist = document.querySelector(".step-tabs");
    if (tablist) {
      tablist.addEventListener("keydown", e => {
        const tabs = [uBtn, pBtn].filter(Boolean);
        const idx = tabs.indexOf(document.activeElement);
        if (idx === -1) return;
        let next = null;
        if (e.key === "ArrowLeft") next = tabs[(idx + 1) % tabs.length];
        else if (e.key === "ArrowRight") next = tabs[(idx - 1 + tabs.length) % tabs.length];
        else if (e.key === "Home") next = tabs[0];
        else if (e.key === "End") next = tabs[tabs.length - 1];
        if (!next) return;
        e.preventDefault();
        next.focus();
        switchTab(next === uBtn ? "units" : "pieces");
      });
    }

    // تصنيفات الوحدات
    document.querySelectorAll("[data-unit-cat]").forEach(btn => {
      btn.addEventListener("click", () => {
        activeCategory = btn.dataset.unitCat;
        document.querySelectorAll("[data-unit-cat]").forEach(b => b.classList.toggle("is-active", b === btn));
        populateTypeSelect();
        renderUnitForm();
      });
    });

    // مراقبة تغيرات فورم الوحدة للمعاينة الفورية
    const card = $("unitBuilderCard");
    if (card) {
      card.addEventListener("change", e => {
        if (e.target.id === "uf_type") {
          const prevId = draft.id;
          draft = makeInitialDraft(e.target.value);
          if (editingId) draft.id = prevId;
          resetPreviewView();
          renderUnitForm();
          return;
        }
        draft = readDraftFromDom();
        if (["uf_heightMode", "uf_assembly", "uf_topType", "uf_topMode", "uf_backMode", "uf_drawerMode",
          "uf_runnerPreset", "uf_drawerBoxDMode", "uf_drawerBoxHMode", "uf_tallLayout",
          "uf_railOrient", "uf_frontRailMode", "uf_doorShortenMode",
          "uf_doors", "uf_bottomDoors", "uf_bottomDrawers"].includes(e.target.id)) {
          renderUnitForm();
        } else {
          renderUnitPreview();
        }
      });
      card.addEventListener("input", e => {
        if (e.target.id === "uf_type") return;
        draft = readDraftFromDom();
        renderUnitPreview();
      });
      card.addEventListener("click", e => {
        const modeBtn = e.target.closest("[data-unit-preview]");
        if (modeBtn) {
          previewMode = modeBtn.dataset.unitPreview === "3d" ? "3d" : "2d";
          draft = readDraftFromDom();
          renderUnitPreview();
          return;
        }
        if (e.target.closest("#unitDoorsToggle")) {
          doorsOpen = !doorsOpen;
          draft = readDraftFromDom();
          renderUnitPreview();
          return;
        }
        if (e.target.closest("#unitResetViewBtn")) {
          if (previewMode === "3d") {
            draft = readDraftFromDom();
            resetPreviewView();
            renderUnitPreview();
          }
          return;
        }
        if (e.target.closest("#unitPiecesToggle")) {
          const piecesEl = $("unitPreviewPieces");
          const toggleBtn = $("unitPiecesToggle");
          if (piecesEl) {
            const show = piecesEl.hidden;
            piecesEl.hidden = !show;
            if (toggleBtn) {
              toggleBtn.setAttribute("aria-expanded", show ? "true" : "false");
              const label = toggleBtn.querySelector("span");
              if (label) label.textContent = show ? "إخفاء القطع" : "عرض القطع";
            }
          }
          return;
        }
        if (e.target.closest("#printUnitBtn")) {
          printDraftUnit();
          return;
        }
        const act = e.target.closest("[data-unit-action]");
        if (!act) return;
        if (act.dataset.unitAction === "sync-groove") {
          const gt = $("grooveThick");
          if (gt) {
            gt.value = String(WORKSHOP.tBackMm);
            gt.dispatchEvent(new Event("input", { bubbles: true }));
          }
          renderUnitPreview();
        }
      });
    }

    // لف زاوية المعاينة ثلاثية الأبعاد بالسحب (ماوس أو إصبع) — Pointer Events
    const previewWrap = $("unitPreviewSvg");
    if (previewWrap && U3) {
      let drag = null;
      let raf = null;
      let rafCancel = null;
      const cancelDragRender = () => {
        if (raf !== null && rafCancel) rafCancel(raf);
        raf = null;
        rafCancel = null;
      };
      const endDrag = e => {
        if (!drag) return;
        if (e && e.pointerId !== undefined && e.pointerId !== drag.id) return;
        const id = drag.id;
        const moved = drag.moved;
        drag = null;
        cancelDragRender();
        previewWrap.classList.remove("is-dragging");
        try {
          if (previewWrap.hasPointerCapture && previewWrap.hasPointerCapture(id)) previewWrap.releasePointerCapture(id);
        } catch (_) { /* ignore */ }
        if (moved) renderUnitPreview();
        else updatePreviewTools();
      };
      previewWrap.addEventListener("pointerdown", e => {
        if (previewMode !== "3d") return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        if (!previewWrap.querySelector("svg.unit-3d-svg")) return;
        drag = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY, moved: false };
        previewWrap.classList.add("is-dragging");
        try { previewWrap.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        if (e.cancelable) e.preventDefault();
      });
      previewWrap.addEventListener("pointermove", e => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.lastX;
        const dy = e.clientY - drag.lastY;
        if (!dx && !dy) return;
        drag.lastX = e.clientX;
        drag.lastY = e.clientY;
        drag.moved = true;
        previewView = U3.rotateViewByDrag(previewView, dx, dy);
        if (e.cancelable) e.preventDefault();
        if (raf === null) {
          const hasRaf = typeof requestAnimationFrame === "function";
          rafCancel = hasRaf ? cancelAnimationFrame : clearTimeout;
          raf = hasRaf
            ? requestAnimationFrame(() => {
              raf = null;
              rafCancel = null;
              if (!drag) return;
              renderPreviewDrawing();
              updatePreviewTools();
            })
            : setTimeout(() => {
              raf = null;
              rafCancel = null;
              if (!drag) return;
              renderPreviewDrawing();
              updatePreviewTools();
            }, 16);
        }
      });
      previewWrap.addEventListener("pointerup", endDrag);
      previewWrap.addEventListener("pointercancel", endDrag);
      previewWrap.addEventListener("lostpointercapture", endDrag);
    }

    if ($("saveUnitBtn")) $("saveUnitBtn").addEventListener("click", saveUnitFromForm);
    if ($("cancelUnitBtn")) $("cancelUnitBtn").addEventListener("click", () => {
      editingId = null;
      draft = makeInitialDraft(draft.type);
      resetPreviewView();
      renderUnitForm();
      renderUnitsList();
    });
    if ($("resetUnitFormBtn")) $("resetUnitFormBtn").addEventListener("click", () => {
      editingId = null;
      draft = makeInitialDraft(draft.type);
      resetPreviewView();
      renderUnitForm();
      renderUnitsList();
    });

    // شريط «مستني الدمج / اتدمج» — الدمج والتراجع بأزرار صريحة
    const pendingHost = $("unitsPendingBanner");
    if (pendingHost) {
      pendingHost.addEventListener("click", e => {
        const btn = e.target.closest("[data-unit-action]");
        if (!btn) return;
        if (btn.dataset.unitAction === "merge-units") syncUnitsToPiecesAndCalc({});
        else if (btn.dataset.unitAction === "undo-units") undoUnitsChange();
      });
    }

    // أحداث قائمة الوحدات
    const summaryStrip = $("unitsSummaryStrip");
    if (summaryStrip) {
      summaryStrip.addEventListener("click", e => {
        const btn = e.target.closest('[data-unit-action="print-all"]');
        if (!btn || !UNITS.length) return;
        if (root.Herfa.print && root.Herfa.print.printUnits) {
          root.Herfa.print.printUnits({
            units: UNITS, workshop: WORKSHOP, globalSettings: readGlobalSettingsSafe(), doorsOpen
          });
        }
      });
    }

    const listHost = $("unitsListContainer");
    if (listHost) {
      listHost.addEventListener("click", async e => {
        const btn = e.target.closest("[data-unit-item]");
        if (!btn) return;
        const itemCard = btn.closest("[data-uid]");
        if (!itemCard) return;
        const uid = itemCard.dataset.uid;
        const idx = UNITS.findIndex(u => u.id === uid);
        if (idx < 0) return;
        const action = btn.dataset.unitItem;
        if (action === "edit") {
          editingId = uid;
          draft = UE.normalizeUnit({ ...UNITS[idx] }, WORKSHOP);
          resetPreviewView();
          activeCategory = "all";
          document.querySelectorAll("[data-unit-cat]").forEach(b => b.classList.toggle("is-active", b.dataset.unitCat === "all"));
          renderUnitForm();
          renderUnitsList();
          if ($("unitBuilderCard")) $("unitBuilderCard").scrollIntoView({ behavior: "smooth", block: "nearest" });
        } else if (action === "print") {
          if (root.Herfa.print && root.Herfa.print.printUnit) {
            root.Herfa.print.printUnit({
              unit: UNITS[idx], workshop: WORKSHOP, globalSettings: readGlobalSettingsSafe(), doorsOpen
            });
          }
        } else if (action === "duplicate") {
          const src = UNITS[idx];
          const copy = UE.normalizeUnit({ ...src, id: nextId(), name: src.name + " (نسخة)" }, WORKSHOP);
          ensurePendingSnapshot();
          UNITS.splice(idx + 1, 0, copy);
          stageUnitsChange("اتكررت الوحدة «" + src.name + "»");
          if (ctx.toast) ctx.toast("اتكررت الوحدة — ادمج القطع لما تكون جاهز.");
        } else if (action === "delete") {
          const name = UNITS[idx].name;
          const ok = await Dialog.confirm("أمسح وحدة «" + name + "» وكل قطعها التلقائية؟", {
            title: "حذف وحدة", confirmLabel: "امسح الوحدة", danger: true
          });
          if (!ok) return;
          ensurePendingSnapshot();
          const removed = UNITS[idx];
          UNITS.splice(idx, 1);
          if (editingId === uid) {
            editingId = null;
            draft = makeInitialDraft(draft.type);
            resetPreviewView();
            renderUnitForm();
          }
          stageUnitsChange("اتمسحت الوحدة «" + name + "»");
          showUnitUndo(removed, idx);
          if (ctx.toast) ctx.toast("اتمسحت «" + name + "» — ادمج القطع لما تكون جاهز.");
        }
      });
    }

    // نافذة إعدادات الورشة
    if ($("openWorkshopBtn")) $("openWorkshopBtn").addEventListener("click", openWorkshopDialog);
    if ($("wsCloseBtn")) $("wsCloseBtn").addEventListener("click", closeWorkshopDialog);
    if ($("wsApplyBtn")) $("wsApplyBtn").addEventListener("click", () => applyWorkshop(false));
    if ($("wsSaveDefaultBtn")) $("wsSaveDefaultBtn").addEventListener("click", () => applyWorkshop(true));
    if ($("wsResetBtn")) $("wsResetBtn").addEventListener("click", () => {
      WORKSHOP = UE.normalizeWorkshop(UE.DEFAULT_WORKSHOP);
      populateWorkshopDialog();
    });
    const wsDlg = $("workshopDialog");
    if (wsDlg) {
      wsDlg.addEventListener("click", e => { if (e.target === wsDlg) closeWorkshopDialog(); });
      wsDlg.addEventListener("change", e => {
        if (e.target.id === "ws_backThickPreset") {
          const p = e.target.value;
          if ($("ws_tBackMmWrap")) $("ws_tBackMmWrap").hidden = p !== "custom";
          if (p === "5" || p === "8") {
            $("ws_tBackMm").value = p;
            const mb = $("ws_matBack").value.trim();
            if (mb === "ضهر 5مم" || mb === "ضهر 8مم") $("ws_matBack").value = "ضهر " + p + "مم";
          }
        }
        if (e.target.id === "ws_drawerBottomPreset") {
          const p = e.target.value;
          if ($("ws_tDrawerBottomWrap")) $("ws_tDrawerBottomWrap").hidden = p !== "custom";
          if (p === "5" || p === "8") $("ws_tDrawerBottomMm").value = p;
        }
        if (e.target.id === "ws_drawerRunnerPreset") {
          const p = e.target.value;
          if ($("ws_runnerDedWrap")) $("ws_runnerDedWrap").hidden = p !== "custom";
          if (UE.RUNNER_PRESETS[p]) $("ws_drawerRunnerDeductionMm").value = UE.RUNNER_PRESETS[p].deductionMm;
        }
      });
    }

    // زر تفعيل/إخفاء الإكسسوارات
    const accToggle = $("showAccessoriesToggle");
    if (accToggle) {
      accToggle.checked = showAccessories;
      accToggle.addEventListener("change", () => {
        showAccessories = accToggle.checked;
        if (ctx.onAccessoriesToggled) ctx.onAccessoriesToggled(showAccessories);
      });
    }

    // تحديث شارة جدول القطع لما الجدول يتغير
    const piecesBody = $("piecesBody");
    if (piecesBody) {
      piecesBody.addEventListener("input", updateTabBadges);
      piecesBody.addEventListener("change", updateTabBadges);
    }

    // عند تغير إعدادات المفحار العامة: حدث معاينة الوحدة والوحدات
    ["grooveDist", "grooveThick"].forEach(id => {
      const el = $(id);
      if (el) el.addEventListener("input", () => {
        renderUnitPreview();
        if (!UNITS.length) return;
        // فيه تغيير مستني الدمج؟ منلمسش الجدول لحد ما يتدمج.
        if (pendingMode === "pending") return;
        if (pendingMode === "merged") { mergeUndo = null; pendingMode = null; renderPendingBanner(); }
        // تغيير المفحار بيغيّر قطع الوحدات → نحدّثها ونعلّم النتيجة قديمة (بدون إعادة تقطيع)
        const gs = readGlobalSettingsSafe();
        const all = UE.generateAllUnits(UNITS, WORKSHOP, gs);
        UI.syncUnitRows(all.rows);
        renderUnitsList();
        if (ctx.onUnitsChanged) ctx.onUnitsChanged({ recalc: false });
      });
    });

    renderUnitForm();
    renderUnitsList();
    renderPendingBanner();
    switchTab("units");
  }

  root.Herfa.unitsUI = {
    init, getState, setState, resetToDefaults, setShowAccessories,
    switchTab, updateTabBadges, renderUnitPreview, renderUnitsList,
    syncUnitsToPiecesAndCalc, undoUnitsChange, stageUnitsChange,
    hasPendingUnits: () => pendingMode === "pending"
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
