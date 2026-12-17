#!/usr/bin/env node
/* build-single.js: يدمج index.html + css/*.css + js/*.js في ملف HTML واحد
 * يشتغل أوفلاين بالفتح المباشر (بدون أي ملفات خارجية).
 * الاستخدام: node scripts/build-single.js [مسار الإخراج]
 * الافتراضي: حاسبة-تقطيع-الألواح.html في جذر المشروع.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "index.html");
const OUT = process.argv[2]
  ? path.resolve(process.cwd(), process.argv[2])
  : path.join(ROOT, "حاسبة-تقطيع-الألواح.html");

function readProjectFile(rel) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) throw new Error("الملف مش موجود: " + rel);
  return fs.readFileSync(full, "utf8");
}

function escapeForStyle(css, rel) {
  if (/<\/style/i.test(css)) throw new Error("لقيت </style> جوه " + rel);
  return css.replace(/\r\n/g, "\n").trim();
}

function escapeForScript(js, rel) {
  // أي </script> جوه السكربت لازم يتقفل عشان ما يقفلش التاج بدري
  const safe = js.replace(/<\/script/gi, "<\\/script");
  return safe.replace(/\r\n/g, "\n").trim();
}

function build() {
  let html = fs.readFileSync(SRC, "utf8");
  const used = [];

  // 1) استبدال روابط الأنماط بمحتواها
  html = html.replace(/[ \t]*<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>\r?\n?/g, (m, href) => {
    const rel = href.replace(/^\.\//, "");
    const css = escapeForStyle(readProjectFile(rel), rel);
    used.push(rel);
    return "<style>\n/* ===== " + rel + " ===== */\n" + css + "\n</style>\n";
  });

  // 2) استبدال السكربتات بمحتواها (بنفس الترتيب)
  html = html.replace(/[ \t]*<script\s+src="([^"]+)"\s*><\/script>\r?\n?/g, (m, src) => {
    const rel = src.replace(/^\.\//, "");
    const js = escapeForScript(readProjectFile(rel), rel);
    used.push(rel);
    return "<script>\n/* ===== " + rel + " ===== */\n" + js + "\n</script>\n";
  });

  // 3) فحص: مفيش أي مرجع خارجي متبقي
  const leftovers = [];
  const linkRe = /<link\b[^>]*href="([^"]+)"[^>]*>/gi;
  let m;
  while ((m = linkRe.exec(html))) leftovers.push("link " + m[1]);
  const scriptRe = /<script\b[^>]*src="([^"]+)"[^>]*>/gi;
  while ((m = scriptRe.exec(html))) leftovers.push("script " + m[1]);
  if (leftovers.length) throw new Error("في مراجع خارجية لسه موجودة: " + leftovers.join("، "));

  // 4) تنظيف أسطر فاضية متكررة بسيط (من غير لمس السكربتات/الأنماط)
  fs.writeFileSync(OUT, html, "utf8");
  const kb = (Buffer.byteLength(html, "utf8") / 1024).toFixed(1);
  console.log("اتبنى الملف الواحد: " + OUT);
  console.log("الحجم: " + kb + " كيلوبايت — " + used.length + " ملف مدمج:");
  used.forEach(f => console.log("  - " + f));
}

try {
  build();
} catch (err) {
  console.error("فشل البناء: " + (err && err.message ? err.message : err));
  process.exit(1);
}
