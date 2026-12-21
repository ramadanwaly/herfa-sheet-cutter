/* حاسبة تقطيع الألواح — حرفة
 * storage.js: حفظ الشغلانات في المتصفح (localStorage) وتنزيل/قراءة ملفات JSON.
 * نفس مفتاح التخزين القديم herfa-cutter-projects عشان الشغلانات المحفوظة تفضل موجودة.
 */
(function (root) {
  "use strict";
  const LS_KEY = "herfa-cutter-projects";
  const WS_KEY = "herfa-cutter-workshop-defaults";
  let ctx = {};

  function init(context) {
    ctx = context || {};
    refreshProjectList();
  }

  function toast(msg) {
    if (ctx.toast) ctx.toast(msg);
  }

  function storageWorks() {
    try {
      const k = "__herfa_test__";
      localStorage.setItem(k, "1");
      localStorage.removeItem(k);
      return true;
    } catch (e) { return false; }
  }

  function getProjects() {
    let raw = null;
    try { raw = localStorage.getItem(LS_KEY); } catch (e) { return {}; }
    if (!raw) return {};
    try {
      const o = JSON.parse(raw);
      if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error("bad shape");
      return o;
    } catch (e) {
      // متكتبش فوق التخزين التالف بصمت: بناخد نسخة احتياطية الأول
      try { localStorage.setItem(LS_KEY + ".corrupt." + Date.now(), raw); } catch (_) {}
      toast("قائمة الشغلانات المحفوظة تالفة. اتعملت نسخة احتياطية منها ومش هتتمسح.");
      return {};
    }
  }

  function writeProjects(projects) {
    localStorage.setItem(LS_KEY, JSON.stringify(projects));
  }

  function refreshProjectList() {
    const sel = document.getElementById("projectList");
    if (!sel) return;
    const current = sel.value;
    const names = Object.keys(getProjects());
    sel.textContent = "";
    const first = document.createElement("option");
    first.value = ""; first.textContent = "— شغلانات محفوظة —";
    sel.appendChild(first);
    names.forEach(n => {
      const o = document.createElement("option");
      o.value = n; o.textContent = n;
      sel.appendChild(o);
    });
    if (names.includes(current)) sel.value = current;
  }

  function getProject(name) {
    const projects = getProjects();
    return Object.prototype.hasOwnProperty.call(projects, name) ? projects[name] : null;
  }

  function putProject(name, proj) {
    if (!storageWorks()) return { ok: false, error: "الحفظ في المتصفح مش متاح هنا. استخدم «حفظ ملف» واحفظها كملف شغلانة." };
    const projects = getProjects();
    if (projects[name] && !confirm("فيه شغلانة محفوظة بنفس الاسم «" + name + "». أستبدلها؟")) return { ok: false, cancelled: true };
    projects[name] = proj;
    try {
      writeProjects(projects);
      refreshProjectList();
      const sel = document.getElementById("projectList");
      if (sel) sel.value = name;
      return { ok: true };
    } catch (e) {
      return { ok: false, error: "الحفظ فشل: التخزين ممتلئ أو مش متاح. جرّب «حفظ ملف» بدل كده." };
    }
  }

  function removeProject(name) {
    const projects = getProjects();
    delete projects[name];
    try {
      writeProjects(projects);
      refreshProjectList();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: "المسح من التخزين فشل: " + e.message };
    }
  }

  function downloadJSON(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename.replace(/[\\/:*?"<>|]/g, "-") + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function getWorkshopDefaults() {
    if (!storageWorks()) return null;
    try {
      const raw = localStorage.getItem(WS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch (e) { return null; }
  }

  function saveWorkshopDefaults(ws) {
    if (!storageWorks()) return { ok: false, error: "التخزين المحلي مش متاح في المتصفح." };
    try {
      localStorage.setItem(WS_KEY, JSON.stringify(ws));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: "فشل حفظ إعدادات الورشة: " + e.message };
    }
  }

  root.Herfa.storage = {
    LS_KEY, WS_KEY, init, storageWorks, getProjects, getProject, putProject, removeProject,
    refreshProjectList, downloadJSON, getWorkshopDefaults, saveWorkshopDefaults
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
