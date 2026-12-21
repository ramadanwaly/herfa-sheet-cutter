"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// رقم الإصدار الظاهر في فوتر الصفحة لازم يطابق package.json عند كل نشر.
const ROOT = path.join(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

test("رقم الإصدار في الفوتر مطابق لـ package.json", () => {
  const match = /class="app-version">\s*v?([\d.]+)\s*</.exec(html);
  assert.ok(match, "رقم الإصدار موجود في فوتر index.html");
  assert.equal(match[1], pkg.version);
});

test("رقم الإصدار صيغة semver صحيحة", () => {
  assert.match(pkg.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
});
