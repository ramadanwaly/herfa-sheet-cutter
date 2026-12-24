/* حاسبة تقطيع الألواح — حرفة
 * units-3d.js: رسم الوحدة ثلاثي الأبعاد (إسقاط isometric) بـ SVG خالص
 * بدون أي مكتبات خارجية — يشتغل أوفلاين ويطبع vector على A4.
 * الدوال خالصة (بدون DOM) وقابلة للاختبار في Node.
 */
(function (root, factory) {
  const UE = (root.Herfa && root.Herfa.unitsEngine) || (typeof require === "function" ? require("./units-engine.js") : null);
  const U = (root.Herfa && root.Herfa.utils) || (typeof require === "function" ? require("./utils.js") : null);
  const api = factory(UE, U);
  root.Herfa = root.Herfa || {};
  root.Herfa.units3d = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (UE, U) {
  "use strict";

  const num = U && U.num ? U.num : v => parseFloat(v);
  const esc = U && U.esc ? U.esc : s => String(s == null ? "" : s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  function r2(v) { return Math.round((v + Number.EPSILON) * 100) / 100; }
  function fmt1(v) { return Math.round(v * 10) / 10; }

  const OPEN_ANGLE = 65 * Math.PI / 180;
  const FLIP_ANGLE = 75 * Math.PI / 180;

  // زاوية المعاينة الافتراضية — نفس زاوية الإسقاط المستخدمة قبل ميزة اللف.
  const DEFAULT_VIEW = { yaw: -35, pitch: 28 };
  const PITCH_MIN = 0;
  const PITCH_MAX = 80;
  const DRAG_SENSITIVITY = 0.5; // درجة لكل بكسل سحب

  function wrapYaw(v) {
    const n = Number(v);
    if (!isFinite(n)) return DEFAULT_VIEW.yaw;
    return ((n + 180) % 360 + 360) % 360 - 180;
  }
  function clampPitch(v) {
    const n = Number(v);
    if (!isFinite(n)) return DEFAULT_VIEW.pitch;
    return Math.max(PITCH_MIN, Math.min(PITCH_MAX, n));
  }
  function normalizeView(view) {
    view = view || {};
    return {
      yaw: view.yaw === undefined || view.yaw === null ? DEFAULT_VIEW.yaw : wrapYaw(view.yaw),
      pitch: view.pitch === undefined || view.pitch === null ? DEFAULT_VIEW.pitch : clampPitch(view.pitch)
    };
  }
  function rotateViewByDrag(view, dx, dy) {
    const cur = normalizeView(view);
    const ddx = isFinite(Number(dx)) ? Number(dx) : 0;
    const ddy = isFinite(Number(dy)) ? Number(dy) : 0;
    return {
      yaw: wrapYaw(cur.yaw + ddx * DRAG_SENSITIVITY),
      pitch: clampPitch(cur.pitch + ddy * DRAG_SENSITIVITY)
    };
  }

  const MAT_COLORS = {
    body: "#F1DFC1",
    door: "#E7CEA7",
    shelf: "#E6D0AD",
    back: "#D7BD96",
    leg: "#7D6B58",
    dark: "#3A3531",
    glass: "#1F1C1A",
    handle: "#4C2D17",
    blind: "#D9BE96",
    steel: "#B9B5AF",
    steelDark: "#9F9B95"
  };
  const DARK_MATS = { dark: 1, glass: 1, handle: 1, leg: 1 };
  const LIGHT_DIR = (function () {
    const v = [0.327, 0.794, 0.514];
    const len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
    return [v[0] / len, v[1] / len, v[2] / len];
  })();

  function hexToRgb(hex) {
    const h = String(hex || "#000").replace("#", "");
    const full = h.length === 3 ? h.split("").map(c => c + c).join("") : h;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function shade(hex, f) {
    const [r, g, b] = hexToRgb(hex);
    const cl = v => Math.max(0, Math.min(255, Math.round(v * f)));
    return "#" + [cl(r), cl(g), cl(b)].map(v => v.toString(16).padStart(2, "0")).join("");
  }

  // ---------------------------------------------------------------------------
  // الهندسة: صناديق + دوران بسيط حول محور
  // ---------------------------------------------------------------------------
  function rotateVec(dx, dy, dz, axis, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    if (axis === "y") return { x: dx * c + dz * s, y: dy, z: -dx * s + dz * c };
    if (axis === "x") return { x: dx, y: dy * c - dz * s, z: dy * s + dz * c };
    return { x: dx * c - dy * s, y: dx * s + dy * c, z: dz };
  }
  function transformPoint(x, y, z, rot) {
    if (!rot) return { x, y, z };
    const dx = x - rot.pivot.x, dy = y - rot.pivot.y, dz = z - rot.pivot.z;
    const v = rotateVec(dx, dy, dz, rot.axis, rot.angle);
    return { x: rot.pivot.x + v.x, y: rot.pivot.y + v.y, z: rot.pivot.z + v.z };
  }
  function transformNormal(nx, ny, nz, rot) {
    if (!rot) return { x: nx, y: ny, z: nz };
    return rotateVec(nx, ny, nz, rot.axis, rot.angle);
  }

  function addBox(scene, x0, x1, y0, y1, z0, z1, mat, opts) {
    opts = opts || {};
    if (!(x1 > x0) || !(y1 > y0) || !(z1 > z0)) return;
    scene.boxes.push({
      x0, x1, y0, y1, z0, z1,
      mat: mat || "body",
      rot: opts.rot || null,
      stroke: opts.stroke || null,
      strokeWidth: opts.strokeWidth || null,
      opacity: opts.opacity === undefined ? 1 : opts.opacity
    });
  }

  function addNote(scene, x, y, z, text, opts) {
    opts = opts || {};
    scene.notes.push({
      x, y, z, text,
      fill: opts.fill || "#4C2D17",
      size: opts.size || 4,
      halo: !!opts.halo
    });
  }

  // ---------------------------------------------------------------------------
  // الإسقاط isometric
  // ---------------------------------------------------------------------------
  function makeProjector(yawDeg, pitchDeg) {
    const yaw = yawDeg * Math.PI / 180;
    const pitch = pitchDeg * Math.PI / 180;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    return {
      point(x, y, z) {
        const x1 = x * cy + z * sy;
        const z1 = -x * sy + z * cy;
        const y2 = y * cp - z1 * sp;
        const depth = y * sp + z1 * cp;
        return { x: x1, y: -y2, depth };
      },
      // اتجاه الكاميرا في إحداثيات العالم (نقطة من الجسم نحو الكاميرا)
      dir: { x: -sy * cp, y: sp, z: cy * cp }
    };
  }

  const BOX_FACES = [
    { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },  // أمامي +z
    { n: [0, 0, -1], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] }, // خلفي -z
    { n: [1, 0, 0], v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },  // يمين +x
    { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] }, // شمال -x
    { n: [0, 1, 0], v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },  // أعلى +y
    { n: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] }  // أسفل -y
  ];

  function makePlane(pts, fallbackNormal) {
    // Newell's method للحصول على متجه عمودي ثابت
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      nx += (a.y - b.y) * (a.z + b.z);
      ny += (a.z - b.z) * (a.x + b.x);
      nz += (a.x - b.x) * (a.y + b.y);
    }
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len < 1e-9) return null;
    nx /= len; ny /= len; nz /= len;
    if (fallbackNormal && nx * fallbackNormal.x + ny * fallbackNormal.y + nz * fallbackNormal.z < 0) {
      nx = -nx; ny = -ny; nz = -nz;
    }
    return { nx, ny, nz, d: nx * pts[0].x + ny * pts[0].y + nz * pts[0].z };
  }

  function collectPolygons(scene, proj) {
    const polys = [];
    const dir = proj.dir;
    scene.boxes.forEach(box => {
      const { x0, x1, y0, y1, z0, z1 } = box;
      const corners = [];
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            corners.push(transformPoint(ix ? x1 : x0, iy ? y1 : y0, iz ? z1 : z0, box.rot));
          }
        }
      }
      // ترتيب corners: index = ix*4 + iy*2 + iz
      const ci = (ix, iy, iz) => ix * 4 + iy * 2 + iz;
      BOX_FACES.forEach(f => {
        const n = transformNormal(f.n[0], f.n[1], f.n[2], box.rot);
        const dotDir = n.x * dir.x + n.y * dir.y + n.z * dir.z;
        if (dotDir <= 0.0001) return; // backface culling
        const pts = f.v.map(([ix, iy, iz]) => corners[ci(ix, iy, iz)]);
        const plane = makePlane(pts, n);
        if (!plane) return;
        const light = Math.max(0, n.x * LIGHT_DIR[0] + n.y * LIGHT_DIR[1] + n.z * LIGHT_DIR[2]);
        const base = MAT_COLORS[box.mat] || MAT_COLORS.body;
        const fill = shade(base, 0.72 + 0.34 * light);
        const stroke = box.stroke || (DARK_MATS[box.mat] ? "#1F1B18" : "#6E4323");
        polys.push({
          pts,
          cuts: [false, false, false, false],
          plane,
          fill,
          stroke,
          strokeWidth: box.strokeWidth || 0.34,
          opacity: box.opacity
        });
      });
    });
    return polys;
  }

  // ---------------------------------------------------------------------------
  // BSP: ترتيب الأوجه من الأبعد للأقرب مع تقسيم المضلعات المتقاطعة
  // ---------------------------------------------------------------------------
  const EPS = 1e-4;

  function classifyAgainst(poly, plane) {
    let pos = false, neg = false;
    for (let i = 0; i < poly.pts.length; i++) {
      const p = poly.pts[i];
      const d = plane.nx * p.x + plane.ny * p.y + plane.nz * p.z - plane.d;
      if (d > EPS) pos = true;
      else if (d < -EPS) neg = true;
      if (pos && neg) return "split";
    }
    if (pos) return "front";
    if (neg) return "back";
    return "coplanar";
  }

  function clipSide(pts, dists, keepFront) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const da = dists[i], db = dists[(i + 1) % n];
      const aIn = keepFront ? da >= -EPS : da <= EPS;
      if (aIn) out.push(a);
      if ((da > EPS && db < -EPS) || (da < -EPS && db > EPS)) {
        const t = da / (da - db);
        out.push({
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t
        });
      }
    }
    return out;
  }

  function onSegment(p, a, b) {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const len2 = abx * abx + aby * aby + abz * abz;
    if (len2 < 1e-12) return false;
    const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
    const cx = aby * apz - abz * apy;
    const cy = abz * apx - abx * apz;
    const cz = abx * apy - aby * apx;
    const dist = Math.sqrt(cx * cx + cy * cy + cz * cz) / Math.sqrt(len2);
    if (dist > 1e-3) return false;
    const t = (apx * abx + apy * aby + apz * abz) / len2;
    return t >= -1e-4 && t <= 1 + 1e-4;
  }

  function isOriginalEdge(origPts, p, q) {
    const n = origPts.length;
    for (let i = 0; i < n; i++) {
      const a = origPts[i], b = origPts[(i + 1) % n];
      if (onSegment(p, a, b) && onSegment(q, a, b)) return true;
    }
    return false;
  }

  function buildSubPoly(orig, rawPts) {
    const clean = [];
    for (const p of rawPts) {
      const last = clean[clean.length - 1];
      if (!last || Math.abs(last.x - p.x) + Math.abs(last.y - p.y) + Math.abs(last.z - p.z) > 1e-6) clean.push(p);
    }
    if (clean.length > 1) {
      const f = clean[0], l = clean[clean.length - 1];
      if (Math.abs(f.x - l.x) + Math.abs(f.y - l.y) + Math.abs(f.z - l.z) <= 1e-6) clean.pop();
    }
    if (clean.length < 3) return null;
    const n = clean.length;
    const cuts = new Array(n);
    for (let i = 0; i < n; i++) {
      cuts[i] = !isOriginalEdge(orig.pts, clean[i], clean[(i + 1) % n]);
    }
    return {
      pts: clean,
      cuts,
      plane: orig.plane,
      fill: orig.fill,
      stroke: orig.stroke,
      strokeWidth: orig.strokeWidth,
      opacity: orig.opacity
    };
  }

  function splitPoly(poly, plane) {
    const dists = poly.pts.map(p => plane.nx * p.x + plane.ny * p.y + plane.nz * p.z - plane.d);
    return {
      front: buildSubPoly(poly, clipSide(poly.pts, dists, true)),
      back: buildSubPoly(poly, clipSide(poly.pts, dists, false))
    };
  }

  function buildBsp(polys) {
    if (!polys.length) return null;
    let splitterIdx = 0;
    if (polys.length > 4) {
      const step = Math.max(1, Math.floor(polys.length / 12));
      let bestScore = Infinity;
      for (let ci = 0; ci < polys.length; ci += step) {
        const plane = polys[ci].plane;
        let f = 0, b = 0, s = 0;
        for (let j = 0; j < polys.length; j++) {
          if (j === ci) continue;
          const c = classifyAgainst(polys[j], plane);
          if (c === "front") f++;
          else if (c === "back") b++;
          else if (c === "split") s++;
        }
        const score = s * 8 + Math.abs(f - b);
        if (score < bestScore) { bestScore = score; splitterIdx = ci; }
      }
    }
    const splitter = polys[splitterIdx];
    const plane = splitter.plane;
    const front = [], back = [], coplanar = [];
    for (let j = 0; j < polys.length; j++) {
      if (j === splitterIdx) { coplanar.push(polys[j]); continue; }
      const p = polys[j];
      const c = classifyAgainst(p, plane);
      if (c === "coplanar") coplanar.push(p);
      else if (c === "front") front.push(p);
      else if (c === "back") back.push(p);
      else {
        const parts = splitPoly(p, plane);
        if (parts.front) front.push(parts.front);
        if (parts.back) back.push(parts.back);
      }
    }
    return {
      coplanar,
      front: buildBsp(front),
      back: buildBsp(back)
    };
  }

  function traverseBsp(node, out) {
    if (!node) return;
    traverseBsp(node.back, out);
    for (let i = 0; i < node.coplanar.length; i++) out.push(node.coplanar[i]);
    traverseBsp(node.front, out);
  }

  function sortPolygons(polys) {
    const tree = buildBsp(polys);
    const out = [];
    traverseBsp(tree, out);
    return out;
  }

  // ---------------------------------------------------------------------------
  // عناصر مساعدة للبناء
  // ---------------------------------------------------------------------------
  function addLegsRect(scene, W, D, legH, count) {
    const inset = 3.2, s = 4.6;
    const pts = [
      [inset, inset], [W - inset, inset],
      [inset, D - inset], [W - inset, D - inset]
    ];
    if (count >= 6) pts.push([W / 2, inset], [W / 2, D - inset]);
    pts.forEach(([x, z]) => addBox(scene, x - s / 2, x + s / 2, 0, legH, z - s / 2, z + s / 2, "leg", { stroke: "#5A4A3A" }));
  }

  function addStandardCarcass(scene, unit, dim, ws, opts) {
    opts = opts || {};
    const W = unit.w, H = unit.h, netD = dim.netD;
    const tB = dim.tBody, tD = dim.tDoor, tBack = dim.tBack;
    const legH = dim.legH, netH = dim.netH;
    const y0 = legH, y1 = H;
    const isBase = unit.assembly === "base";
    const topOutside = !!dim.topOutside;
    const tTop = topOutside ? dim.tTop : tB;
    const topStretchers = isBase && unit.topType === "stretchers" && !topOutside;
    const isFloor = unit.type !== "upper_cabinet";
    const carcassTop = topOutside ? y1 - tTop : y1;

    if (legH > 0.05 && opts.legs !== false && isFloor) addLegsRect(scene, W, netD, legH, W > 95 ? 6 : 4);
    if (legH > 0.05 && isFloor && unit.heightMode === "total" && ws.includeToeKick) {
      addBox(scene, 0, W, 0, Math.max(0.5, legH - 0.3), netD, netD + tD, "door");
    }

    if (isBase) {
      addBox(scene, 0, W, y0, y0 + tB, 0, netD, "body");
      addBox(scene, 0, tB, y0 + tB, carcassTop, 0, netD, "body");
      addBox(scene, W - tB, W, y0 + tB, carcassTop, 0, netD, "body");
      if (topStretchers) {
        const sw = Math.min(dim.stretcherW, Math.max(1, netH - tB));
        const flat = !!dim.railFlat;
        const railD = Math.min(dim.railDepth || (flat ? sw : tB), Math.max(0.5, netD - 0.5));
        const inset = Math.min(dim.frontRailInset || 0, Math.max(0, netD - railD - 0.5));
        const frontZ1 = netD - inset;
        const frontZ0 = Math.max(0.1, frontZ1 - railD);
        if (flat) {
          addBox(scene, tB, W - tB, y1 - tB, y1, frontZ0, frontZ1, "body");
          addBox(scene, tB, W - tB, y1 - tB, y1, 0, railD, "body");
        } else {
          addBox(scene, tB, W - tB, y1 - sw, y1, frontZ0, frontZ1, "body");
          addBox(scene, tB, W - tB, y1 - sw, y1, 0, railD, "body");
        }
      } else if (!topOutside) {
        addBox(scene, tB, W - tB, y1 - tB, y1, 0, netD, "body");
      }
    } else {
      addBox(scene, 0, tB, y0, carcassTop, 0, netD, "body");
      addBox(scene, W - tB, W, y0, carcassTop, 0, netD, "body");
      addBox(scene, tB, W - tB, y0, y0 + tB, 0, netD, "body");
      if (!topOutside) addBox(scene, tB, W - tB, y1 - tB, y1, 0, netD, "body");
    }

    // القرصة الخارجية: لوح فوق الأجناب ببروز من الجوانب والقدام والخلف
    if (topOutside) {
      const sideOv = Math.max(0, dim.topSideOverhang || 0);
      const backOv = Math.max(0, dim.topBackOverhang || 0);
      const frontExtra = unit.frontOverhangFrom === "face" ? tD + 0.2 : 0;
      const frontOv = Math.max(0, dim.topFrontOverhang || 0) + frontExtra;
      addBox(scene, -sideOv, W + sideOv, y1 - tTop, y1, -backOv, netD + frontOv, "body");
    }

    // الضهر
    if (unit.backMode !== "none") {
      const bz1 = Math.max(0.5, tBack);
      const innerTopY = topOutside ? y1 - tTop : y1 - tB;
      if (unit.backMode === "flush") {
        addBox(scene, 0, W, y0, topOutside ? y1 - tTop : y1, 0, bz1, "back");
      } else if (unit.backMode === "partial") {
        const bh = Math.min(unit.partialBackH || 28, netH - tB);
        addBox(scene, tB, W - tB, y0 + tB, y0 + tB + bh, 0.2, 0.2 + bz1, "back");
      } else if (unit.backMode === "inset") {
        addBox(scene, tB, W - tB, y0 + tB, innerTopY, 0.2, 0.2 + bz1, "back");
      } else {
        const by0 = y0 + tB;
        const by1 = topOutside ? y1 - tTop : (topStretchers ? y1 : y1 - tB);
        addBox(scene, tB, W - tB, by0, by1, 0.2, 0.2 + bz1, "back");
      }
    }

    return {
      W, H, legH, netH, netD, tB, tD, tBack,
      y0, y1,
      topOutside, tTop,
      frontTop: topOutside ? y1 - tTop : y1,
      innerBottom: y0 + tB,
      innerTop: topOutside ? y1 - tTop : y1 - tB,
      innerW: W - 2 * tB,
      shelfZ0: 0.2 + tBack + Math.max(0, dim.grooveDist),
      shelfZ1: Math.max(1, netD - dim.shelfDepthSetback),
      zFront: netD
    };
  }

  function addShelf(scene, c, x0, x1, y, z0, z1, mat) {
    const t = c.tB;
    addBox(scene, x0, x1, y - t / 2, y + t / 2,
      z0 === undefined ? c.shelfZ0 : z0,
      z1 === undefined ? c.shelfZ1 : z1,
      mat || "shelf");
  }

  function addDoorPanel(scene, o) {
    const gap = o.gap === undefined ? 0.2 : o.gap;
    const tD = o.tDoor;
    const shorten = o.shorten || 0;
    const plane = o.plane || "front";
    const stripTop = o.stripTop !== undefined ? o.stripTop : o.y1;
    const stripH = o.stripH !== undefined ? o.stripH : shorten;
    const stripY0 = stripTop - stripH + 0.15;
    const stripY1 = stripTop - 0.15;
    if (plane === "side") {
      // باب على وش جانبي facing +x
      const x0 = o.xFace, x1 = o.xFace + tD;
      const y0 = o.y0 + gap, y1 = o.y1 - shorten - gap;
      const z0 = o.z0 + gap, z1 = o.z1 - gap;
      if (z1 <= z0 || y1 <= y0) return;
      let rot = null;
      if (o.open && o.hinge) {
        if (o.hinge === "back") rot = { axis: "y", angle: OPEN_ANGLE, pivot: { x: o.xFace, y: 0, z: o.z0 } };
        else if (o.hinge === "front") rot = { axis: "y", angle: -OPEN_ANGLE, pivot: { x: o.xFace, y: 0, z: o.z1 } };
      }
      addBox(scene, x0, x1, y0, y1, z0, z1, o.mat || "door", { rot });
      if (o.builtInHandle) {
        addBox(scene, o.xFace + tD * 0.15, o.xFace + tD * 0.85, stripY0, stripY1, z0, z1, "handle", { stroke: "#3A2110" });
      } else if (o.handle !== false) {
        const freeFront = o.hinge === "back";
        const hz0 = freeFront ? z1 - 2.6 : z0 + 1.4;
        const cy = (y0 + y1) / 2;
        const hh = Math.min(9, Math.max(4, (y1 - y0) * 0.16));
        addBox(scene, x1, x1 + 1.1, cy - hh / 2, cy + hh / 2, hz0, hz0 + 1.2, "handle", { rot, stroke: "#3A2110" });
      }
      return;
    }
    const x0 = o.x0 + gap, x1 = o.x1 - gap;
    const y0 = o.y0 + gap, y1 = o.y1 - shorten - gap;
    if (x1 <= x0 || y1 <= y0) return;
    const z0 = o.zFront, z1 = o.zFront + tD;
    let rot = null;
    if (o.open && o.hinge) {
      if (o.hinge === "left") rot = { axis: "y", angle: -OPEN_ANGLE, pivot: { x: o.x0, y: 0, z: z0 } };
      else if (o.hinge === "right") rot = { axis: "y", angle: OPEN_ANGLE, pivot: { x: o.x1, y: 0, z: z0 } };
      else if (o.hinge === "top") rot = { axis: "x", angle: -FLIP_ANGLE, pivot: { x: 0, y: o.y1, z: z0 } };
      else if (o.hinge === "bottom") rot = { axis: "x", angle: FLIP_ANGLE, pivot: { x: 0, y: o.y0, z: z0 } };
    }
    addBox(scene, x0, x1, y0, y1, z0, z1, o.mat || "door", { rot });
    if (o.builtInHandle) {
      addBox(scene, o.x0 + 0.05, o.x1 - 0.05, stripY0, stripY1, o.zFront, o.zFront + tD * 0.72, "handle", { stroke: "#3A2110" });
    } else if (o.handle !== false) {
      if (o.hinge === "top" || o.hinge === "bottom") {
        const mid = (x0 + x1) / 2;
        const hw = Math.min(12, Math.max(4, (x1 - x0) * 0.22));
        const hy = o.hinge === "top" ? y0 + 1.4 : y1 - 2.6;
        addBox(scene, mid - hw / 2, mid + hw / 2, hy, hy + 1.2, z1, z1 + 1.1, "handle", { rot, stroke: "#3A2110" });
      } else {
        const freeRight = o.hinge !== "right";
        const hx = freeRight ? x1 - 2.2 : x0 + 1.0;
        const cy = (y0 + y1) / 2;
        const hh = Math.min(9, Math.max(4, (y1 - y0) * 0.16));
        addBox(scene, hx, hx + 1.2, cy - hh / 2, cy + hh / 2, z1, z1 + 1.1, "handle", { rot, stroke: "#3A2110" });
      }
    }
  }

  function addHingedDoorGroup(scene, o) {
    if (!(o.count > 0)) return;
    const totalW = o.x1 - o.x0;
    if (totalW <= 0) return;
    const dw = totalW / o.count;
    for (let i = 0; i < o.count; i++) {
      const x0 = o.x0 + i * dw;
      addDoorPanel(scene, {
        x0, x1: x0 + dw,
        y0: o.y0, y1: o.y1,
        zFront: o.zFront, tDoor: o.tDoor, gap: o.gap,
        shorten: o.shorten || 0,
        builtInHandle: !!o.builtInHandle,
        open: o.open,
        hinge: o.hingeFor ? o.hingeFor(i) : (i % 2 === 0 ? "left" : "right"),
        mat: o.mat || "door"
      });
    }
  }

  function addFlipDoorGroup(scene, o) {
    if (!(o.count > 0)) return;
    const dh = (o.y1 - o.y0) / o.count;
    const shorten = o.shorten || 0;
    const origTop = o.y1;
    for (let i = 0; i < o.count; i++) {
      const y1 = origTop - i * dh - (i === 0 ? shorten : 0);
      const y0 = origTop - (i + 1) * dh;
      addDoorPanel(scene, {
        x0: o.x0, x1: o.x1, y0, y1,
        zFront: o.zFront, tDoor: o.tDoor, gap: o.gap,
        open: o.open, hinge: "top", mat: o.mat || "door",
        builtInHandle: i === 0 && !!o.builtInHandle,
        stripTop: i === 0 ? origTop : undefined,
        stripH: i === 0 ? shorten : 0
      });
    }
  }

  function addDrawerFront(scene, o) {
    const gap = o.gap === undefined ? 0.2 : o.gap;
    const builtInHandle = !!o.builtInHandle;
    const shorten = builtInHandle ? (o.shorten || 0) : 0;
    const x0 = o.x0 + gap, x1 = o.x1 - gap;
    const y0 = o.y0 + gap, y1 = o.y1 - shorten - gap;
    if (x1 <= x0 || y1 <= y0) return;
    const z0 = o.zFront, z1 = o.zFront + o.tDoor;
    addBox(scene, x0, x1, y0, y1, z0, z1, o.mat || "door");
    if (builtInHandle) {
      // شريط الألومنيوم للمقبض البلتي في الفراغ أعلى الوش المقصوص
      const stripTop = o.y1;
      const stripY0 = stripTop - shorten + 0.15;
      const stripY1 = stripTop - 0.15;
      if (stripY1 > stripY0) {
        addBox(scene, o.x0 + 0.05, o.x1 - 0.05, stripY0, stripY1, o.zFront, o.zFront + o.tDoor * 0.72, "handle", { stroke: "#3A2110" });
      }
      return;
    }
    const mid = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const hw = Math.min(14, Math.max(4, (x1 - x0) * 0.22));
    addBox(scene, mid - hw / 2, mid + hw / 2, cy - 0.7, cy + 0.7, z1, z1 + 1.1, "handle", { stroke: "#3A2110" });
  }

  function parseHeights(text, count, totalH) {
    const parts = String(text || "").split(/[,\s،/+]+/).map(s => num(s)).filter(n => isFinite(n) && n > 0);
    let heights;
    if (!parts.length) {
      heights = Array.from({ length: count }, () => totalH / count);
    } else {
      heights = [];
      for (let i = 0; i < count; i++) heights.push(parts[i] !== undefined ? parts[i] : parts[parts.length - 1]);
    }
    const sum = heights.reduce((a, b) => a + b, 0);
    return sum > 0 ? heights.map(h => h * totalH / sum) : Array.from({ length: count }, () => totalH / count);
  }

  // ---------------------------------------------------------------------------
  // بناء المشهد حسب نوع الوحدة
  // ---------------------------------------------------------------------------
  function buildScene(unit, dim, ws, opts) {
    opts = opts || {};
    const scene = { boxes: [], notes: [] };
    const doorsOpen = !!opts.doorsOpen;
    const W = unit.w, H = unit.h, netD = dim.netD;
    const tB = dim.tBody, tD = dim.tDoor, gap = dim.doorGap;
    const zFront = netD;
    const doors = unit.doors || 0;
    const doorShorten = dim.doorShorten || 0;
    const builtInHandle = unit.doorShortenMode === "handle" && doorShorten > 0;

    function shelvesEvenly(c, count, x0, x1, yA, yB) {
      if (!(count > 0) || !(yB > yA)) return;
      for (let i = 1; i <= count; i++) {
        const y = yA + (yB - yA) * i / (count + 1);
        addShelf(scene, c, x0 === undefined ? c.tB : x0, x1 === undefined ? W - c.tB : x1, y);
      }
    }

    switch (unit.type) {
      case "base_cabinet":
      case "upper_cabinet":
      case "sink_cabinet": {
        const c = addStandardCarcass(scene, unit, dim, ws);
        shelvesEvenly(c, unit.shelves || 0, undefined, undefined, c.innerBottom, c.innerTop);
        if (doors > 0) {
          if (unit.type === "upper_cabinet" && unit.doorType === "flip") {
            addFlipDoorGroup(scene, { x0: 0, x1: W, y0: c.y0, y1: c.y1, zFront, tDoor: tD, count: doors, gap, open: doorsOpen, shorten: doorShorten, builtInHandle });
          } else {
            addHingedDoorGroup(scene, { x0: 0, x1: W, y0: c.y0, y1: c.y1, zFront, tDoor: tD, count: doors, gap, open: doorsOpen, shorten: doorShorten, builtInHandle });
          }
        }
        break;
      }

      case "drawer_unit": {
        const c = addStandardCarcass(scene, unit, dim, ws);
        const heights = parseHeights(unit.drawerMode === "custom" ? unit.customHeights : "", unit.drawerCount || 1, c.netH);
        let yTop = c.y1;
        heights.forEach(h => {
          const yBot = yTop - h;
          addDrawerFront(scene, { x0: 0, x1: W, y0: yBot, y1: yTop, zFront, tDoor: tD, gap, shorten: doorShorten, builtInHandle });
          yTop = yBot;
        });
        break;
      }

      case "chest_komod": {
        const c = addStandardCarcass(scene, unit, dim, ws);
        const openShelfH = unit.openShelfH || 0;
        const hasOpen = openShelfH > 0 && openShelfH < c.netH - 12;
        const topOutside = !!dim.topOutside;
        const drawTop = topOutside
          ? (hasOpen ? r2(H - dim.tTop - openShelfH) : H - dim.tTop)
          : (hasOpen ? H - openShelfH - tB : H);
        if (hasOpen) {
          if (topOutside) {
            addBox(scene, tB, W - tB, drawTop, drawTop + tB, c.shelfZ0, c.shelfZ1, "shelf");
          } else {
            addBox(scene, tB, W - tB, H - openShelfH - tB, H - openShelfH, c.shelfZ0, c.shelfZ1, "shelf");
          }
        }
        const drawH = drawTop - c.y0;
        const heights = parseHeights(unit.drawerMode === "custom" ? unit.customHeights : "", unit.drawerCount || 1, drawH);
        let yTop = drawTop;
        heights.forEach(h => {
          const yBot = yTop - h;
          addDrawerFront(scene, { x0: 0, x1: W, y0: yBot, y1: yTop, zFront, tDoor: tD, gap, shorten: doorShorten, builtInHandle });
          yTop = yBot;
        });
        break;
      }

      case "oven_unit": {
        const c = addStandardCarcass(scene, unit, dim, ws);
        const ovenH = unit.ovenOpeningH || 59;
        const yOvenTop = H - tB;
        const yOvenBottom = Math.max(c.y0, yOvenTop - ovenH);
        const remH = yOvenBottom - tB - c.y0;
        if (remH >= 8) {
          addDrawerFront(scene, { x0: 0, x1: W, y0: c.y0, y1: c.y0 + remH, zFront, tDoor: tD, gap, shorten: doorShorten, builtInHandle });
        }
        addBox(scene, tB, W - tB, yOvenBottom - tB, yOvenBottom, c.shelfZ0, Math.max(c.shelfZ1, netD - 2), "shelf");
        const ox0 = tB + 0.4, ox1 = W - tB - 0.4;
        const oy0 = yOvenBottom + 0.2, oy1 = yOvenTop - 0.2;
        const oz0 = Math.max(0.5, netD - 4), oz1 = netD + tD;
        addBox(scene, ox0, ox1, oy0, oy1, oz0, oz1, "dark", { stroke: "#1F1B18" });
        addBox(scene, ox0 + 4, ox1 - 4, oy0 + 7, oy1 - 9, oz1, oz1 + 0.25, "glass", { stroke: "#11100F", strokeWidth: 0.2 });
        addBox(scene, ox0 + 5, ox1 - 5, oy1 - 6.5, oy1 - 5.1, oz1 + 0.25, oz1 + 1.3, "handle", { stroke: "#1F1B18" });
        addNote(scene, (ox0 + ox1) / 2, (oy0 + oy1) / 2 + 2, oz1 + 0.4, "فرن", { fill: "#F5E6CC", size: 4.2 });
        break;
      }

      case "tall_cabinet": {
        const c = addStandardCarcass(scene, unit, dim, ws);
        const layout = unit.tallLayout || "pantry";
        if (layout === "pantry") {
          const divY = Math.min(c.innerTop - 1, Math.max(c.innerBottom + 1, c.y0 + (unit.lowerH || 72)));
          addShelf(scene, c, tB, W - tB, divY);
          shelvesEvenly(c, unit.shelvesLower || 0, undefined, undefined, c.innerBottom, divY - tB / 2);
          shelvesEvenly(c, unit.shelvesUpper || 0, undefined, undefined, divY + tB / 2, c.innerTop);
          if (doors > 0) {
            const lowerH = Math.max(1, unit.lowerH || 72);
            addHingedDoorGroup(scene, { x0: 0, x1: W, y0: c.y0, y1: Math.min(H, c.y0 + lowerH), zFront, tDoor: tD, count: doors, gap, open: doorsOpen, shorten: doorShorten, builtInHandle });
            if (c.netH - lowerH >= 15) {
              addHingedDoorGroup(scene, { x0: 0, x1: W, y0: c.y0 + lowerH, y1: H, zFront, tDoor: tD, count: doors, gap, open: doorsOpen, shorten: doorShorten, builtInHandle });
            }
          }
        } else if (layout === "oven_tall") {
          const lowerH = unit.lowerH || 72;
          const ovenH = unit.ovenH || 59;
          const microH = unit.microH || 0;
          const yLow = c.y0 + lowerH;
          const yOvenTop = yLow + ovenH;
          const yMicroTop = yOvenTop + microH;
          addShelf(scene, c, tB, W - tB, Math.min(c.innerTop, yLow));
          if (ovenH > 0) addShelf(scene, c, tB, W - tB, Math.min(c.innerTop, yOvenTop));
          if (microH > 0) addShelf(scene, c, tB, W - tB, Math.min(c.innerTop, yMicroTop));
          shelvesEvenly(c, unit.shelvesLower || 0, undefined, undefined, c.innerBottom, Math.min(c.innerTop, yLow) - tB / 2);
          if (yMicroTop < c.innerTop - 2) shelvesEvenly(c, unit.shelvesUpper || 0, undefined, undefined, yMicroTop + tB / 2, c.innerTop);
          if (ovenH > 0) {
            const ox0 = tB + 0.4, ox1 = W - tB - 0.4;
            const oy0 = yLow + 0.2, oy1 = Math.min(H - tB, yOvenTop) - 0.2;
            const oz0 = Math.max(0.5, netD - 4), oz1 = netD + tD;
            if (oy1 > oy0 + 2) {
              addBox(scene, ox0, ox1, oy0, oy1, oz0, oz1, "dark", { stroke: "#1F1B18" });
              addBox(scene, ox0 + 4, ox1 - 4, oy0 + 7, oy1 - 9, oz1, oz1 + 0.25, "glass", { stroke: "#11100F", strokeWidth: 0.2 });
              addBox(scene, ox0 + 5, ox1 - 5, oy1 - 6.5, oy1 - 5.1, oz1 + 0.25, oz1 + 1.3, "handle", { stroke: "#1F1B18" });
              addNote(scene, (ox0 + ox1) / 2, (oy0 + oy1) / 2 + 2, oz1 + 0.4, "فرن", { fill: "#F5E6CC", size: 4.0 });
            }
          }
          if (microH > 0) {
            const mx0 = tB + 0.4, mx1 = W - tB - 0.4;
            const my0 = yOvenTop + 0.2, my1 = Math.min(H - tB, yMicroTop) - 0.2;
            const mz0 = Math.max(0.5, netD - 3), mz1 = netD + tD;
            if (my1 > my0 + 2) {
              addBox(scene, mx0, mx1, my0, my1, mz0, mz1, "dark", { stroke: "#1F1B18" });
              addBox(scene, mx0 + 4, mx1 - 4, my0 + 4, my1 - 4, mz1, mz1 + 0.25, "glass", { stroke: "#11100F", strokeWidth: 0.2 });
              addBox(scene, mx0 + 5, mx1 - 5, my0 + 2, my0 + 3.2, mz1 + 0.25, mz1 + 1.2, "handle", { stroke: "#1F1B18" });
              addNote(scene, (mx0 + mx1) / 2, (my0 + my1) / 2, mz1 + 0.4, "ميكروويف", { fill: "#F5E6CC", size: 3.4 });
            }
          }
          if (doors > 0) {
            if (lowerH > 0) addHingedDoorGroup(scene, { x0: 0, x1: W, y0: c.y0, y1: yLow, zFront, tDoor: tD, count: doors, gap, open: doorsOpen, shorten: doorShorten, builtInHandle });
            const remaining = c.netH - lowerH - ovenH - microH;
            if (remaining >= 15) addHingedDoorGroup(scene, { x0: 0, x1: W, y0: yMicroTop, y1: H, zFront, tDoor: tD, count: doors, gap, open: doorsOpen, shorten: doorShorten, builtInHandle });
          }
        } else {
          // فوق الثلاجة
          const fridgeH = unit.fridgeH || 175;
          const fridgeTop = Math.min(c.innerTop - tB, c.y0 + fridgeH);
          addBox(scene, tB, W - tB, fridgeTop, Math.min(H - tB, fridgeTop + tB), c.shelfZ0, c.shelfZ1, "shelf");
          const fy0 = c.y0 + tB, fy1 = fridgeTop;
          if (fy1 > fy0 + 2) {
            const fx0 = tB + 0.5, fx1 = W - tB - 0.5;
            const fz0 = 1.2, fz1 = Math.max(2, netD - 1.2);
            addBox(scene, fx0, fx1, fy0, fy1, fz0, fz1, "steel", { stroke: "#6B6660" });
            const splitY = fy0 + (fy1 - fy0) * 0.68;
            const frontZ0 = fz1, frontZ1 = netD + tD - 0.3;
            addBox(scene, fx0 + 0.4, fx1 - 0.4, fy0 + 0.4, splitY - 0.5, frontZ0, frontZ1, "steel", { stroke: "#6B6660" });
            addBox(scene, fx0 + 0.4, fx1 - 0.4, splitY + 0.5, fy1 - 0.4, frontZ0, frontZ1, "steel", { stroke: "#6B6660" });
            const hx = fx0 + 3;
            const hZ0 = frontZ1, hZ1 = frontZ1 + 1.2;
            const cyLow = (fy0 + splitY) / 2;
            addBox(scene, hx, hx + 1.2, cyLow - 7, cyLow + 2, hZ0, hZ1, "handle", { stroke: "#2B2724" });
            const cyUp = (splitY + fy1) / 2;
            addBox(scene, hx, hx + 1.2, cyUp - 4, cyUp + 3, hZ0, hZ1, "handle", { stroke: "#2B2724" });
            addNote(scene, (fx0 + fx1) / 2, (fy0 + fy1) / 2, frontZ1 + 0.4, "ثلاجة", { fill: "#3A3531", size: 4.0 });
          }
          if (doors > 0) {
            const upperBottom = fridgeTop + tB;
            if (H - upperBottom >= 15) {
              addHingedDoorGroup(scene, { x0: 0, x1: W, y0: upperBottom, y1: H, zFront, tDoor: tD, count: doors, gap, open: doorsOpen, shorten: doorShorten, builtInHandle });
            }
          }
        }
        break;
      }

      case "corner_blind": {
        const c = addStandardCarcass(scene, unit, dim, ws);
        shelvesEvenly(c, unit.shelves || 0, undefined, undefined, c.innerBottom, c.innerTop);
        const blindW = Math.min(W, unit.blindW || 0);
        const fillerW = Math.min(Math.max(0, W - blindW), unit.fillerW || 0);
        const doorAreaX0 = blindW + fillerW;
        const doorAreaW = Math.max(0, W - doorAreaX0);
        if (blindW > 0.5) {
          addBox(scene, 0, blindW, c.y0 + 0.2, H - 0.2, netD, netD + tD, "blind");
          if (blindW >= 18) addNote(scene, blindW / 2, (c.y0 + H) / 2, netD + tD + 0.3, "سُدّة", { fill: "#4C2D17", size: 4.0, halo: true });
        }
        if (fillerW > 0.2) addBox(scene, blindW, blindW + fillerW, c.y0 + 0.2, H - 0.2, netD, netD + tD, "door");
        if (doors > 0 && doorAreaW > 2) {
          addHingedDoorGroup(scene, { x0: doorAreaX0, x1: W, y0: c.y0, y1: H, zFront, tDoor: tD, count: doors, gap, open: doorsOpen, shorten: doorShorten, builtInHandle });
        }
        break;
      }

      case "corner_l": {
        const wR = W, wL = unit.wLeft || W;
        const dR = netD;
        const dL = unit.depthMode === "total" ? r2(unit.dLeft - tD - 0.2) : (unit.dLeft || netD);
        const y0 = dim.legH, y1 = H;
        const tBack = dim.tBack;
        const topStretchers = unit.topType === "stretchers";
        const sideBottom = unit.assembly === "base" ? y0 + tB : y0;
        const shelfZBack = 0.2 + tBack + Math.max(0, dim.grooveDist);
        const setback = dim.shelfDepthSetback;

        if (y0 > 0.05) {
          const inset = 3.0, s = 4.6;
          const legs = [
            [inset, inset], [wR - inset, inset], [wR - inset, dR - inset],
            [dL - inset, wL - inset], [inset, wL - inset], [Math.max(inset, dL - inset), Math.min(wL - inset, dR + inset)]
          ];
          legs.forEach(([x, z]) => addBox(scene, x - s / 2, x + s / 2, 0, y0, z - s / 2, z + s / 2, "leg", { stroke: "#5A4A3A" }));
        }
        if (y0 > 0.05 && unit.heightMode === "total" && ws.includeToeKick) {
          addBox(scene, dL, wR, 0, Math.max(0.5, y0 - 0.3), dR, dR + tD, "door");
          addBox(scene, dL, dL + tD, 0, Math.max(0.5, y0 - 0.3), dR, wL, "door");
        }
        // قاعدة L (شكل L بالظبط: جناح يمين + جناح شمال)
        addBox(scene, 0, wR, y0, y0 + tB, 0, dR, "body");
        addBox(scene, 0, dL, y0, y0 + tB, dR, wL, "body");
        // جوانب خارجية: نهاية اليمين (x=wR) ونهاية الشمال (z=wL)
        addBox(scene, wR - tB, wR, sideBottom, y1, 0, dR, "body");
        addBox(scene, 0, dL, sideBottom, y1, wL - tB, wL, "body");
        // سقف / عوارض
        if (topStretchers) {
          const sw = Math.min(dim.stretcherW, Math.max(1, dim.netH - tB));
          const flat = !!dim.railFlat;
          const railD = Math.min(dim.railDepth || (flat ? sw : tB), Math.max(0.5, Math.min(dR, dL) - 0.5));
          const fi = Math.min(dim.frontRailInset || 0, Math.max(0, Math.min(dR, dL) - 2 * railD - 0.5));
          const railH = flat ? tB : sw;
          const frontZ1 = dR - fi;
          const frontZ0 = Math.max(0.1, frontZ1 - railD);
          const frontX1 = dL - fi;
          const frontX0 = Math.max(0.1, frontX1 - railD);
          addBox(scene, dL, wR - tB, y1 - railH, y1, frontZ0, frontZ1, "body");
          addBox(scene, frontX0, frontX1, y1 - railH, y1, frontZ0, wL - tB, "body");
          addBox(scene, railD, wR - tB, y1 - railH, y1, 0, railD, "body");
          addBox(scene, 0, railD, y1 - railH, y1, 0, wL - tB, "body");
        } else {
          addBox(scene, 0, wR, y1 - tB, y1, 0, dR, "body");
          addBox(scene, 0, dL, y1 - tB, y1, dR, wL, "body");
        }
        // ضهرين متعامدين (x=0 و z=0)
        if (unit.backMode !== "none") {
          const bz = Math.max(0.5, tBack);
          const by0 = y0 + tB;
          const by1 = topStretchers ? y1 : y1 - tB;
          if (unit.backMode === "partial") {
            const bh = Math.min(unit.partialBackH || 28, dim.netH - tB);
            addBox(scene, tB, wR - 0.1, by0, by0 + bh, 0.2, 0.2 + bz, "back");
            addBox(scene, 0.2, 0.2 + bz, by0, by0 + bh, tB, wL - 0.1, "back");
          } else if (unit.backMode === "flush") {
            addBox(scene, 0, wR, y0, y1, 0, bz, "back");
            addBox(scene, 0, bz, y0, y1, 0, wL, "back");
          } else {
            addBox(scene, tB, wR - 0.1, by0, by1, 0.2, 0.2 + bz, "back");
            addBox(scene, 0.2, 0.2 + bz, by0, by1, tB, wL - 0.1, "back");
          }
        }
        // أرفف L (قطعتين متلاصقتين بدون تراكب)
        const shelfN = unit.shelves || 0;
        const innerBottom = y0 + tB, innerTop = y1 - tB;
        for (let i = 1; i <= shelfN; i++) {
          const y = innerBottom + (innerTop - innerBottom) * i / (shelfN + 1);
          const sy0 = y - tB / 2, sy1 = y + tB / 2;
          const zJoin = Math.max(shelfZBack + 1, dR - setback);
          addBox(scene, tB, wR - tB, sy0, sy1, shelfZBack, zJoin, "shelf");
          addBox(scene, shelfZBack, Math.max(shelfZBack + 1, dL - setback), sy0, sy1, zJoin, wL - tB, "shelf");
        }
        // ضلف
        if (doors > 0) {
          if (doors === 1) {
            addDoorPanel(scene, { plane: "front", x0: dL, x1: wR, y0, y1, zFront: dR, tDoor: tD, gap, open: doorsOpen, hinge: "right", shorten: doorShorten, builtInHandle });
          } else {
            addDoorPanel(scene, { plane: "front", x0: dL + tD, x1: wR, y0, y1, zFront: dR, tDoor: tD, gap, open: doorsOpen, hinge: "right", shorten: doorShorten, builtInHandle });
            addDoorPanel(scene, { plane: "side", xFace: dL, z0: dR, z1: wL, y0, y1, tDoor: tD, gap, open: doorsOpen, hinge: "back", shorten: doorShorten, builtInHandle });
          }
        }
        break;
      }

      case "wardrobe": {
        const c = addStandardCarcass(scene, unit, dim, ws);
        const bays = Math.max(1, unit.baysCount || 1);
        const dividers = bays - 1;
        const bayW = Math.max(1, (c.innerW - dividers * tB) / bays);
        for (let b = 1; b < bays; b++) {
          const dx0 = tB + b * bayW + (b - 1) * tB;
          addBox(scene, dx0, dx0 + tB, c.innerBottom, c.innerTop, c.shelfZ0, Math.max(c.shelfZ0 + 1, netD - 0.6), "body");
        }
        const perBay = unit.shelvesPerBay || 0;
        for (let b = 0; b < bays; b++) {
          const bx0 = tB + b * (bayW + tB) + 0.1;
          const bx1 = bx0 + bayW - 0.2;
          for (let s = 1; s <= perBay; s++) {
            const y = c.innerBottom + (c.innerTop - c.innerBottom) * s / (perBay + 1);
            addShelf(scene, c, bx0, bx1, y);
          }
        }
        // مواسير الشماعة
        const rods = unit.rodsCount || 0;
        for (let r = 0; r < rods; r++) {
          const bayIdx = r % bays;
          const level = Math.floor(r / bays);
          const bx0 = tB + bayIdx * (bayW + tB) + 0.6;
          const bx1 = bx0 + bayW - 1.2;
          const y = c.innerTop - 12 - level * 14;
          const z = netD * 0.5;
          if (y > c.innerBottom + 5) addBox(scene, bx0, bx1, y - 0.8, y + 0.8, z - 0.8, z + 0.8, "steel", { stroke: "#6B6660" });
        }
        // أدراج داخلية
        const intDrawers = unit.internalDrawers || 0;
        if (intDrawers > 0) {
          const bx0 = tB + 2.5, bx1 = tB + bayW - 2.5;
          const z0 = Math.max(1, netD - 2.2 - tD), z1 = Math.max(z0 + 1, netD - 0.4);
          for (let k = 0; k < intDrawers; k++) {
            const y0 = c.innerBottom + k * 18;
            const y1 = Math.min(c.innerTop, y0 + 18);
            if (y1 - y0 < 4) break;
            addBox(scene, bx0, bx1, y0 + 0.3, y1 - 0.3, z0, z1, "door");
            const mid = (bx0 + bx1) / 2, cy = (y0 + y1) / 2;
            const hw = Math.min(12, Math.max(4, (bx1 - bx0) * 0.22));
            addBox(scene, mid - hw / 2, mid + hw / 2, cy - 0.6, cy + 0.6, z1, z1 + 1.0, "handle", { stroke: "#3A2110" });
          }
        }
        // الضلف
        if (doors > 0) {
          if (unit.doorType === "sliding") {
            const count = doors;
            const trackDed = 4.0, overlap = 2.5;
            const dh = Math.max(10, c.netH - trackDed - doorShorten);
            const dw = Math.max(5, (W - 2 * tB + overlap * (count - 1)) / count);
            const startX = tB;
            const baseY = c.y0 + 2.0;
            for (let i = 0; i < count; i++) {
              let x0 = startX + i * (dw - overlap);
              if (doorsOpen && i % 2 === 1) x0 -= (dw - overlap);
              const x1 = x0 + dw;
              const z0 = netD + (i % 2 === 0 ? 0.2 : 0.2 + tD * 0.85);
              const z1 = z0 + tD;
              addBox(scene, x0, x1, baseY, baseY + dh, z0, z1, "door");
              if (builtInHandle) {
                addBox(scene, x0 + 0.05, x1 - 0.05, baseY + dh + 0.1, c.y1 - 0.2, z0, z0 + tD * 0.72, "handle", { stroke: "#3A2110" });
              } else {
                const hx = (i % 2 === 0) ? x1 - 2.4 : x0 + 1.2;
                const cy = baseY + dh / 2;
                const hh = Math.min(14, dh * 0.18);
                addBox(scene, hx, hx + 1.2, cy - hh / 2, cy + hh / 2, z1, z1 + 1.1, "handle", { stroke: "#3A2110" });
              }
            }
          } else {
            addHingedDoorGroup(scene, { x0: 0, x1: W, y0: c.y0, y1: c.y1, zFront, tDoor: tD, count: doors, gap, open: doorsOpen, shorten: doorShorten, builtInHandle });
          }
        }
        break;
      }

      case "bookcase_tv": {
        const c = addStandardCarcass(scene, unit, dim, ws);
        const bays = Math.max(1, unit.baysCount || 1);
        const dividers = bays - 1;
        const bayW = Math.max(1, (c.innerW - dividers * tB) / bays);
        for (let b = 1; b < bays; b++) {
          const dx0 = tB + b * bayW + (b - 1) * tB;
          addBox(scene, dx0, dx0 + tB, c.innerBottom, c.innerTop, c.shelfZ0, Math.max(c.shelfZ0 + 1, netD - 0.6), "body");
        }
        const perBay = unit.shelvesPerBay || 0;
        for (let b = 0; b < bays; b++) {
          const bx0 = tB + b * (bayW + tB) + 0.1;
          const bx1 = bx0 + bayW - 0.2;
          for (let s = 1; s <= perBay; s++) {
            const y = c.innerBottom + (c.innerTop - c.innerBottom) * s / (perBay + 1);
            addShelf(scene, c, bx0, bx1, y);
          }
        }
        const bottomDoors = unit.bottomDoors || 0;
        const bottomDrawers = unit.bottomDrawers || 0;
        const topOutside = !!dim.topOutside;
        const bottomFrontTop = topOutside ? H - dim.tTop : c.y1;
        if (bottomDoors > 0 || bottomDrawers > 0) {
          let doorsW, drawersX0, drawersW;
          if (bottomDrawers > 0) {
            doorsW = bottomDoors > 0 ? W * (bottomDoors / (bottomDoors + 1)) : 0;
            drawersX0 = doorsW;
            drawersW = W - doorsW;
          } else {
            doorsW = W;
            drawersX0 = W;
            drawersW = 0;
          }
          if (bottomDoors > 0 && doorsW > 2) {
            addHingedDoorGroup(scene, { x0: 0, x1: doorsW, y0: c.y0, y1: bottomFrontTop, zFront, tDoor: tD, count: bottomDoors, gap, open: doorsOpen, shorten: doorShorten, builtInHandle });
          }
          if (bottomDrawers > 0 && drawersW > 2) {
            const areaH = topOutside ? r2(c.netH - dim.tTop) : c.netH;
            const dh = areaH / bottomDrawers;
            let yTop = bottomFrontTop;
            for (let i = 0; i < bottomDrawers; i++) {
              const yBot = yTop - dh;
              addDrawerFront(scene, { x0: drawersX0, x1: W, y0: yBot, y1: yTop, zFront, tDoor: tD, gap, shorten: doorShorten, builtInHandle });
              yTop = yBot;
            }
          }
        }
        break;
      }

      default: {
        const c = addStandardCarcass(scene, unit, dim, ws);
        shelvesEvenly(c, unit.shelves || 0, undefined, undefined, c.innerBottom, c.innerTop);
        if (doors > 0) addHingedDoorGroup(scene, { x0: 0, x1: W, y0: c.y0, y1: c.y1, zFront, tDoor: tD, count: doors, gap, open: doorsOpen, shorten: doorShorten, builtInHandle });
      }
    }
    return scene;
  }

  // ---------------------------------------------------------------------------
  // الأبعاد
  // ---------------------------------------------------------------------------
  function buildDimensionSpecs(unit, dim) {
    const W = unit.w, H = unit.h;
    const netD = dim.netD, tD = dim.tDoor;
    if (unit.type === "corner_l") {
      const wL = unit.wLeft || W;
      const dLNet = unit.depthMode === "total" ? r2(unit.dLeft - tD - 0.2) : (unit.dLeft || netD);
      const dRVal = unit.depthMode === "total" ? unit.d : netD;
      const dLVal = unit.depthMode === "total" ? unit.dLeft : dLNet;
      return [
        { a: [0, 0, wL], b: [W, 0, netD], offA: [0, 0, 16], offB: [0, 0, 16 + (wL - netD)], label: "العرض " + fmt1(W) + " سم" },
        { a: [0, 0, wL], b: [dLNet, 0, wL], offA: [0, 0, 8], offB: [0, 0, 8], label: "عمق شمال " + fmt1(dLVal) + " سم" },
        { a: [W, 0, 0], b: [W, 0, netD], offA: [8, 0, 0], offB: [8, 0, 0], label: "عمق يمين " + fmt1(dRVal) + " سم" },
        { a: [W, 0, 0], b: [W, H, 0], offA: [8, 0, 0], offB: [8, 0, 0], label: "الارتفاع " + fmt1(H) + " سم" },
        { a: [0, H, 0], b: [0, H, wL], offA: [-8, 0, 0], offB: [-8, 0, 0], label: "الشمال " + fmt1(wL) + " سم" }
      ];
    }
    const depthIsTotal = unit.depthMode === "total";
    const depthZ = depthIsTotal ? Math.min(netD + tD, unit.d) : netD;
    const depthVal = depthIsTotal ? unit.d : netD;
    return [
      { a: [0, 0, netD], b: [W, 0, netD], offA: [0, 0, 8], offB: [0, 0, 8], label: "العرض " + fmt1(W) + " سم" },
      { a: [W, 0, 0], b: [W, 0, depthZ], offA: [8, 0, 0], offB: [8, 0, 0], label: "العمق " + fmt1(depthVal) + " سم" },
      { a: [W, 0, 0], b: [W, H, 0], offA: [8, 0, 0], offB: [8, 0, 0], label: "الارتفاع " + fmt1(H) + " سم" }
    ];
  }

  // أبعاد مختصرة لبطاقات الطباعة (نفس القيم المعروضة على الرسم)
  function getDimensionRows(unit, dim) {
    if (!unit) return [];
    dim = dim || {};
    const netD = dim.netD !== undefined ? dim.netD : unit.d;
    const tDoor = dim.tDoor !== undefined ? dim.tDoor : 0;
    if (unit.type === "corner_l") {
      const wL = unit.wLeft || unit.w;
      const dLNet = unit.depthMode === "total" ? r2(unit.dLeft - tDoor - 0.2) : (unit.dLeft || netD);
      const dRVal = unit.depthMode === "total" ? unit.d : netD;
      const dLVal = unit.depthMode === "total" ? unit.dLeft : dLNet;
      return [
        { key: "w", name: "العرض", value: fmt1(unit.w) },
        { key: "wLeft", name: "الشمال", value: fmt1(wL) },
        { key: "h", name: "الارتفاع", value: fmt1(unit.h) },
        { key: "dRight", name: "عمق يمين", value: fmt1(dRVal) },
        { key: "dLeft", name: "عمق شمال", value: fmt1(dLVal) }
      ];
    }
    const depthIsTotal = unit.depthMode === "total";
    return [
      { key: "w", name: "العرض", value: fmt1(unit.w) },
      { key: "h", name: "الارتفاع", value: fmt1(unit.h) },
      { key: "d", name: "العمق", value: fmt1(depthIsTotal ? unit.d : netD) }
    ];
  }

  function estimateTextWidth(text, fs) {
    let w = 0;
    Array.from(String(text)).forEach(ch => {
      if (ch === " ") w += 0.28;
      else if (/[\u0600-\u06FF]/.test(ch)) w += 0.52;
      else w += 0.56;
    });
    return w * fs;
  }

  function renderDimensions(dims, proj, center, scale) {
    const out = [];
    const bounds = [];
    const s = scale || 1;
    const FS = 4.0 * s;
    dims.forEach(d => {
      const a = proj.point(d.a[0], d.a[1], d.a[2]);
      const b = proj.point(d.b[0], d.b[1], d.b[2]);
      const offA = d.offA || d.off || [0, 0, 0];
      const offB = d.offB || d.off || [0, 0, 0];
      const a2 = proj.point(d.a[0] + offA[0], d.a[1] + offA[1], d.a[2] + offA[2]);
      const b2 = proj.point(d.b[0] + offB[0], d.b[1] + offB[1], d.b[2] + offB[2]);
      const offVecA = { x: a2.x - a.x, y: a2.y - a.y };
      const offLenA = Math.hypot(offVecA.x, offVecA.y) || 1;
      const offUA = { x: offVecA.x / offLenA, y: offVecA.y / offLenA };
      const offVecB = { x: b2.x - b.x, y: b2.y - b.y };
      const offLenB = Math.hypot(offVecB.x, offVecB.y) || 1;
      const offUB = { x: offVecB.x / offLenB, y: offVecB.y / offLenB };
      const extA = { x: a2.x + offUA.x * 1.6 * s, y: a2.y + offUA.y * 1.6 * s };
      const extB = { x: b2.x + offUB.x * 1.6 * s, y: b2.y + offUB.y * 1.6 * s };
      // خطوط الامتداد
      out.push('<line x1="' + a.x.toFixed(2) + '" y1="' + a.y.toFixed(2) + '" x2="' + extA.x.toFixed(2) + '" y2="' + extA.y.toFixed(2)
        + '" stroke="#8B7965" stroke-width="' + (0.24 * s).toFixed(2) + '" stroke-dasharray="' + (1.4 * s).toFixed(2) + " " + s.toFixed(2) + '"/>');
      out.push('<line x1="' + b.x.toFixed(2) + '" y1="' + b.y.toFixed(2) + '" x2="' + extB.x.toFixed(2) + '" y2="' + extB.y.toFixed(2)
        + '" stroke="#8B7965" stroke-width="' + (0.24 * s).toFixed(2) + '" stroke-dasharray="' + (1.4 * s).toFixed(2) + " " + s.toFixed(2) + '"/>');
      // خط البُعد
      out.push('<line x1="' + a2.x.toFixed(2) + '" y1="' + a2.y.toFixed(2) + '" x2="' + b2.x.toFixed(2) + '" y2="' + b2.y.toFixed(2)
        + '" stroke="#6E4323" stroke-width="' + (0.34 * s).toFixed(2) + '"/>');
      // أسهم
      const dx = b2.x - a2.x, dy = b2.y - a2.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const px = -uy, py = ux;
      const arrowLen = 2.4 * s, arrowHalf = 0.85 * s;
      const arrow = (tipX, tipY, dirX, dirY) => {
        const bx = tipX + dirX * arrowLen, by = tipY + dirY * arrowLen;
        return '<polygon points="' + tipX.toFixed(2) + "," + tipY.toFixed(2) + " "
          + (bx + px * arrowHalf).toFixed(2) + "," + (by + py * arrowHalf).toFixed(2) + " "
          + (bx - px * arrowHalf).toFixed(2) + "," + (by - py * arrowHalf).toFixed(2)
          + '" fill="#6E4323"/>';
      };
      out.push(arrow(a2.x, a2.y, ux, uy));
      out.push(arrow(b2.x, b2.y, -ux, -uy));
      // الليبل
      const mx = (a2.x + b2.x) / 2, my = (a2.y + b2.y) / 2;
      let nx = -uy, ny = ux;
      const toCenterX = center.x - mx, toCenterY = center.y - my;
      if (nx * toCenterX + ny * toCenterY > 0) { nx = -nx; ny = -ny; }
      const lx = mx + nx * 5.6 * s, ly = my + ny * 5.6 * s;
      const tw = estimateTextWidth(d.label, FS) + 2.6 * s;
      const th = FS * 1.45;
      out.push('<rect x="' + (lx - tw / 2).toFixed(2) + '" y="' + (ly - th / 2).toFixed(2) + '" width="' + tw.toFixed(2)
        + '" height="' + th.toFixed(2) + '" rx="' + s.toFixed(2) + '" fill="#FFFFFF" fill-opacity="0.9"/>');
      out.push('<text x="' + lx.toFixed(2) + '" y="' + (ly + 0.1).toFixed(2) + '" text-anchor="middle" dominant-baseline="central" font-size="'
        + FS.toFixed(2) + '" font-weight="800" fill="#4C2D17">' + esc(d.label) + "</text>");
      bounds.push(a, b, a2, b2, extA, extB, { x: lx - tw / 2, y: ly - th / 2 }, { x: lx + tw / 2, y: ly + th / 2 });
    });
    return { html: out.join(""), bounds };
  }

  function renderNotes(notes, proj, scale) {
    const out = [];
    const bounds = [];
    const s = scale || 1;
    notes.forEach(n => {
      const p = proj.point(n.x, n.y, n.z);
      const fs = n.size * s;
      const tw = estimateTextWidth(n.text, fs) + 2.2 * s;
      const th = fs * 1.4;
      if (n.halo) {
        out.push('<rect x="' + (p.x - tw / 2).toFixed(2) + '" y="' + (p.y - th / 2).toFixed(2) + '" width="' + tw.toFixed(2)
          + '" height="' + th.toFixed(2) + '" rx="' + s.toFixed(2) + '" fill="#FFFFFF" fill-opacity="0.82"/>');
      }
      out.push('<text x="' + p.x.toFixed(2) + '" y="' + (p.y + 0.1).toFixed(2) + '" text-anchor="middle" dominant-baseline="central" font-size="'
        + fs.toFixed(2) + '" font-weight="800" fill="' + n.fill + '">' + esc(n.text) + "</text>");
      bounds.push({ x: p.x - tw / 2, y: p.y - th / 2 }, { x: p.x + tw / 2, y: p.y + th / 2 });
    });
    return { html: out.join(""), bounds };
  }

  function renderSortedPolygons(polys, proj, scale) {
    let html = "";
    const s = scale || 1;
    for (let pi = 0; pi < polys.length; pi++) {
      const poly = polys[pi];
      const sp = poly.pts.map(p => proj.point(p.x, p.y, p.z));
      const ptsStr = sp.map(p => p.x.toFixed(2) + "," + p.y.toFixed(2)).join(" ");
      html += '<polygon points="' + ptsStr + '" fill="' + poly.fill + '" stroke="none"'
        + (poly.opacity < 1 ? ' fill-opacity="' + poly.opacity + '"' : "") + "/>";
      let d = "";
      const n = sp.length;
      for (let i = 0; i < n; i++) {
        if (poly.cuts[i]) continue;
        const a = sp[i], b = sp[(i + 1) % n];
        if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) continue;
        d += "M" + a.x.toFixed(2) + " " + a.y.toFixed(2) + "L" + b.x.toFixed(2) + " " + b.y.toFixed(2);
      }
      if (d) {
        html += '<path d="' + d + '" fill="none" stroke="' + poly.stroke + '" stroke-width="' + (poly.strokeWidth * s).toFixed(2) + '" stroke-linecap="round"/>';
      }
    }
    return html;
  }

  // ---------------------------------------------------------------------------
  // الدالة الرئيسية
  // ---------------------------------------------------------------------------
  function buildUnit3dSvg(rawUnit, workshop, globalSettings, opts) {
    if (!UE) return '<div class="unit-3d-empty">محرك الوحدات غير متاح</div>';
    opts = opts || {};
    const ws = UE.normalizeWorkshop(workshop);
    const v = UE.validateUnit(rawUnit, ws, globalSettings);
    if (!v.ok) return '<div class="unit-3d-empty">عدّل المقاسات لعرض المعاينة</div>';
    const { unit, dim } = v;

    const proj = makeProjector(opts.yaw === undefined ? DEFAULT_VIEW.yaw : opts.yaw,
      opts.pitch === undefined ? DEFAULT_VIEW.pitch : opts.pitch);
    const labelScale = Math.min(2.1, Math.max(1, Math.sqrt(Math.max(unit.h, 1) / 72)));
    const scene = buildScene(unit, dim, ws, { doorsOpen: !!opts.doorsOpen });
    const rawPolys = collectPolygons(scene, proj);
    const polys = sortPolygons(rawPolys);
    const bodyHtml = renderSortedPolygons(polys, proj, labelScale);

    const min = { x: Infinity, y: Infinity }, max = { x: -Infinity, y: -Infinity };
    const addPt = (x, y) => {
      if (!isFinite(x) || !isFinite(y)) return;
      if (x < min.x) min.x = x;
      if (y < min.y) min.y = y;
      if (x > max.x) max.x = x;
      if (y > max.y) max.y = y;
    };

    polys.forEach(poly => {
      poly.pts.forEach(p => {
        const sp = proj.point(p.x, p.y, p.z);
        addPt(sp.x, sp.y);
      });
    });

    let dimHtml = "";
    if (opts.showDimensions !== false) {
      const specs = buildDimensionSpecs(unit, dim);
      const center3 = unit.type === "corner_l"
        ? proj.point(unit.w / 2, unit.h / 2, (unit.wLeft || unit.w) / 2)
        : proj.point(unit.w / 2, unit.h / 2, dim.netD / 2);
      const dims = renderDimensions(specs, proj, center3, labelScale);
      dims.bounds.forEach(p => addPt(p.x, p.y));
      dimHtml = dims.html;
    }

    const notes = renderNotes(scene.notes, proj, labelScale);
    notes.bounds.forEach(p => addPt(p.x, p.y));

    if (!isFinite(min.x) || !isFinite(max.x)) {
      min.x = 0; min.y = 0; max.x = 100; max.y = 100;
    }
    const pad = 4;
    const vx = min.x - pad, vy = min.y - pad;
    const vw = Math.max(10, max.x - min.x + pad * 2);
    const vh = Math.max(10, max.y - min.y + pad * 2);

    let svg = '<svg class="unit-3d-svg" xmlns="http://www.w3.org/2000/svg" viewBox="'
      + vx.toFixed(1) + " " + vy.toFixed(1) + " " + vw.toFixed(1) + " " + vh.toFixed(1)
      + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="معاينة ثلاثية الأبعاد — ' + esc(unit.name) + '">';
    svg += '<g class="u3d-faces">' + bodyHtml + "</g>";
    svg += '<g class="u3d-notes">' + notes.html + "</g>";
    svg += '<g class="u3d-dims">' + dimHtml + "</g>";
    svg += "</svg>";
    return svg;
  }

  return {
    buildUnit3dSvg,
    buildDimensionSpecs,
    getDimensionRows,
    makeProjector,
    DEFAULT_VIEW,
    normalizeView,
    rotateViewByDrag
  };
});
