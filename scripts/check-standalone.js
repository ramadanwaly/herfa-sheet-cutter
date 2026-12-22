#!/usr/bin/env node
/* check-standalone.js: يتأكد إن الملف المستقل مطابق لإعادة بناء المصدر الحالي.
 * يبني نسخة مؤقتة (من غير ما يلمس الملف الموجود) ويقارنها بايت ببايت.
 * الاستخدام: npm run check:standalone
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const BUILD = path.join(ROOT, "scripts", "build-single.js");
const BUNDLE = path.join(ROOT, "حاسبة-تقطيع-الألواح.html");
const FIX = "npm run build:standalone";

function fail(lines) {
  lines.forEach(line => console.error(line));
  process.exit(1);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "herfa-standalone-"));
const tmpOut = path.join(tmpDir, "standalone.html");
try {
  if (!fs.existsSync(BUNDLE)) {
    fail([
      "✗ الملف المستقل مش موجود: حاسبة-تقطيع-الألواح.html",
      "✗ Standalone bundle is missing.",
      "شغّل للإصلاح: " + FIX + "   |   Fix: " + FIX
    ]);
  }
  const build = spawnSync(process.execPath, [BUILD, tmpOut], { cwd: ROOT, encoding: "utf8" });
  if (build.status !== 0) {
    fail([
      "✗ فشل بناء نسخة التحقق المؤقتة.",
      (build.stderr || build.stdout || "").trim(),
      "Fix: " + FIX
    ]);
  }
  const fresh = fs.readFileSync(tmpOut);
  const existing = fs.readFileSync(BUNDLE);
  if (!fresh.equals(existing)) {
    fail([
      "✗ الملف المستقل «حاسبة-تقطيع-الألواح.html» مش متطابق مع المصدر (index.html / css / js).",
      "✗ Standalone bundle is out of sync with the source files.",
      "شغّل للإصلاح: " + FIX + "   |   Fix: " + FIX
    ]);
  }
  console.log("✓ الملف المستقل مطابق للمصدر: حاسبة-تقطيع-الألواح.html");
  console.log("✓ Standalone bundle matches the current source.");
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
