// نسخة مرجعية من خوارزمية التطبيق القديمة (قبل التحسين) للمقارنة في الاختبارات.
// محفوظة زي ما كانت، بما فيها خطأ ترتيب «الأكبر مساحة»، عشان نتأكد إن الجديد مش أسوأ.
"use strict";

function oldPackOnce(pieces, sheetL, sheetW, kerf, direction, sortFn, scoreFn) {
  const items = pieces.map(p => ({ id: p.id, name: p.name, l: p.l, w: p.w, grain: p.grain, edge: p.edge, groove: p.groove }))
    .sort(sortFn);
  const sheets = []; const tooBig = [];
  for (const it of items) {
    const mode = (it.grain && it.grain !== "auto") ? it.grain : direction;
    let orients = [[it.l, it.w, false], [it.w, it.l, true]];
    if (mode === "length") orients = [[it.l, it.w, false]];
    if (mode === "width") orients = [[it.w, it.l, true]];
    orients = orients.filter(([a, b]) => a <= sheetL + 1e-9 && b <= sheetW + 1e-9);
    if (!orients.length) {
      tooBig.push({ id: it.id, name: it.name, l: it.l, w: it.w });
      continue;
    }
    let best = null;
    sheets.forEach((sheet, si) => {
      sheet.free.forEach((f, fi) => {
        for (const [a, b, rot] of orients) {
          if (a <= f.l + 1e-9 && b <= f.w + 1e-9) {
            const score = scoreFn(f.l, f.w, a, b);
            if (!best || score < best.score - 1e-9) best = { score, si, fi, a, b, rot };
          }
        }
      });
    });
    if (!best) {
      sheets.push({ free: [{ x: 0, y: 0, l: sheetL, w: sheetW }], items: [] });
      best = { si: sheets.length - 1, fi: 0, a: orients[0][0], b: orients[0][1], rot: orients[0][2] };
    }
    const sheet = sheets[best.si], f = sheet.free.splice(best.fi, 1)[0];
    const a = best.a, b = best.b;
    sheet.items.push({ id: it.id, name: it.name, x: f.x, y: f.y, l: a, w: b, rot: best.rot, edge: it.edge, groove: it.groove, grain: it.grain, mode });
    const rightL = f.l - a - kerf, bottomW = f.w - b - kerf;
    if (rightL > 1e-9) sheet.free.push({ x: f.x + a + kerf, y: f.y, l: rightL, w: b });
    if (bottomW > 1e-9) sheet.free.push({ x: f.x, y: f.y + b + kerf, l: f.l, w: bottomW });
  }
  return { sheets, tooBig };
}

function oldPack(pieces, sheetL, sheetW, kerf, direction) {
  const sorts = [
    (a, b) => b.l * b.w - a.l * b.w,
    (a, b) => Math.max(b.l, b.w) - Math.max(a.l, a.w) || b.l * b.w - a.l * a.w,
    (a, b) => b.l - a.l || b.w - a.w,
    (a, b) => b.w - a.w || b.l - a.l
  ];
  const scores = [
    (fl, fw, a, b) => fl * fw - a * b,
    (fl, fw, a, b) => Math.min(fl - a, fw - b),
    (fl, fw, a, b) => Math.max(fl - a, fw - b)
  ];
  const maxRuns = pieces.length > 2000 ? 2 : pieces.length > 1200 ? 4 : pieces.length > 600 ? 8 : 12;
  let best = null, runs = 0;
  outer:
  for (const s of sorts) for (const sc of scores) {
    if (runs >= maxRuns) break outer;
    const res = oldPackOnce(pieces, sheetL, sheetW, kerf, direction, s, sc);
    runs++;
    let maxFree = 0, freeCount = 0;
    res.sheets.forEach(sh => sh.free.forEach(f => {
      freeCount++;
      if (f.l * f.w > maxFree) maxFree = f.l * f.w;
    }));
    const key = [res.sheets.length, -maxFree, freeCount];
    if (!best || key[0] < best.key[0]
      || (key[0] === best.key[0] && key[1] < best.key[1])
      || (key[0] === best.key[0] && key[1] === best.key[1] && key[2] < best.key[2])) {
      best = { res, key };
    }
  }
  return {
    sheets: best.res.sheets.map(sh => ({ items: sh.items })),
    tooBig: best.res.tooBig,
    metrics: { sheetCount: best.key[0], maxFree: -best.key[1], freeCount: best.key[2] }
  };
}

module.exports = { oldPack };
