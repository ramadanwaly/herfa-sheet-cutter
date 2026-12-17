/* حاسبة تقطيع الألواح — حرفة
 * manual-edit.js: التعديل اليدوي للتوزيع — سحب القطع بين الألواح بنفس اللوح،
 * لف 90°، نقل قطعة للوح جديد، تراجع، مع الحفاظ على مسافة الشفرة.
 * أي تعديل يدوي بيبطّل شجرة القص (تسلسل القص) وبيظهر تنبيه في الشاشة.
 */
(function (root) {
  "use strict";
  let ctx = {};
  let pieceActions = null;
  let drag = null;
  let suppressClickUntil = 0;

  function init(context) {
    ctx = context || {};
    const rootEl = document.getElementById("resultContent");
    if (!rootEl) return;

    rootEl.addEventListener("click", e => {
      if (drag) return;
      if (Date.now() < suppressClickUntil) {
        suppressClickUntil = 0;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const piece = e.target.closest(".piece");
      if (piece && piece.closest(".sheet")) showPieceActions(piece);
    });

    rootEl.addEventListener("pointerdown", e => {
      const el = e.target.closest(".piece");
      if (!el || !current()) return;
      const plan = ctx.getPlan();
      const g = +el.dataset.g, si = +el.dataset.s, ii = +el.dataset.i;
      const sheetEl = el.closest(".sheet");
      if (!sheetEl || !plan.groups[g] || !plan.groups[g].sheets[si]) return;
      const rect = el.getBoundingClientRect();
      drag = {
        el, g, si, ii, sheetEl,
        grabDX: e.clientX - rect.left, grabDY: e.clientY - rect.top,
        startX: e.clientX, startY: e.clientY,
        wPx: rect.width, hPx: rect.height,
        moved: false, target: null,
        oldStyle: el.getAttribute("style") || "",
        pointerId: e.pointerId
      };
      el.classList.add("dragging");
      el.style.position = "fixed";
      el.style.width = rect.width + "px";
      el.style.height = rect.height + "px";
      el.style.left = rect.left + "px";
      el.style.top = rect.top + "px";
      el.style.right = "auto";
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      // ملاحظة: مفيش preventDefault هنا عشان الكليك والدبل-كليك يشتغلوا عادي
    });

    rootEl.addEventListener("pointermove", e => {
      if (!drag) return;
      const plan = ctx.getPlan();
      if (!plan) return;
      if (!drag.moved) {
        // حركة بسيطة جدًا = كليك مش سحب
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 6) return;
        drag.moved = true;
      }
      const left = e.clientX - drag.grabDX, top = e.clientY - drag.grabDY;
      drag.el.style.left = left + "px";
      drag.el.style.top = top + "px";
      const group = plan.groups[drag.g];
      const p = group.sheets[drag.si].items[drag.ii];
      drag.target = null;
      rootEl.querySelectorAll('.sheet[data-g="' + drag.g + '"]').forEach(sheetEl => {
        sheetEl.classList.remove("drop-target");
        const r = sheetEl.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
        const cmPx = r.width / group.sheetL;
        const tsi = +sheetEl.dataset.s;
        const items = group.sheets[tsi].items;
        const skip = (tsi === drag.si) ? drag.ii : -1;
        const k = group.kerf || 0;
        const xc = [0, group.usableL - p.l], yc = [0, group.usableW - p.w];
        items.forEach((q, qi) => {
          if (qi === skip) return;
          xc.push(q.x, q.x + q.l + k, q.x - p.l - k, q.x + q.l - p.l);
          yc.push(q.y, q.y + q.w + k, q.y - p.w - k, q.y + q.w - p.w);
        });
        const r1 = v => Math.round(v * 10) / 10;
        const xRaw = r1((r.right - (left + drag.wPx)) / cmPx - group.trim);
        const yRaw = r1((top - r.top) / cmPx - group.trim);
        const xSnap = snapAxis(xRaw, xc), ySnap = snapAxis(yRaw, yc);
        // اللصق الذكي لازم ما يخرّبش محاولة صالحة
        let x = xSnap, y = ySnap;
        if (!fitsAt(items, skip, x, y, p.l, p.w, group)) {
          if (fitsAt(items, skip, xRaw, yRaw, p.l, p.w, group)) { x = xRaw; y = yRaw; }
          else if (fitsAt(items, skip, xSnap, yRaw, p.l, p.w, group)) y = yRaw;
          else if (fitsAt(items, skip, xRaw, ySnap, p.l, p.w, group)) x = xRaw;
        }
        const ok = fitsAt(items, skip, x, y, p.l, p.w, group);
        drag.target = { si: tsi, x, y, ok };
        if (ok) sheetEl.classList.add("drop-target");
      });
      drag.el.classList.toggle("invalid", !(drag.target && drag.target.ok));
    });

    const finishDrag = cancelled => {
      if (!drag) return;
      const d = drag; drag = null;
      try { d.el.releasePointerCapture(d.pointerId); } catch (_) {}
      rootEl.querySelectorAll(".sheet.drop-target").forEach(el => el.classList.remove("drop-target"));
      if (cancelled || !d.moved) {
        // كليك بسيط: رجّع العنصر مكانه من غير إعادة رسم عشان الدبل-كليك والكليك يوصلوا
        d.el.classList.remove("dragging");
        d.el.setAttribute("style", d.oldStyle);
        return;
      }
      suppressClickUntil = Date.now() + 400;
      const plan = ctx.getPlan();
      if (d.target && d.target.ok && plan) {
        recordManualState();
        const group = plan.groups[d.g];
        const p = group.sheets[d.si].items.splice(d.ii, 1)[0];
        p.x = Math.round(d.target.x * 10) / 10;
        p.y = Math.round(d.target.y * 10) / 10;
        group.sheets[d.target.si].items.push(p);
        // اشطب الألواح الفاضية، والترقيم بيتظبط لوحده بعد الرسم
        group.sheets = group.sheets.filter(sh => sh.items.length > 0);
        invalidateTrees(group);
        plan.manual = true;
        ctx.render();
      } else {
        ctx.toast("الموضع ده مش صالح: بره حدود اللوح أو فيه تداخل مع قطعة تانية.");
        ctx.render();
      }
    };
    rootEl.addEventListener("pointerup", () => finishDrag(false));
    rootEl.addEventListener("pointercancel", () => finishDrag(true));

    rootEl.addEventListener("dblclick", e => {
      const el = e.target.closest(".piece");
      if (!el || !current()) return;
      rotateManualPiece(+el.dataset.g, +el.dataset.s, +el.dataset.i);
    });

    document.addEventListener("click", e => {
      const button = e.target.closest(".piece-actions [data-piece-action]");
      if (button) {
        const toolbar = button.closest(".piece-actions");
        const g = +toolbar.dataset.g, si = +toolbar.dataset.s, ii = +toolbar.dataset.i;
        hidePieceActions();
        if (button.dataset.pieceAction === "rotate") rotateManualPiece(g, si, ii);
        else if (button.dataset.pieceAction === "new-sheet") movePieceToNewSheet(g, si, ii);
        else if (button.dataset.pieceAction === "undo") undoManual();
        return;
      }
      if (!e.target.closest(".piece") && !e.target.closest(".piece-actions")) hidePieceActions();
    });

    window.addEventListener("scroll", () => { if (pieceActions) hidePieceActions(); }, { passive: true });
    window.addEventListener("resize", () => { if (pieceActions) hidePieceActions(); });
  }

  function current() {
    const plan = ctx.getPlan && ctx.getPlan();
    return !!(plan && ctx.isCurrent && ctx.isCurrent());
  }

  function snapAxis(v, cands) {
    let best = v, bd = 0.6;
    cands.forEach(c => { const d = Math.abs(c - v); if (d < bd) { bd = d; best = c; } });
    return Math.round(best * 10) / 10;
  }

  function fitsAt(items, skip, x, y, l, w, group) {
    if (x < -0.001 || y < -0.001 || x + l > group.usableL + 0.001 || y + w > group.usableW + 0.001) return false;
    const k = group.kerf || 0;
    return items.every((q, qi) => qi === skip
      || x >= q.x + q.l + k - 0.001 || x + l + k <= q.x + 0.001
      || y >= q.y + q.w + k - 0.001 || y + w + k <= q.y + 0.001);
  }

  // أي تعديل يدوي بيلغي شجرة القص لكل ألواح الخامة → تسلسل القص يبقى غير متاح
  function invalidateTrees(group) {
    group.sheets.forEach(sh => { sh.tree = null; });
  }

  function recordManualState() {
    const plan = ctx.getPlan && ctx.getPlan();
    if (!plan) return;
    if (!Array.isArray(plan.history)) plan.history = [];
    plan.history.push({ groups: JSON.parse(JSON.stringify(plan.groups)), manual: plan.manual });
    if (plan.history.length > 30) plan.history.shift();
  }

  function undoManual() {
    const plan = ctx.getPlan && ctx.getPlan();
    if (!plan || !plan.history || !plan.history.length) return;
    const previous = plan.history.pop();
    plan.groups = previous.groups;
    plan.manual = previous.manual;
    ctx.render();
  }

  function rotateManualPiece(g, si, ii) {
    if (!current()) { if (ctx.toast) ctx.toast("المدخلات اتغيرت — اضغط «احسب التقطيع» الأول."); return; }
    const plan = ctx.getPlan();
    const group = plan.groups[g];
    const items = group && group.sheets[si] && group.sheets[si].items;
    const piece = items && items[ii];
    if (!piece) return;
    const mode = (piece.grain && piece.grain !== "auto") ? piece.grain : plan.direction;
    if (mode !== "auto") {
      ctx.toast("ما ينفعش تلف القطعة دي: اتجاه العرق محدد"
        + (piece.grain && piece.grain !== "auto" ? " للقطعة" : " للتقطيع العام") + ".");
      return;
    }
    if (!fitsAt(items, ii, piece.x, piece.y, piece.w, piece.l, group)) {
      ctx.toast("ما فيش مكان للمقاس بعد اللف في نفس الموضع.");
      return;
    }
    recordManualState();
    [piece.l, piece.w] = [piece.w, piece.l];
    piece.rot = !piece.rot;
    invalidateTrees(group);
    plan.manual = true;
    ctx.render();
  }

  function movePieceToNewSheet(g, si, ii) {
    if (!current()) { if (ctx.toast) ctx.toast("المدخلات اتغيرت — اضغط «احسب التقطيع» الأول."); return; }
    const plan = ctx.getPlan();
    const group = plan.groups[g];
    const source = group && group.sheets[si];
    const piece = source && source.items[ii];
    if (!piece) return;
    if (source.items.length === 1) {
      ctx.toast("القطعة هي الوحيدة على اللوح بالفعل.");
      return;
    }
    recordManualState();
    source.items.splice(ii, 1);
    piece.x = 0; piece.y = 0;
    group.sheets = group.sheets.filter(sheet => sheet.items.length);
    group.sheets.push({ items: [piece], tree: null });
    invalidateTrees(group);
    plan.manual = true;
    ctx.render();
  }

  function hidePieceActions() {
    if (pieceActions) { pieceActions.remove(); pieceActions = null; }
  }

  function showPieceActions(piece) {
    if (!current()) return;
    hidePieceActions();
    const plan = ctx.getPlan();
    const d = piece.dataset;
    const source = plan.groups[+d.g].sheets[+d.s];
    if (!source) return;
    const rect = piece.getBoundingClientRect();
    const onlyPiece = source.items.length === 1;
    pieceActions = document.createElement("div");
    pieceActions.className = "piece-actions no-print";
    pieceActions.setAttribute("role", "toolbar");
    pieceActions.setAttribute("aria-label", "أدوات القطعة المحددة");
    pieceActions.dataset.g = d.g; pieceActions.dataset.s = d.s; pieceActions.dataset.i = d.i;
    const canUndo = plan.history && plan.history.length;
    pieceActions.innerHTML = '<button type="button" data-piece-action="rotate">↻ لف 90°</button>'
      + '<button type="button" data-piece-action="new-sheet"' + (onlyPiece ? " disabled" : "")
      + ' title="' + (onlyPiece ? "القطعة هي الوحيدة على اللوح بالفعل" : "انقل القطعة إلى لوح مستقل") + '">＋ لوح جديد</button>'
      + '<button type="button" data-piece-action="undo"' + (canUndo ? "" : " disabled") + ">↩ تراجع</button>";
    document.body.appendChild(pieceActions);
    const w = pieceActions.offsetWidth, h = pieceActions.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, rect.left));
    let top = rect.top - h - 8;
    if (top < 8) top = Math.min(window.innerHeight - h - 8, rect.bottom + 8);
    pieceActions.style.left = left + "px";
    pieceActions.style.top = Math.max(8, top) + "px";
  }

  root.Herfa.manualEdit = {
    init, undoManual, rotateManualPiece, movePieceToNewSheet,
    hidePieceActions, fitsAt, invalidateTrees
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
