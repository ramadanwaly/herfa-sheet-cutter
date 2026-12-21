/* حاسبة تقطيع الألواح — حرفة
 * dialog.js: نوافذ تأكيد وإدخال داخل الواجهة نفسها (بدل prompt/confirm الأصليين).
 * بتستخدم <dialog id="appDialog"> الموجود في index.html.
 */
(function (root) {
  "use strict";
  const $ = id => document.getElementById(id);
  let active = null;   // { resolve, input, token }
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

      const token = ++seq;
      active = { resolve, input: !!opts.input, token };
      dlg.dataset.token = String(token);
      dlg.returnValue = "";

      const title = $("appDialogTitle");
      const text = $("appDialogText");
      const field = $("appDialogField");
      const input = $("appDialogInput");
      const ok = $("appDialogOk");
      const cancel = $("appDialogCancel");
      if (title) title.textContent = opts.title || "تأكيد";
      if (text) {
        text.textContent = opts.message || "";
        text.hidden = !opts.message;
      }
      if (field) field.hidden = !opts.input;
      if (input) {
        input.value = opts.value || "";
        input.placeholder = opts.placeholder || "";
        input.setAttribute("aria-label", opts.inputLabel || "الاسم");
      }
      if (ok) {
        ok.textContent = opts.confirmLabel || (opts.input ? "حفظ" : "تمام");
        ok.className = "btn " + (opts.danger ? "btn-danger-solid" : "btn-primary");
      }
      if (cancel) cancel.textContent = opts.cancelLabel || "إلغاء";

      dlg.showModal();
      if (opts.input && input) {
        setTimeout(() => { input.focus(); input.select(); }, 0);
      } else if (ok) {
        ok.focus();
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

  root.Herfa.dialog = { init, ask, confirm: confirmDialog, prompt: promptDialog };
})(typeof globalThis !== "undefined" ? globalThis : this);
