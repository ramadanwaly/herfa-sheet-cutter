/* حاسبة تقطيع الألواح — حرفة
 * dialog.js: نوافذ تأكيد/إدخال/قرار داخل الواجهة نفسها (بدل prompt/confirm الأصليين).
 * بتستخدم <dialog id="appDialog"> الموجود في index.html.
 * القفل من غير اختيار (Esc / كليك برا / زر إلغاء) بيرجع null دايمًا.
 */
(function (root) {
  "use strict";
  const $ = id => document.getElementById(id);
  let active = null;   // { resolve, token }
  let seq = 0;

  function supported() {
    const dlg = $("appDialog");
    return !!(dlg && typeof dlg.showModal === "function");
  }

  // إغلاق النافذة الحالية بالقيمة المطلوبة (null = إلغاء)
  function settle(value) {
    const dlg = $("appDialog");
    if (!active) return;
    const resolve = active.resolve;
    active = null;
    if (dlg && dlg.open) dlg.close();
    resolve(value);
  }

  function resetCommon(dlg) {
    const token = ++seq;
    active = { resolve: null, token };
    dlg.dataset.token = String(token);
    dlg.returnValue = "";
    const title = $("appDialogTitle");
    const text = $("appDialogText");
    const field = $("appDialogField");
    const selectField = $("appDialogSelectField");
    const choices = $("appDialogChoices");
    const input = $("appDialogInput");
    const select = $("appDialogSelect");
    if (field) field.hidden = true;
    if (selectField) selectField.hidden = true;
    if (choices) { choices.hidden = true; choices.textContent = ""; }
    if (input) input.value = "";
    if (select) select.textContent = "";
    return { title, text, field, selectField, choices, input, select };
  }

  function ask(opts) {
    opts = opts || {};
    return new Promise(resolve => {
      const dlg = $("appDialog");
      if (!supported()) {
        // احتياط للمتصفحات القديمة جدًا فقط
        if (opts.input) resolve(window.prompt(opts.message || "", opts.value || ""));
        else resolve(window.confirm(opts.message || "") ? true : null);
        return;
      }
      // لو فيه نافذة مفتوحة، تتقفل كإلغاء قبل فتح الجديدة
      if (active) settle(null);
      const parts = resetCommon(dlg);
      active.resolve = resolve;

      const ok = $("appDialogOk");
      const cancel = $("appDialogCancel");
      parts.title.textContent = opts.title || "تأكيد";
      parts.text.textContent = opts.message || "";
      parts.text.hidden = !opts.message;
      if (parts.field) parts.field.hidden = !opts.input;
      if (parts.input) {
        parts.input.value = opts.value || "";
        parts.input.placeholder = opts.placeholder || "";
        parts.input.setAttribute("aria-label", opts.inputLabel || "الاسم");
      }
      if (ok) {
        ok.hidden = false;
        ok.textContent = opts.confirmLabel || (opts.input ? "حفظ" : "تمام");
        ok.className = "btn " + (opts.danger ? "btn-danger-solid" : "btn-primary");
      }
      if (cancel) cancel.textContent = opts.cancelLabel || "إلغاء";

      dlg.showModal();
      if (opts.input && parts.input) {
        setTimeout(() => { parts.input.focus(); parts.input.select(); }, 0);
      } else if (ok) {
        ok.focus();
      }
    });
  }

  // نافذة قرار بخيارات صريحة (وباختياري قائمة اختيار بالاسم).
  // بترجع { choice, selection } أو null لو اتقفلت من غير اختيار.
  function choose(opts) {
    opts = opts || {};
    const choices = Array.isArray(opts.choices) ? opts.choices : [];
    return new Promise(resolve => {
      const dlg = $("appDialog");
      if (!supported()) {
        const first = choices[0];
        if (!first) { resolve(null); return; }
        if (opts.select && choices.length > 1) { resolve(null); return; }
        const selection = opts.select && opts.select.options && opts.select.options[0]
          ? opts.select.options[0].value : null;
        resolve(choices.length === 1 && window.confirm((opts.message || "") + "\n" + (first.label || ""))
          ? { choice: first.value, selection }
          : null);
        return;
      }
      if (active) settle(null);
      const parts = resetCommon(dlg);
      active.resolve = resolve;

      const ok = $("appDialogOk");
      const cancel = $("appDialogCancel");
      parts.title.textContent = opts.title || "قرار مطلوب";
      parts.text.textContent = opts.message || "";
      parts.text.hidden = !opts.message;
      if (ok) ok.hidden = true;
      if (cancel) cancel.textContent = opts.cancelLabel || "إلغاء";

      if (opts.select) {
        const sel = opts.select;
        parts.selectField.hidden = false;
        const label = $("appDialogSelectLabel");
        if (label) label.textContent = sel.label || "الخامة";
        (sel.options || []).forEach(opt => {
          const o = document.createElement("option");
          o.value = String(opt.value);
          o.textContent = String(opt.label);
          parts.select.appendChild(o);
        });
        if (sel.value !== undefined && sel.value !== null) parts.select.value = String(sel.value);
      }

      parts.choices.hidden = false;
      choices.forEach((c, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn app-dialog-choice "
          + (c.primary ? "btn-primary" : c.danger ? "btn-danger-solid" : "btn-soft");
        btn.textContent = c.label || String(c.value);
        btn.dataset.choiceValue = String(c.value);
        btn.addEventListener("click", () => {
          const selection = parts.selectField.hidden ? null : parts.select.value;
          settle({ choice: c.value, selection });
        });
        parts.choices.appendChild(btn);
        if (idx === 0) btn.dataset.firstChoice = "1";
      });

      dlg.showModal();
      if (opts.select) {
        setTimeout(() => { try { parts.select.focus(); } catch (e) {} }, 0);
      } else {
        const firstBtn = parts.choices.querySelector("button");
        if (firstBtn) firstBtn.focus();
      }
    });
  }

  function confirmDialog(message, opts) {
    return ask({ ...(opts || {}), message, input: false }).then(v => v === true);
  }

  function promptDialog(message, opts) {
    return ask({ ...(opts || {}), message, input: true }).then(v => v === null ? null : String(v).trim());
  }

  function init() {
    const dlg = $("appDialog");
    if (!dlg) return;
    const ok = $("appDialogOk"), cancel = $("appDialogCancel"), input = $("appDialogInput");
    if (ok) ok.addEventListener("click", () => settle(input && !$("appDialogField").hidden ? input.value : true));
    if (cancel) cancel.addEventListener("click", () => settle(null));
    if (input) input.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); settle(input.value); }
    });
    dlg.addEventListener("cancel", e => {
      // Esc: نرجّع null بدل ما نغلق بصمت
      e.preventDefault();
      settle(null);
    });
    dlg.addEventListener("click", e => { if (e.target === dlg) settle(null); });
  }

  root.Herfa.dialog = { init, ask, choose, confirm: confirmDialog, prompt: promptDialog };
})(typeof globalThis !== "undefined" ? globalThis : this);
