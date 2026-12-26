import { THREE, Bucket, at, paint, merge, roundedPath, extrudeSide, starShape, SCULPT } from './util.js';
import { loft } from './loft.js';

export const PAINTS = [0xe8262b, 0xff7a1a, 0xffc419, 0x2fc65a, 0x1fb6ff, 0x3756e8, 0x9b5cf6, 0xff5fa8, 0xf5f5f5, 0x30343c];
export const DRIVERS = [
  { id: 'puppy', name: 'Puppy' }, { id: 'kitten', name: 'Kitten' }, { id: 'dino', name: 'Dino' },
  { id: 'bunny', name: 'Bunny' }, { id: 'panda', name: 'Panda' },
];
let LB = null; // the current car's lamp bucket (lit, unshaded)

// ---------- Kit for curved bodies ----------
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
function tube(B, a, b, r, hex, seg = 8) { // a rod from point a to point b
  _v1.set(...a); _v2.set(...b); const len = _v1.distanceTo(_v2);
  const g = new THREE.CylinderGeometry(r, r, len, seg); _q1.setFromUnitVectors(_up, _v2.clone().sub(_v1).normalize());
  g.applyQuaternion(_q1); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); B.add(g, hex);
}
function ell(B, hex, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) { B.add(at(new THREE.SphereGeometry(1, 16, 10), x, y, z, ry, rx, rz, sx, sy, sz), hex); }
function push(B, g) { B.list.push(g); return g; }
// a seam that follows the body side at station z between heights y0 and y1
function seam(B, body, z, y0, y1, hex = 0x1c1f26, out = 0.004) {
  for (let y = y0; y < y1 - 1e-3; y += 0.06) for (const s of [-1, 1]) { const x = body.userData.xAt(z, y + 0.03); if (x > 0.05) B.add(at(new THREE.BoxGeometry(0.012, 0.065, 0.018), s * (x + out), y + 0.03, z), hex); }
}
function hseam(B, body, y, z0, z1, hex = 0x1c1f26, out = 0.004) {
  for (let z = z0; z < z1 - 1e-3; z += 0.08) for (const s of [-1, 1]) { const x = body.userData.xAt(z + 0.04, y); if (x > 0.05) B.add(at(new THREE.BoxGeometry(0.012, 0.018, 0.085), s * (x + out), y, z + 0.04), hex); }
}
function decal(B, body, z, y, r, hex, inner, innerHex) { // a round sticker on both doors
  for (const s of [-1, 1]) {
    const x = Math.max(body.userData.xAt(z, y + r), body.userData.xAt(z, y - r), body.userData.xAt(z, y)) + 0.008;
    B.add(at(new THREE.CylinderGeometry(r, r, 0.012, 28), s * x, y, z, 0, 0, Math.PI / 2), hex);
    if (inner) B.add(at(new THREE.ExtrudeGeometry(inner, { depth: 0.012, bevelEnabled: false }), s * (x + 0.004), y, z, s * Math.PI / 2, 0, 0), innerHex);
  }
}

function bodyShape(p, top, r = 0.3) {
  const s = new THREE.Shape(), L = p.len / 2;
  s.moveTo(-L, p.b);
  for (const [ax, rad] of [[p.axR, p.rR], [p.axF, p.rF]]) {
    const ar = rad + 0.1;
    if (p.b < rad - 0.05) {
      s.lineTo(ax - ar, p.b); s.lineTo(ax - ar, rad);
      s.absarc(ax, rad, ar, Math.PI, 0, true);
      s.lineTo(ax + ar, p.b);
    }
  }
  s.lineTo(top[0][0], top[0][1]);
  roundedPath(s, top, r);
  s.closePath();
  return s;
}
function profile(pts, r) { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); roundedPath(s, pts.concat([pts[0]]), r); s.closePath(); return s; }

// A tyre with a rounded sidewall and tread grooves, and a separate shiny rim with spokes.
function tyreGeo(r, w, chunky) {
  const B = new Bucket(), hw = w / 2, ri = r * 0.6, pts = [];
  const sw = Math.min(r * 0.28, hw * 0.7);
  pts.push(new THREE.Vector2(ri, -hw * 0.9));
  for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 * k / 8; pts.push(new THREE.Vector2(r - sw + Math.sin(a) * sw, -hw + sw - Math.cos(a) * sw)); }
  for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 * k / 8; pts.push(new THREE.Vector2(r - sw + Math.cos(a) * sw, hw - sw + Math.sin(a) * sw)); }
  pts.push(new THREE.Vector2(ri, hw * 0.9));
  const lg = new THREE.LatheGeometry(pts, 28); lg.rotateZ(Math.PI / 2); // axle along x
  B.add(lg, 0x1f1f23);
  const n = chunky ? 14 : 0;
  for (let k = 0; k < n; k++) { // tread blocks
    const a = k / n * Math.PI * 2;
    if (chunky) { for (const s of [-1, 1]) B.add(at(new THREE.BoxGeometry(w * 0.42, 0.13, 0.3), s * w * 0.22, Math.cos(a) * (r + 0.02), Math.sin(a) * (r + 0.02), 0, a + s * 0.25), 0x232327); }
  }
  return merge(B.list);
}
function rimGeo(r, w, rim) {
  const B = new Bucket(), ri = r * 0.6, hw = w / 2, face = hw * 0.78;
  for (const s of [-1, 1]) {
    B.add(at(new THREE.TorusGeometry(ri * 0.96, 0.035, 6, 24), s * face, 0, 0, Math.PI / 2), rim); // lip
    B.add(at(new THREE.CylinderGeometry(ri * 0.9, ri * 0.9, 0.03, 24), s * (face - 0.06), 0, 0, 0, 0, Math.PI / 2), 0x3a3d44); // dark barrel
    B.add(at(new THREE.CylinderGeometry(ri * 0.62, ri * 0.62, 0.03, 20), s * (face - 0.1), 0, 0, 0, 0, Math.PI / 2), 0x8d939c); // brake disc
    B.add(at(new THREE.BoxGeometry(0.06, ri * 0.32, ri * 0.22), s * (face - 0.07), ri * 0.5, ri * 0.25), 0xd0302c); // caliper
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + 0.3; B.add(at(new THREE.BoxGeometry(0.05, ri * 0.82, ri * 0.17), s * face, Math.cos(a) * ri * 0.45, Math.sin(a) * ri * 0.45, 0, a), rim); }
    B.add(at(new THREE.CylinderGeometry(ri * 0.24, ri * 0.28, 0.08, 14), s * face, 0, 0, 0, 0, Math.PI / 2), rim);
    B.add(at(new THREE.CylinderGeometry(ri * 0.09, ri * 0.09, 0.1, 8), s * (face + 0.03), 0, 0, 0, 0, Math.PI / 2), 0x30343c);
  }
  return merge(B.list);
}
function wheelGeo(r, w, rim, chunky) { const t = tyreGeo(r, w, chunky), m = rimGeo(r, w, rim); return merge([t, m]); }

// ---------- Drivers ----------
export function addDriver(B, kind, x, y, z, xmas, shirt = 0x2fb5ff) {
  const E = 0x1b1b1b;
  B.cyl(0.2, 0.27, 0.45, shirt, x, y - 0.45, z, 10);
  const head = (r, c, sx = 1, sy = 1, sz = 1) => B.sph(r, c, x, y, z, sx, sy, sz, 2);
  const s = (r, c, dx, dy, dz, sx = 1, sy = 1, sz = 1) => B.sph(r, c, x + dx, y + dy, z + dz, sx, sy, sz, 1);
  const eyes = (dz = 0.22, dy = 0.06, sp = 0.1) => { s(0.05, E, -sp, dy, dz); s(0.05, E, sp, dy, dz); s(0.018, 0xffffff, -sp + 0.015, dy + 0.02, dz + 0.04); s(0.018, 0xffffff, sp + 0.015, dy + 0.02, dz + 0.04); };
  if (kind === 'puppy') {
    head(0.27, 0xc98a4b); s(0.13, 0xf3d1a6, 0, -0.06, 0.2); s(0.05, E, 0, -0.01, 0.32); eyes();
    s(0.1, 0x7a4a24, -0.27, -0.04, 0, 1, 2.2, 0.6); s(0.1, 0x7a4a24, 0.27, -0.04, 0, 1, 2.2, 0.6);
  } else if (kind === 'kitten') {
    head(0.27, 0xf6a04d); s(0.11, 0xffffff, 0, -0.08, 0.2); s(0.04, 0xff7aa2, 0, -0.03, 0.29); eyes();
    for (const sx of [-1, 1]) B.add(at(new THREE.ConeGeometry(0.1, 0.2, 4), x + sx * 0.16, y + 0.27, z, 0, 0, -sx * 0.3), 0xf6a04d);
  } else if (kind === 'dino') {
    head(0.27, 0x6fd36a, 1, 0.9, 1.25); s(0.03, E, -0.06, 0.0, 0.33); s(0.03, E, 0.06, 0.0, 0.33); eyes(0.16, 0.12, 0.13);
    for (let k = 0; k < 3; k++) B.add(at(new THREE.ConeGeometry(0.07, 0.18, 4), x, y + 0.27 - k * 0.04, z - 0.05 - k * 0.14), 0xff9f1c);
  } else if (kind === 'bunny') {
    head(0.27, 0xf5f5f5); s(0.04, 0xff7aa2, 0, -0.02, 0.27); eyes();
    for (const sx of [-1, 1]) { s(0.08, 0xf5f5f5, sx * 0.1, 0.42, -0.02, 1, 3, 0.6); s(0.05, 0xffb3c8, sx * 0.1, 0.42, 0.02, 1, 3.6, 0.3); }
  } else if (kind === 'raccoon') {
    head(0.27, 0x9aa0a8); s(0.12, 0xe8e8e8, 0, -0.07, 0.2); s(0.04, E, 0, -0.03, 0.3);
    s(0.2, 0x2a2a30, 0, 0.05, 0.12, 1.25, 0.45, 0.6); eyes(0.24, 0.06, 0.1);
    for (const sx of [-1, 1]) B.add(at(new THREE.ConeGeometry(0.09, 0.16, 6), x + sx * 0.17, y + 0.26, z, 0, 0, -sx * 0.3), 0x2a2a30);
  } else {
    head(0.27, 0xffffff); for (const sx of [-1, 1]) { s(0.1, E, sx * 0.21, 0.22, 0); s(0.08, E, sx * 0.1, 0.05, 0.2, 1, 1.3, 0.5); }
    s(0.04, E, 0, -0.04, 0.27); s(0.022, 0xffffff, -0.1, 0.07, 0.25); s(0.022, 0xffffff, 0.1, 0.07, 0.25);
  }
  if (xmas) {
    B.add(at(new THREE.ConeGeometry(0.2, 0.42, 10), x, y + 0.42, z - 0.04, 0, -0.35), 0xe03131);
    B.add(at(new THREE.TorusGeometry(0.2, 0.06, 6, 14), x, y + 0.24, z - 0.02, 0, Math.PI / 2), 0xffffff);
    s(0.07, 0xffffff, 0, 0.6, -0.12);
  }
}

// ---------- Models ----------
// Each returns { p (dimensions), body(B, col), glass(G), drv:[z,y], tw, ww, rim, chunky }
const LITE = 0xfffbe0, TAIL = 0xff2d2d, DARK = 0x2a2d35, CHROME = 0xd7dde5;
function lights(B, p, L, y, x = 0.62, ty = y + 0.15) {
  const R = -(p.len / 2) - 0.1, Lb = LB || B;
  for (const s of [-1, 1]) { Lb.sph(0.19, LITE, s * x, y, L + 0.08, 1, 1, 0.55); B.sph(0.25, 0xd7dde5, s * x, y, L + 0.02, 1, 1, 0.3); Lb.box(0.42, 0.2, 0.08, TAIL, s * x, ty, R); Lb.box(0.2, 0.2, 0.09, 0xff9f1c, s * (x + 0.3), ty, R); }
  B.box(Math.min(1.4, p.wid * 0.6), 0.22, 0.08, 0x30343c, 0, ty - 0.32, R);
  // number plates
  for (const [z, yy] of [[L + 0.12, Math.max(p.b + 0.12, y - 0.3)], [R - 0.02, Math.max(p.b + 0.12, ty - 0.55)]]) { B.box(0.62, 0.2, 0.03, 0x30343c, 0, yy, z); B.box(0.56, 0.15, 0.04, z > 0 ? 0xffffff : 0xffe27a, 0, yy, z + Math.sign(z) * 0.01); }
}

// A complete closed car: lower body, glass greenhouse, roof, pillars, lights, plates, doors, mirrors.
function stdCar(B, G, c, p, o) {
  const DK = 0x24272e, Lb = LB || B;
  const arches = [{ z: p.axF, y: p.rF, r: p.rF + 0.13 }, { z: p.axR, y: p.rR, r: p.rR + 0.13 }];
  const body = push(B, loft(o.body, Object.assign({ nt: 3, nb: 6, tum: 0.1, mid: 0.42, arches, col: (x, y, z) => y < (o.sill ?? p.b + 0.05) ? DK : (o.col ? o.col(x, y, z) : c) }, o.bodyOpt || {})));
  let gl = null;
  if (o.glass) {
    gl = loft(o.glass, Object.assign({ nt: 3.2, nb: 6, tum: 0.3, mid: 0.2, ps: 14, zs: 30, col: 0xffffff }, o.glassOpt || {}));
    push(G, gl);
    const gS = gl.userData.S, [r0, r1] = o.roof, roof = [];
    const zs = [r0 - 0.12, r0, r0 + (r1 - r0) * 0.25, (r0 + r1) / 2, r0 + (r1 - r0) * 0.75, r1, r1 + 0.12];
    zs.forEach((z, i) => { const [w, , t] = gS(z), k = i === 0 || i === 6 ? 0.45 : 0.92; roof.push([z, gl.userData.xAt(z, t - 0.06) * k + 0.01, t - 0.06, t + (o.roofT ?? 0.018)]); });
    push(B, loft(roof, { nt: 5, nb: 5, tum: 0, mid: 0.5, ps: 10, zs: 20, col: o.roofCol ?? c }));
    const pil = (z, y0, y1, r, hex) => { for (const sx of [-1, 1]) tube(B, [sx * gl.userData.xAt(z, y0), y0, z], [sx * gl.userData.xAt(z, y1), y1, z], r, hex); };
    const gz = o.glass.map(q => q[0]), gf = Math.max(...gz), gb = Math.min(...gz);
    for (const sx of [-1, 1]) { // A and C pillars run from the bottom of the glass to the roof
      const za = gf - 0.12, ya = gS(za)[1] + 0.05, zt = r1, yt = gS(r1)[2] - 0.04;
      tube(B, [sx * gl.userData.xAt(za, ya), ya, za], [sx * gl.userData.xAt(zt, yt) * 0.98, yt, zt], o.pa ?? 0.045, c);
      const zc = gb + 0.14, yc = gS(zc)[1] + 0.05, z2 = r0, y2 = gS(r0)[2] - 0.04;
      tube(B, [sx * gl.userData.xAt(zc, yc), yc, zc], [sx * gl.userData.xAt(z2, y2) * 0.98, y2, z2], o.pc ?? 0.06, c);
    }
    for (const z of o.bp || []) { const [, b, t] = gS(z); pil(z, b + 0.05, t - 0.05, 0.035, o.bpCol ?? DK); }
  }
  if (o.dash) B.box(o.dash[0], 0.16, 0.35, DK, 0, o.dash[1], o.dash[2]);
  const xb = (z, y) => body.userData.xAt(z, y);
  // lights
  if (o.head) for (const sx of [-1, 1]) { const [x, y, z, sw = 0.2, sh = 0.07, ry = 0.3, rx = 0] = o.head; ell(B, 0x2a2d35, sx * x, y, z, sw + 0.04, sh + 0.025, 0.12, sx * ry, rx); ell(Lb, LITE, sx * x, y, z + 0.015, sw, sh, 0.1, sx * ry, rx); }
  if (o.tail) for (const sx of [-1, 1]) { const [x, y, z, sw = 0.2, sh = 0.06, ry = 0.2] = o.tail; ell(B, 0x1a1c22, sx * x, y, z, sw + 0.03, sh + 0.02, 0.06, -sx * ry); ell(Lb, TAIL, sx * x, y, z - 0.012, sw, sh, 0.05, -sx * ry); }
  if (o.ind) for (const sx of [-1, 1]) ell(Lb, 0xffb347, sx * o.ind[0], o.ind[1], o.ind[2], 0.05, 0.035, 0.07, sx * 1.1);
  // bumpers, plates
  if (o.bumper) { const [yf, zf, yr, zr, w = 1.9, hx = CHROME] = o.bumper; ell(B, hx, 0, yf, zf, w / 2, 0.09, 0.12); ell(B, hx, 0, yr, zr, w / 2, 0.09, 0.12); }
  if (o.plate) { const [yf, zf, yr, zr] = o.plate; B.box(0.56, 0.15, 0.02, 0xffffff, 0, yf, zf); B.box(0.56, 0.15, 0.02, 0xffe27a, 0, yr, zr); }
  if (o.grille) { const [y, z, w, h] = o.grille; ell(B, DK, 0, y, z, w / 2, h / 2, 0.08); for (let k = -2; k <= 2; k++) B.box(0.02, h * 0.8, 0.04, 0x4a4e57, k * w / 6, y, z + 0.06); }
  // doors and handles
  if (o.doors) { const [y0, y1] = o.doorY; for (const z of o.doors) seam(B, body, z, y0, y1); hseam(B, body, y0, Math.min(...o.doors), Math.max(...o.doors)); for (let i = 0; i < o.doors.length - 1; i++) { const z = o.doors[i] - 0.25, y = y1 - 0.1; for (const sx of [-1, 1]) B.box(0.03, 0.035, 0.15, 0x9aa3ad, sx * (xb(z, y) + 0.012), y, z); } }
  if (o.mirror) for (const sx of [-1, 1]) { const [z, y] = o.mirror, x = xb(z, y - 0.05) || 0.9; tube(B, [sx * (x - 0.05), y - 0.05, z + 0.02], [sx * (x + 0.14), y, z], 0.025, DK); ell(B, c, sx * (x + 0.18), y + 0.02, z - 0.02, 0.06, 0.075, 0.12); ell(B, 0xd7dde5, sx * (x + 0.235), y + 0.02, z - 0.02, 0.008, 0.06, 0.1); }
  return { body, gl, xb };
}
function sideWindows(B, G, body, list, frame = 0x1a1f28) { // [z, y, w(len), h]
  for (const [z, y, l, h] of list) for (const sx of [-1, 1]) {
    const x = Math.max(body.userData.xAt(z, y + h / 2), body.userData.xAt(z, y - h / 2)) + 0.004;
    B.box(0.03, h + 0.08, l + 0.08, frame, sx * x, y, z); G.box(0.03, h, l, 0xffffff, sx * (x + 0.012), y, z);
  }
}
export const MODELS = {
  racer: {
    name: 'Race Car', paint: 0, speed: 1.0, hat: false,
    p: { len: 4.6, wid: 2.04, b: 0.28, axF: 1.42, axR: -1.38, rF: 0.42, rR: 0.46 }, tw: 0.8, ww: 0.38, rim: 0xe9eef5,
    build(B, G, c, p) {
      const DK = 0x24272e;
      const body = push(B, loft([
        [-2.3, 0.5, 0.44, 0.78], [-2.24, 0.84, 0.36, 0.9], [-2.06, 0.97, 0.31, 0.96], [-1.7, 1.02, 0.28, 0.98], [-1.3, 1.04, 0.28, 0.96],
        [-0.8, 0.99, 0.28, 0.9], [-0.2, 0.95, 0.28, 0.85], [0.5, 0.96, 0.28, 0.79], [1.1, 0.99, 0.28, 0.73], [1.6, 0.98, 0.29, 0.67],
        [2.0, 0.9, 0.3, 0.6], [2.22, 0.72, 0.33, 0.53], [2.32, 0.4, 0.37, 0.48],
      ], { nt: 2.3, nb: 6, tum: 0.1, mid: 0.4, arches: [{ z: p.axF, y: p.rF, r: p.rF + 0.13 }, { z: p.axR, y: p.rR, r: p.rR + 0.13 }], col: (x, y) => y < 0.335 ? DK : c }));
      const gl = loft([
        [-1.85, 0.5, 0.8, 0.9], [-1.5, 0.68, 0.78, 1.06], [-1.0, 0.74, 0.76, 1.2], [-0.5, 0.76, 0.74, 1.27], [-0.05, 0.76, 0.72, 1.27],
        [0.35, 0.74, 0.7, 1.13], [0.75, 0.7, 0.68, 0.9], [0.98, 0.6, 0.68, 0.76],
      ], { nt: 3.2, nb: 6, tum: 0.36, mid: 0.2, ps: 14, zs: 30, col: 0xffffff });
      push(G, gl);
      const gS = gl.userData.S;
      const roof = []; for (const [z, k] of [[-1.25, 0.5], [-1.0, 0.86], [-0.5, 0.9], [-0.05, 0.9], [0.2, 0.86], [0.38, 0.5]]) { const [w, , t] = gS(z); roof.push([z, w * 0.64 * k, t - 0.05, t + 0.016]); }
      push(B, loft(roof, { nt: 5, nb: 5, tum: 0, mid: 0.5, ps: 10, zs: 18, col: c }));
      // pillars
      for (const s of [-1, 1]) {
        tube(B, [s * 0.66, 0.78, 0.82], [s * 0.5, 1.24, 0.2], 0.045, c);
        tube(B, [s * 0.5, 1.25, -1.0], [s * 0.6, 0.93, -1.75], 0.07, c);
        tube(B, [s * 0.7, 0.8, -0.55], [s * 0.53, 1.25, -0.55], 0.035, DK);
      }
      // interior: dash and seats so the cabin is not empty
      B.box(1.3, 0.16, 0.35, DK, 0, 0.8, 0.5); B.box(0.5, 0.55, 0.18, 0x30343c, -0.32, 0.88, -0.75); B.box(0.5, 0.55, 0.18, 0x30343c, 0.32, 0.88, -0.75);
      // nose: grille, intakes, splitter, lights
      ell(B, DK, 0, 0.42, 2.22, 0.5, 0.08, 0.12);
      for (const sx of [-1, 1]) ell(B, DK, sx * 0.62, 0.4, 2.1, 0.2, 0.07, 0.12, sx * 0.4);
      B.box(1.5, 0.03, 0.2, DK, 0, 0.3, 2.18);
      const Lb = LB || B;
      for (const sx of [-1, 1]) {
        ell(B, 0x2a2d35, sx * 0.6, 0.565, 1.99, 0.25, 0.05, 0.15, sx * 0.42, -0.3);
        ell(Lb, LITE, sx * 0.61, 0.575, 2.0, 0.21, 0.04, 0.12, sx * 0.42, -0.3);
        ell(Lb, 0xffb347, sx * 0.84, 0.54, 1.92, 0.06, 0.035, 0.08, sx * 0.9);
        // tail lights: a thin glowing bar on each side
        ell(B, 0x1a1c22, sx * 0.62, 0.8, -2.2, 0.3, 0.07, 0.06, -sx * 0.3);
        ell(Lb, TAIL, sx * 0.62, 0.805, -2.215, 0.26, 0.045, 0.05, -sx * 0.3);
        // side air intake behind the door, mirror, exhausts
        const xi = body.userData.xAt(-0.95, 0.55); ell(B, DK, sx * (xi - 0.005), 0.55, -0.95, 0.012, 0.09, 0.32);
        tube(B, [sx * 0.82, 0.78, 0.66], [sx * 0.98, 0.84, 0.62], 0.025, DK);
        ell(B, c, sx * 1.02, 0.86, 0.6, 0.06, 0.07, 0.12); ell(B, 0xd7dde5, sx * 1.075, 0.86, 0.6, 0.008, 0.055, 0.1);
        B.add(at(new THREE.CylinderGeometry(0.07, 0.08, 0.22, 12), sx * 0.34, 0.37, -2.24, 0, Math.PI / 2), CHROME);
        B.add(at(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 10), sx * 0.34, 0.37, -2.245, 0, Math.PI / 2), 0x111111);
      }
      Lb.box(0.9, 0.025, 0.03, TAIL, 0, 0.84, -2.25);
      B.box(1.3, 0.13, 0.28, DK, 0, 0.36, -2.13); // diffuser
      for (let k = -2; k <= 2; k++) B.box(0.02, 0.12, 0.26, 0x3a3d44, k * 0.22, 0.34, -2.14);
      // number plates
      B.box(0.56, 0.15, 0.02, 0xffffff, 0, 0.44, 2.3); B.box(0.56, 0.15, 0.02, 0xffe27a, 0, 0.6, -2.27);
      // ducktail wing on short struts
      const wing = new THREE.Shape(); wing.moveTo(-0.28, 0); wing.quadraticCurveTo(-0.05, 0.08, 0.28, 0.02); wing.lineTo(0.28, -0.01); wing.quadraticCurveTo(-0.05, 0.02, -0.28, -0.03); wing.closePath();
      const wg = new THREE.ExtrudeGeometry(wing, { depth: 1.7, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }); wg.rotateY(-Math.PI / 2); wg.rotateY(Math.PI); wg.translate(-0.85, 0, 0); wg.rotateY(Math.PI / 2); wg.rotateY(-Math.PI / 2);
      B.add(at(new THREE.ExtrudeGeometry(wing, { depth: 1.7, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.85, 0, 0), 0, 1.16, -1.95, Math.PI), DK);
      for (const sx of [-1, 1]) { B.box(0.04, 0.22, 0.16, DK, sx * 0.55, 1.03, -1.97); B.box(0.03, 0.16, 0.5, c, sx * 0.86, 1.16, -1.95); }
      // doors, handles, side sticker with a star
      seam(B, body, 0.62, 0.36, 0.78); seam(B, body, -0.82, 0.36, 0.86); hseam(B, body, 0.36, -0.82, 0.62);
      for (const sx of [-1, 1]) { const xh = body.userData.xAt(-0.55, 0.74); B.box(0.03, 0.035, 0.16, 0x9aa3ad, sx * (xh + 0.012), 0.74, -0.55); }
      decal(B, body, -0.12, 0.56, 0.2, 0xffffff, starShape(0.15, 0.065), 0xffc21a);
    }, drv: [-0.35, 0.98],
  },
  monster: {
    name: 'Monster Truck', paint: 1, speed: 0.96,
    p: { len: 4.3, wid: 2.1, b: 1.15, axF: 1.45, axR: -1.45, rF: 0.95, rR: 0.95 }, tw: 1.32, ww: 0.75, rim: 0xffd21a, chunky: true,
    build(B, G, c, p) {
      const DK = 0x24272e;
      const { body } = stdCar(B, G, c, p, {
        body: [[-2.2, 0.7, 1.3, 1.75], [-2.14, 1.0, 1.2, 1.88], [-1.6, 1.05, 1.15, 1.9], [0.4, 1.05, 1.15, 1.92], [1.2, 1.05, 1.15, 1.86], [1.8, 1.02, 1.17, 1.8], [2.12, 0.95, 1.2, 1.68], [2.24, 0.6, 1.28, 1.52]],
        bodyOpt: { nt: 5, nb: 6, tum: 0.05, arches: [] }, sill: 1.2,
        col: (x, y, z) => (z < -0.85 && y > 1.82) ? DK : c,
        glass: [[-0.85, 0.7, 1.78, 1.95], [-0.8, 0.86, 1.75, 2.55], [0.0, 0.88, 1.75, 2.62], [0.45, 0.86, 1.75, 2.55], [0.95, 0.8, 1.78, 1.95]],
        glassOpt: { nt: 6, nb: 6, tum: 0.12, mid: 0.2 }, roof: [-0.72, 0.42], roofT: 0.05, pa: 0.06, pc: 0.08, bp: [-0.15],
        head: [0.62, 1.66, 2.2, 0.2, 0.08, 0.15], tail: [0.75, 1.66, -2.17, 0.12, 0.1, 0.1], ind: [0.93, 1.55, 2.0],
        grille: [1.45, 2.24, 0.9, 0.3], doors: [0.55, -0.75], doorY: [1.25, 1.82], mirror: [0.7, 2.0], dash: [1.5, 1.85, 0.65],
      });
      // light pod on the roof, bed rails, bars and shocks
      B.box(1.3, 0.1, 0.14, DK, 0, 2.72, 0.2); for (let k = 0; k < 4; k++) { ell(B, DK, -0.45 + k * 0.3, 2.84, 0.24, 0.13, 0.13, 0.06); ell(LB || B, LITE, -0.45 + k * 0.3, 2.84, 0.28, 0.11, 0.11, 0.04); }
      for (const sx of [-1, 1]) { tube(B, [sx * 0.95, 1.95, -0.9], [sx * 0.95, 1.95, -2.1], 0.05, CHROME); tube(B, [sx * 0.6, 2.7, 0.2], [sx * 0.65, 2.55, -0.1], 0.03, DK); }
      B.box(1.2, 0.5, 3.6, DK, 0, 1.0, 0);
      for (const z of [-1.45, 1.45]) { B.add(at(new THREE.CylinderGeometry(0.12, 0.12, 2.3, 10), 0, 0.95, z, 0, 0, Math.PI / 2), 0x3a3d44); for (const sx of [-1, 1]) { tube(B, [sx * 0.4, 1.25, z], [sx * 1.0, 0.95, z], 0.1, 0xff3b3b); tube(B, [sx * 0.4, 1.25, z], [sx * 1.0, 0.95, z], 0.06, CHROME); } }
      for (const z of [-2.25, 2.28]) B.add(at(new THREE.CylinderGeometry(0.13, 0.13, 2.1, 12), 0, 1.25, z, 0, 0, Math.PI / 2), CHROME);
      for (const sx of [-1, 1]) for (const z of [p.axF, p.axR]) { const t = new THREE.TorusGeometry(1.08, 0.13, 8, 20, Math.PI); at(t, sx * 1.15, 0.95, z, Math.PI / 2, 0, 0, 1, 1, 1.4); B.add(t, DK); }
      decal(B, body, -1.4, 1.55, 0.22, 0xffffff, starShape(0.16, 0.07), 0xff7a1a);
    }, drv: [-0.2, 2.15],
  },
  buggy: {
    name: 'Beach Buggy', paint: 2, speed: 1.02,
    p: { len: 3.7, wid: 1.9, b: 0.45, axF: 1.25, axR: -1.15, rF: 0.5, rR: 0.62 }, tw: 0.98, ww: 0.55, rim: 0xff4f9a, chunky: true,
    build(B, G, c, p) {
      const DK = 0x24272e, Lb = LB || B;
      const body = push(B, loft([[-1.86, 0.55, 0.6, 0.98], [-1.75, 0.8, 0.5, 1.02], [-1.2, 0.86, 0.46, 1.0], [-0.4, 0.9, 0.46, 0.98], [0.5, 0.88, 0.46, 0.95], [1.2, 0.8, 0.48, 0.9], [1.7, 0.66, 0.52, 0.78], [1.88, 0.38, 0.58, 0.7]],
        { nt: 2.6, nb: 5, tum: 0.12, mid: 0.45, arches: [{ z: p.axF, y: p.rF, r: p.rF + 0.14 }, { z: p.axR, y: p.rR, r: p.rR + 0.14 }], col: (x, y, z) => y > 0.93 && z < 0.55 && z > -1.45 && Math.abs(x) < 0.68 ? DK : c }));
      B.box(0.55, 0.45, 0.12, 0x30343c, -0.28, 1.2, -0.85); B.box(0.55, 0.45, 0.12, 0x30343c, 0.28, 1.2, -0.85);
      // roll cage of tubes
      for (const sx of [-1, 1]) { tube(B, [sx * 0.7, 0.98, -1.1], [sx * 0.62, 2.0, -0.9], 0.055, DK); tube(B, [sx * 0.62, 2.0, -0.9], [sx * 0.62, 2.0, 0.15], 0.055, DK); tube(B, [sx * 0.62, 2.0, 0.15], [sx * 0.75, 0.98, 0.65], 0.055, DK); }
      tube(B, [-0.62, 2.0, -0.9], [0.62, 2.0, -0.9], 0.055, DK); tube(B, [-0.62, 2.0, 0.15], [0.62, 2.0, 0.15], 0.055, DK);
      B.box(1.2, 0.03, 0.9, 0xff4f9a, 0, 2.07, -0.38);
      for (let k = 0; k < 3; k++) { ell(B, DK, -0.35 + k * 0.35, 2.12, 0.15, 0.12, 0.12, 0.07); ell(Lb, LITE, -0.35 + k * 0.35, 2.12, 0.19, 0.1, 0.1, 0.04); }
      for (const sx of [-1, 1]) { ell(B, 0x2a2d35, sx * 0.48, 0.8, 1.72, 0.17, 0.12, 0.08); ell(Lb, LITE, sx * 0.48, 0.8, 1.75, 0.14, 0.1, 0.06); ell(Lb, TAIL, sx * 0.58, 0.88, -1.84, 0.12, 0.07, 0.04); }
      tube(B, [-0.9, 0.62, 1.95], [0.9, 0.62, 1.95], 0.06, DK); tube(B, [-0.9, 0.62, -1.95], [0.9, 0.62, -1.95], 0.06, DK);
      B.add(at(new THREE.CylinderGeometry(0.1, 0.12, 0.4, 10), 0.45, 0.7, -1.9, 0, Math.PI / 2), CHROME);
      B.box(0.9, 0.12, 0.3, DK, 0, 1.0, 0.6);
      decal(B, body, -0.2, 0.72, 0.2, 0xffffff, starShape(0.15, 0.065), 0xff4f9a);
    }, drv: [-0.3, 1.38],
  },
  police: {
    name: 'Police Car', paint: 5, speed: 1.0, bar: true, hat: false,
    p: { len: 4.6, wid: 2.0, b: 0.3, axF: 1.45, axR: -1.4, rF: 0.44, rR: 0.44 }, tw: 0.78, ww: 0.38, rim: CHROME,
    build(B, G, c, p) { sedanBody(B, G, c, p, { col: (x, y, z) => z > -1.15 && z < 0.98 && y > 0.4 && y < 0.95 ? 0xf4f6f8 : c }); },
    drv: [-0.3, 1.08], barPos: [0, 1.66, -0.3],
  },
  fire: {
    name: 'Fire Truck', paint: 0, speed: 0.93, bar: true, honk: 'siren', hat: false,
    p: { len: 6.3, wid: 2.24, b: 0.42, axF: 2.0, axR: -1.8, rF: 0.55, rR: 0.55 }, tw: 0.9, ww: 0.46, rim: CHROME,
    build(B, G, c, p) {
      const DK = 0x24272e;
      const { body } = stdCar(B, G, c, p, {
        body: [[-3.16, 0.95, 0.5, 1.3], [-3.1, 1.12, 0.45, 1.4], [0.9, 1.12, 0.45, 1.42], [2.6, 1.12, 0.45, 1.42], [2.95, 1.1, 0.46, 1.38], [3.12, 1.04, 0.5, 1.3], [3.18, 0.8, 0.56, 1.1]],
        bodyOpt: { nt: 7, nb: 7, tum: 0.03, mid: 0.4 }, col: (x, y, z) => y > 0.88 && y < 1.02 ? 0xffffff : c,
        glass: [[1.0, 0.9, 1.3, 1.45], [1.08, 1.06, 1.28, 2.38], [2.2, 1.06, 1.28, 2.4], [2.75, 1.04, 1.3, 2.1], [3.0, 0.96, 1.32, 1.5], [3.08, 0.7, 1.35, 1.42]],
        glassOpt: { nt: 7, nb: 7, tum: 0.06, mid: 0.2 }, roof: [1.15, 2.45], roofT: 0.06, pa: 0.07, pc: 0.09, bp: [1.75], bpCol: c,
        head: [0.72, 0.85, 3.15, 0.17, 0.11, 0.05], tail: [0.85, 1.05, -3.17, 0.11, 0.1, 0.05], ind: [1.05, 0.85, 3.0],
        grille: [0.82, 3.17, 0.95, 0.42], bumper: [0.55, 3.25, 0.55, -3.22, 2.2], plate: [0.55, 3.38, 0.75, -3.2], mirror: [2.85, 1.9],
      });
      // equipment body with shutter lockers, ladder and hose reel
      const box = push(B, loft([[-3.12, 1.08, 1.2, 2.32], [-3.08, 1.12, 1.15, 2.36], [0.85, 1.12, 1.15, 2.36], [0.92, 1.06, 1.2, 2.3]], { nt: 8, nb: 8, tum: 0.02, mid: 0.4, col: c }));
      for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) { const z = -2.55 + k * 0.95, x = box.userData.xAt(z, 1.75) + 0.01; B.box(0.04, 0.85, 0.85, CHROME, sx * x, 1.75, z); for (let j = 0; j < 6; j++) B.box(0.05, 0.02, 0.8, 0xa9b0b9, sx * (x + 0.01), 1.4 + j * 0.13, z); B.box(0.06, 0.05, 0.14, DK, sx * (x + 0.03), 1.4, z); }
      for (const sx of [-1, 1]) { tube(B, [sx * 0.55, 2.62, -3.0], [sx * 0.55, 2.62, 1.6], 0.05, CHROME); for (const z of [-2.6, 1.0]) tube(B, [sx * 0.55, 2.62, z], [sx * 0.55, 2.38, z], 0.05, CHROME); }
      for (let k = 0; k < 13; k++) tube(B, [-0.55, 2.62, -2.9 + k * 0.36], [0.55, 2.62, -2.9 + k * 0.36], 0.03, CHROME);
      B.add(at(new THREE.CylinderGeometry(0.42, 0.42, 0.7, 20), 0, 1.75, -3.25, 0, Math.PI / 2), 0xffd21a);
      B.add(at(new THREE.CylinderGeometry(0.2, 0.2, 0.74, 14), 0, 1.75, -3.25, 0, Math.PI / 2), 0x8a6a10);
      for (const sx of [-1, 1]) B.box(0.5, 0.06, 0.3, DK, sx * 1.2, 0.5, -0.4);
      decal(B, body, 1.6, 0.98, 0.0, 0xffffff);
      for (const sx of [-1, 1]) { const x = body.userData.xAt(1.6, 1.05) + 0.01; B.add(at(new THREE.CylinderGeometry(0.22, 0.22, 0.012, 24), sx * x, 0.68, 1.6, 0, 0, Math.PI / 2), 0xffd21a); B.add(at(new THREE.ExtrudeGeometry(starShape(0.16, 0.07), { depth: 0.012, bevelEnabled: false }), sx * (x + 0.005), 0.68, 1.6, sx * Math.PI / 2), 0xe8262b); }
    }, drv: [2.0, 1.75], barPos: [0, 2.5, 1.8],
  },
  icecream: {
    name: 'Ice Cream Van', paint: 8, base: 0x9ff0d8, speed: 0.92, honk: 'jingle', hat: false,
    p: { len: 4.9, wid: 2.12, b: 0.38, axF: 1.6, axR: -1.5, rF: 0.46, rR: 0.46 }, tw: 0.84, ww: 0.4, rim: 0xff7ab8,
    build(B, G, c, p) {
      const DK = 0x24272e;
      const { body } = stdCar(B, G, c, p, {
        body: [[-2.44, 0.92, 0.45, 1.2], [-2.38, 1.05, 0.4, 1.28], [1.3, 1.06, 0.4, 1.28], [1.9, 1.04, 0.41, 1.24], [2.3, 0.98, 0.44, 1.12], [2.46, 0.7, 0.52, 0.98]],
        bodyOpt: { nt: 5, nb: 7, tum: 0.03 }, col: (x, y, z) => y > 0.62 && y < 0.78 ? 0xff7ab8 : c,
        glass: [[1.18, 0.95, 1.12, 1.3], [1.24, 1.0, 1.1, 2.2], [1.5, 1.0, 1.1, 2.25], [1.95, 0.98, 1.1, 1.75], [2.25, 0.9, 1.12, 1.3], [2.34, 0.7, 1.15, 1.22]],
        glassOpt: { nt: 6, nb: 7, tum: 0.06 }, roof: [1.32, 1.7], roofT: 0.04, pa: 0.06, pc: 0.07,
        head: [0.66, 0.85, 2.42, 0.18, 0.1, 0.1], tail: [0.86, 1.0, -2.43, 0.1, 0.12, 0.05], ind: [0.95, 0.82, 2.3],
        grille: [0.68, 2.46, 0.8, 0.22], bumper: [0.5, 2.5, 0.5, -2.48, 2.05], plate: [0.55, 2.6, 0.7, -2.48], mirror: [2.0, 1.55],
      });
      const box = push(B, loft([[-2.4, 1.0, 1.15, 2.45], [-2.34, 1.06, 1.1, 2.55], [1.15, 1.06, 1.1, 2.55], [1.24, 1.0, 1.15, 2.48]], { nt: 6, nb: 8, tum: 0.04, mid: 0.4, col: (x, y) => y > 2.38 ? 0xff7ab8 : c }));
      // serving hatch with a counter and a striped awning, on the left side
      const xw = box.userData.xAt(-0.6, 1.75);
      B.box(0.06, 0.9, 1.7, 0x3a2b2b, -xw - 0.01, 1.75, -0.6); B.box(0.35, 0.06, 1.8, 0xf4f4f4, -xw - 0.15, 1.3, -0.6);
      G.box(0.03, 0.85, 1.6, 0xffffff, -xw - 0.03, 1.75, -0.6);
      for (let k = 0; k < 6; k++) B.add(at(new THREE.BoxGeometry(0.7, 0.05, 0.3), -xw - 0.32, 2.3, -1.35 + k * 0.3, 0, 0, 0.35), k % 2 ? 0xffffff : 0xff7ab8);
      for (const [y, z] of [[1.7, -1.6], [1.85, 0.4]]) { ell(B, 0xffb3d1, xw + 0.02, y, z, 0.03, 0.2, 0.2); ell(B, 0xe0a458, xw + 0.02, y - 0.3, z, 0.03, 0.2, 0.1); }
      // giant cone on the roof
      B.add(at(new THREE.ConeGeometry(0.42, 1.1, 18), 0, 3.08, -0.6, 0, Math.PI), 0xe0a458);
      for (let k = 0; k < 6; k++) B.add(at(new THREE.TorusGeometry(0.3 - k * 0.04, 0.02, 4, 16), 0, 3.2 - k * 0.14, -0.6, 0, Math.PI / 2), 0xc8894a);
      ell(B, 0xffb3d1, 0, 3.65, -0.6, 0.5, 0.42, 0.5); ell(B, 0xfff3c4, 0, 4.05, -0.6, 0.4, 0.36, 0.4); ell(B, 0xe0233b, 0, 4.48, -0.6, 0.12, 0.12, 0.12);
    }, drv: [1.6, 1.42],
  },
  bubble: {
    name: 'Bubble Car', paint: 4, base: 0x26c6b5, speed: 0.98, hat: false,
    p: { len: 3.7, wid: 1.9, b: 0.3, axF: 1.15, axR: -1.15, rF: 0.42, rR: 0.42 }, tw: 0.74, ww: 0.34, rim: 0xffffff,
    build(B, G, c, p) {
      const { body } = stdCar(B, G, c, p, {
        body: [[-1.86, 0.45, 0.42, 0.7], [-1.76, 0.78, 0.35, 0.86], [-1.3, 0.9, 0.32, 0.98], [-0.5, 0.93, 0.32, 1.03], [0.3, 0.93, 0.32, 1.0], [0.95, 0.9, 0.33, 0.92], [1.45, 0.84, 0.35, 0.8], [1.78, 0.66, 0.38, 0.68], [1.88, 0.35, 0.44, 0.58]],
        bodyOpt: { nt: 2.2, nb: 4, tum: 0.08, mid: 0.45 },
        glass: [[-1.05, 0.5, 0.92, 1.0], [-0.8, 0.7, 0.9, 1.36], [-0.2, 0.75, 0.88, 1.56], [0.4, 0.72, 0.88, 1.48], [0.8, 0.6, 0.9, 1.14], [0.95, 0.42, 0.92, 1.0]],
        glassOpt: { nt: 2.4, nb: 6, tum: 0.28 }, roof: [-0.55, 0.3], roofT: 0.02,
        head: [0.55, 0.72, 1.7, 0.16, 0.16, 0.35], tail: [0.62, 0.78, -1.8, 0.1, 0.1, 0.3], ind: [0.78, 0.6, 1.55],
        bumper: [0.4, 1.86, 0.4, -1.86, 1.6], plate: [0.5, 1.9, 0.6, -1.88], doors: [0.75, -0.75], doorY: [0.38, 0.95], mirror: [0.72, 1.0],
      });
      for (const sx of [-1, 1]) for (const z of [p.axF, p.axR]) ell(B, c, sx * 0.8, 0.62, z, 0.2, 0.36, 0.62);
      decal(B, body, 0, 0.62, 0.18, 0xffffff, starShape(0.13, 0.055), 0xff7ab8);
    }, drv: [-0.1, 1.05],
  },
  jeep: {
    name: 'Jungle Jeep', paint: 3, base: 0x58b947, speed: 1.0,
    p: { len: 4.0, wid: 2.0, b: 0.6, axF: 1.35, axR: -1.3, rF: 0.58, rR: 0.58 }, tw: 0.92, ww: 0.48, rim: 0xd7dde5, chunky: true,
    build(B, G, c, p) {
      const DK = 0x24272e, Lb = LB || B;
      const body = push(B, loft([[-2.04, 0.92, 0.7, 1.32], [-1.98, 1.0, 0.62, 1.38], [0.6, 1.0, 0.62, 1.38], [0.8, 0.98, 0.62, 1.32], [1.9, 0.96, 0.64, 1.28], [2.05, 0.9, 0.66, 1.22], [2.1, 0.7, 0.7, 1.1]],
        { nt: 6, nb: 7, tum: 0.03, mid: 0.4, arches: [{ z: p.axF, y: p.rF, r: p.rF + 0.14 }, { z: p.axR, y: p.rR, r: p.rR + 0.14 }], col: (x, y, z) => (y > 1.33 && z < 0.55 && Math.abs(x) < 0.85) ? 0x2c2f25 : y < 0.66 ? DK : c }));
      for (const sx of [-1, 1]) { const t = new THREE.TorusGeometry(0.75, 0.1, 6, 16, Math.PI); at(t, sx * 0.98, 0.62, p.axF, Math.PI / 2, 0, 0, 1, 1, 1); B.add(t, DK); const t2 = new THREE.TorusGeometry(0.75, 0.1, 6, 16, Math.PI); at(t2, sx * 0.98, 0.62, p.axR, Math.PI / 2, 0, 0, 1, 1, 1); B.add(t2, DK); }
      // windscreen frame, roll bar, seats
      G.box(1.7, 0.6, 0.04, 0xffffff, 0, 1.7, 0.66);
      tube(B, [-0.88, 1.38, 0.66], [-0.88, 2.02, 0.62], 0.045, DK); tube(B, [0.88, 1.38, 0.66], [0.88, 2.02, 0.62], 0.045, DK); tube(B, [-0.88, 2.02, 0.62], [0.88, 2.02, 0.62], 0.045, DK);
      tube(B, [-0.85, 1.38, -1.05], [-0.8, 2.15, -1.0], 0.06, DK); tube(B, [0.85, 1.38, -1.05], [0.8, 2.15, -1.0], 0.06, DK); tube(B, [-0.8, 2.15, -1.0], [0.8, 2.15, -1.0], 0.06, DK);
      B.box(0.55, 0.5, 0.15, 0x4a3b2a, -0.35, 1.62, -0.75); B.box(0.55, 0.5, 0.15, 0x4a3b2a, 0.35, 1.62, -0.75);
      // round headlights, grille slots, bumper, winch, jerry can
      for (const sx of [-1, 1]) { B.add(at(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 18), sx * 0.66, 1.1, 2.08, 0, Math.PI / 2), 0x2a2d35); B.add(at(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 18), sx * 0.66, 1.1, 2.12, 0, Math.PI / 2), LITE); Lb.list.push(B.list.pop()); ell(Lb, TAIL, sx * 0.82, 1.1, -2.06, 0.08, 0.12, 0.04); }
      for (let k = 0; k < 6; k++) B.box(0.07, 0.36, 0.06, 0x14160f, -0.36 + k * 0.144, 1.02, 2.1);
      B.box(2.0, 0.24, 0.26, DK, 0, 0.72, 2.18); B.box(0.5, 0.2, 0.2, 0x3a3d44, 0, 0.85, 2.3); B.box(2.0, 0.24, 0.26, DK, 0, 0.72, -2.1);
      B.box(0.3, 0.45, 0.18, 0x3f6b2a, 0.65, 1.45, -2.12);
      for (const sx of [-1, 1]) B.box(0.35, 0.08, 2.4, DK, sx * 1.08, 0.66, 0);
    }, drv: [-0.35, 1.68], spare: true,
  },
  bus: {
    name: 'School Bus', paint: 2, base: 0xffc21a, speed: 0.88, honk: 'bus', hat: false,
    p: { len: 7.5, wid: 2.34, b: 0.42, axF: 2.55, axR: -2.3, rF: 0.55, rR: 0.55 }, tw: 0.92, ww: 0.46, rim: CHROME,
    build(B, G, c, p) {
      const DK = 0x24272e, Lb = LB || B;
      const { body } = stdCar(B, G, c, p, {
        body: [[-3.76, 1.1, 0.5, 2.7], [-3.7, 1.17, 0.45, 2.82], [2.55, 1.17, 0.45, 2.84], [2.68, 1.16, 0.45, 2.6], [2.78, 1.12, 0.45, 1.75], [2.95, 1.05, 0.46, 1.6], [3.55, 1.0, 0.48, 1.5], [3.76, 0.86, 0.52, 1.36], [3.82, 0.6, 0.58, 1.2]],
        bodyOpt: { nt: 7, nb: 8, tum: 0.03, mid: 0.35, zs: 60 }, roofCol: c,
        head: [0.68, 1.1, 3.76, 0.16, 0.16, 0.2], tail: [0.9, 1.05, -3.77, 0.12, 0.12, 0.05], ind: [1.0, 1.4, 3.55],
        grille: [1.0, 3.8, 0.9, 0.4], bumper: [0.55, 3.88, 0.55, -3.8, 2.3, DK], plate: [0.62, 3.97, 0.75, -3.86], mirror: [3.2, 1.8],
      });
      sideWindows(B, G, body, [0, 1, 2, 3, 4].map(k => [-2.85 + k * 1.2, 2.05, 1.0, 0.72]).concat([[2.15, 2.05, 0.6, 0.72]]));
      G.box(2.05, 0.95, 0.04, 0xffffff, 0, 2.15, 2.8); B.box(2.15, 1.05, 0.03, 0x1a1f28, 0, 2.15, 2.78);
      G.box(1.9, 0.6, 0.04, 0xffffff, 0, 2.1, -3.78); B.box(2.0, 0.7, 0.03, 0x1a1f28, 0, 2.1, -3.76);
      hseam(B, body, 1.45, -3.6, 2.6, 0x1b1b1b, 0.004); hseam(B, body, 1.15, -3.6, 2.6, 0x1b1b1b, 0.004); hseam(B, body, 2.5, -3.6, 2.55, 0x1b1b1b, 0.004);
      seam(B, body, 2.35, 0.5, 2.5); seam(B, body, 1.95, 0.5, 2.5);
      B.box(0.05, 0.55, 0.55, 0xe03131, -1.2, 1.75, 2.0); // stop sign
      for (const sx of [-1, 1]) { ell(Lb, 0xff9f1c, sx * 0.85, 2.7, 2.62, 0.1, 0.1, 0.05); ell(Lb, 0xff2d2d, sx * 0.85, 2.7, -3.74, 0.1, 0.1, 0.05); }
      B.box(1.6, 0.25, 0.05, 0x1a1a1a, 0, 2.55, -3.78);
    }, drv: [2.4, 1.75],
  },
  // traffic-only
  taxi: {
    name: 'Taxi', paint: 2, base: 0xffcf2b, speed: 1, traffic: true, hat: false,
    p: { len: 4.5, wid: 1.96, b: 0.3, axF: 1.4, axR: -1.38, rF: 0.42, rR: 0.42 }, tw: 0.76, ww: 0.36, rim: CHROME,
    build(B, G, c, p) {
      const { body } = sedanBody(B, G, c, p, {});
      hseam(B, body, 0.66, -1.2, 1.0, 0x111111, 0.006);
      B.box(0.75, 0.26, 0.32, 0xffffff, 0, 1.7, -0.4); B.box(0.6, 0.14, 0.34, 0x111111, 0, 1.68, -0.4);
    }, drv: [-0.3, 1.08],
  },
  digger: {
    name: 'Dump Truck', paint: 2, speed: 0.95, honk: 'truck', need: 100, carry: [2.75, -1.1],
    p: { len: 5.7, wid: 2.3, b: 0.7, axF: 1.75, axR: -1.55, rF: 0.75, rR: 0.8 }, tw: 1.02, ww: 0.62, rim: 0xffd21a, chunky: true,
    build(B, G, c, p) {
      const DK = 0x24272e, Lb = LB || B;
      stdCar(B, G, c, p, {
        body: [[-2.8, 0.7, 0.8, 1.2], [-2.7, 0.86, 0.75, 1.3], [0.1, 0.92, 0.72, 1.3], [0.4, 1.08, 0.7, 1.75], [1.4, 1.1, 0.7, 1.78], [2.3, 1.08, 0.72, 1.68], [2.72, 1.0, 0.76, 1.55], [2.84, 0.7, 0.84, 1.36]],
        bodyOpt: { nt: 5, nb: 6, tum: 0.05 }, sill: 0.82, col: (x, y, z) => z < 0.2 ? DK : c,
        glass: [[0.32, 0.86, 1.6, 1.8], [0.38, 1.0, 1.58, 2.72], [1.2, 1.0, 1.58, 2.76], [1.55, 0.96, 1.6, 2.4], [1.85, 0.86, 1.62, 1.8]],
        glassOpt: { nt: 7, nb: 7, tum: 0.08, mid: 0.2 }, roof: [0.42, 1.35], roofT: 0.08, pa: 0.07, pc: 0.09, bp: [],
        tail: [0.66, 1.05, -2.8, 0.14, 0.09, 0.05], ind: [0.98, 1.0, 2.7],
        bumper: [0.82, 2.92, 0.85, -2.8, 2.1, 0xffffff], plate: [0.88, 3.05, 0.95, -2.84], mirror: [1.7, 2.1],
      });
      // tipper: a deep bed that flares out, ribs down the side and a shield over the cab
      const side = new THREE.Shape(); side.moveTo(-2.75, 1.5); side.lineTo(-2.95, 2.62); side.lineTo(0.2, 2.75); side.lineTo(0.12, 1.42); side.closePath();
      for (const s of [-1, 1]) {
        B.add(at(new THREE.ExtrudeGeometry(side, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).rotateY(-Math.PI / 2).translate(0.05, 0, 0), s * 1.16, 0, 0), c);
        for (let k = 0; k < 5; k++) B.box(0.12, 1.1, 0.12, DK, s * 1.27, 2.05, -2.55 + k * 0.62);
        tube(B, [s * 1.18, 2.66, -2.95], [s * 1.18, 2.78, 0.2], 0.07, 0xffffff);
        tube(B, [s * 0.5, 1.2, -0.5], [s * 0.5, 1.5, -1.6], 0.09, CHROME);
        B.box(0.14, 1.5, 0.14, CHROME, s * 0.98, 2.3, 0.28); // exhaust stacks
      }
      B.box(2.3, 0.14, 2.95, DK, 0, 1.46, -1.33); B.box(2.3, 1.35, 0.12, c, 0, 2.1, 0.16); B.box(2.36, 0.1, 1.15, c, 0, 2.92, 0.72, 0); B.box(2.3, 0.4, 0.12, c, 0, 2.75, 0.18); B.box(2.26, 0.7, 0.12, c, 0, 1.85, -2.82);
      for (const [x, z, r] of [[-0.5, -2.1, 0.6], [0.5, -2.0, 0.62], [0, -1.3, 0.85], [-0.55, -0.6, 0.62], [0.55, -0.6, 0.6], [0.05, -2.2, 0.5]]) B.sph(r, 0x9a6b3f, x, 2.05, z, 1, 0.9, 1, 2); // a load of dirt
      // square nose: grille with bars, headlights in black surrounds
      B.box(1.0, 0.52, 0.16, DK, 0, 1.3, 2.84); for (let k = 0; k < 4; k++) B.box(0.92, 0.045, 0.06, CHROME, 0, 1.12 + k * 0.12, 2.93);
      for (const s of [-1, 1]) { B.box(0.36, 0.36, 0.2, DK, s * 0.74, 1.3, 2.78); ell(Lb, LITE, s * 0.74, 1.3, 2.88, 0.14, 0.14, 0.05); }
      ell(Lb, 0xffb347, 0, 3.08, 0.8, 0.16, 0.13, 0.16);
    }, drv: [0.75, 2.12],
  },
  dino: {
    name: 'Dino Car', paint: 3, speed: 1.02, honk: 'roar', need: 300, hat: false, carry: [1.9, -1.35],
    p: { len: 4.7, wid: 2.1, b: 0.4, axF: 1.2, axR: -1.35, rF: 0.55, rR: 0.62 }, tw: 0.92, ww: 0.5, rim: 0xffc419, chunky: true,
    build(B, G, c, p) {
      const DK = 0x24272e, Lb = LB || B, belly = 0xfff1c4;
      push(B, loft([[-2.7, 0.12, 0.95, 1.12], [-2.4, 0.4, 0.7, 1.16], [-1.9, 0.85, 0.48, 1.22], [-1.2, 1.02, 0.4, 1.2], [-0.3, 1.0, 0.4, 1.1], [0.6, 0.98, 0.4, 1.12], [1.3, 0.96, 0.42, 1.3], [1.9, 0.84, 0.48, 1.3], [2.3, 0.62, 0.56, 1.12], [2.42, 0.3, 0.68, 0.95]],
        { nt: 2.3, nb: 4, tum: 0.08, mid: 0.45, arches: [{ z: p.axF, y: p.rF, r: p.rF + 0.14 }, { z: p.axR, y: p.rR, r: p.rR + 0.14 }], col: (x, y, z) => y < 0.62 ? belly : c }));
      // open cockpit
      ell(B, DK, 0, 1.12, -0.35, 0.68, 0.1, 0.72); B.box(0.9, 0.6, 0.18, 0x7a4a24, 0, 1.35, -0.95);
      const ws = loft([[0.18, 0.5, 1.12, 1.55], [0.3, 0.72, 1.1, 1.62], [0.48, 0.7, 1.1, 1.4], [0.6, 0.5, 1.1, 1.2]], { nt: 3, nb: 6, tum: 0.2, mid: 0.2, ps: 12, zs: 14, col: 0xffffff }); push(G, ws);
      // face: big eyes on bumps, nostrils, a smile full of teeth
      for (const s of [-1, 1]) {
        ell(B, c, s * 0.46, 1.36, 1.35, 0.3, 0.3, 0.3); ell(B, 0xffffff, s * 0.5, 1.44, 1.5, 0.22, 0.23, 0.18); ell(B, 0x15161a, s * 0.51, 1.46, 1.63, 0.11, 0.14, 0.07); ell(Lb, 0xffffff, s * 0.47, 1.52, 1.69, 0.04, 0.04, 0.03);
        ell(B, 0x1f3a22, s * 0.2, 1.12, 2.28, 0.06, 0.05, 0.05); ell(Lb, LITE, s * 0.72, 0.86, 2.02, 0.11, 0.1, 0.08);
        ell(Lb, TAIL, s * 0.66, 0.95, -2.0, 0.12, 0.09, 0.06); ell(B, 0xffa3b5, s * 0.72, 1.12, 1.78, 0.12, 0.08, 0.06);
        for (const [x, z, r] of [[1.0, -0.2, 0.15], [1.01, -0.65, 0.1], [0.99, 0.2, 0.09]]) ell(B, 0xffc419, s * x, 0.82, z, 0.03, r, r);
      }
      for (let k = -4; k <= 4; k++) { const x = k * 0.13, z = 2.4 - k * k * 0.014; B.add(at(new THREE.ConeGeometry(0.055, 0.15, 6), x, 0.72, z, 0, Math.PI), 0xffffff); }
      B.box(1.15, 0.05, 0.2, 0x1f3a22, 0, 0.8, 2.28);
      // back plates and tail
      for (const [y, z, r] of [[1.45, 0.95, 0.2], [1.62, -1.12, 0.36], [1.46, -1.55, 0.32], [1.33, -1.95, 0.27], [1.22, -2.3, 0.21]]) B.add(at(new THREE.ConeGeometry(r, r * 1.9, 4), 0, y, z, 0, -0.25, 0, 0.45, 1, 1), 0xff9f1c);
      tube(B, [0, 1.02, -2.5], [0, 1.25, -2.95], 0.13, c); tube(B, [0, 1.25, -2.95], [0, 1.62, -3.2], 0.09, c); ell(B, 0xff9f1c, 0, 1.68, -3.23, 0.12, 0.16, 0.12);
    }, drv: [-0.35, 1.62],
  },
  rocket: {
    name: 'Rocket Car', paint: 8, speed: 1.08, honk: 'rocket', need: 600, hat: false, carry: [1.55, -1.1],
    p: { len: 5.4, wid: 2.0, b: 0.36, axF: 1.55, axR: -1.5, rF: 0.42, rR: 0.55 }, tw: 0.98, ww: 0.36, rim: 0xff3b3b,
    build(B, G, c, p) {
      const DK = 0x24272e, Lb = LB || B, RED = 0xe8262b;
      push(B, loft([[-2.4, 0.46, 0.46, 1.24], [-2.2, 0.56, 0.4, 1.34], [-1.2, 0.68, 0.36, 1.46], [0, 0.7, 0.36, 1.4], [1.1, 0.62, 0.4, 1.24], [2.0, 0.42, 0.52, 1.06], [2.6, 0.2, 0.66, 0.9], [2.85, 0.05, 0.75, 0.82]],
        { nt: 2, nb: 2.3, tum: 0, mid: 0.5, col: (x, y, z) => z > 1.75 ? RED : (z < -1.95 || (z > 1.45 && z < 1.6)) ? DK : (y > 0.84 && y < 0.95) ? 0xff9f1c : c }));
      const gl = loft([[-0.75, 0.3, 1.2, 1.45], [-0.5, 0.48, 1.18, 1.85], [0, 0.52, 1.15, 1.98], [0.5, 0.46, 1.12, 1.75], [0.95, 0.24, 1.1, 1.3]], { nt: 2.1, nb: 6, tum: 0.05, mid: 0.2, ps: 14, zs: 24, col: 0xffffff }); push(G, gl);
      ell(B, DK, 0, 1.3, 0, 0.46, 0.08, 0.6);
      // engine bell, side boosters, fins
      B.add(at(new THREE.CylinderGeometry(0.34, 0.52, 0.5, 20, 1, true), 0, 0.86, -2.55, 0, Math.PI / 2), CHROME); B.add(at(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 20), 0, 0.86, -2.6, 0, Math.PI / 2), DK); Lb.add(at(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 18), 0, 0.86, -2.66, 0, Math.PI / 2), 0xff8c1a);
      const fin = new THREE.Shape(); fin.moveTo(-0.9, 0); fin.lineTo(-1.35, 0.95); fin.lineTo(-0.85, 0.95); fin.quadraticCurveTo(-0.1, 0.55, 0.35, 0); fin.closePath();
      const finG = () => new THREE.ExtrudeGeometry(fin, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).rotateY(-Math.PI / 2).translate(0.04, 0, 0);
      B.add(at(finG(), 0, 1.38, -1.35), RED);
      for (const s of [-1, 1]) {
        B.add(at(finG(), s * 0.55, 1.05, -1.35, 0, 0, -s * 1.15), RED);
        B.add(at(new THREE.CylinderGeometry(0.2, 0.2, 1.5, 16), s * 0.86, 0.95, -0.2, 0, Math.PI / 2), 0xffc419); B.add(at(new THREE.ConeGeometry(0.2, 0.45, 16), s * 0.86, 0.95, 0.77, 0, Math.PI / 2), RED);
        B.add(at(new THREE.CylinderGeometry(0.12, 0.19, 0.22, 14), s * 0.86, 0.95, -1.05, 0, Math.PI / 2), DK); Lb.add(at(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 12), s * 0.86, 0.95, -1.17, 0, Math.PI / 2), 0xff8c1a);
        for (const [z, r] of [[p.axF, 0.08], [p.axR, 0.1]]) tube(B, [s * 0.3, 0.55, z], [s * 0.95, 0.5, z], r, DK);
        ell(Lb, LITE, s * 0.33, 0.86, 2.18, 0.08, 0.08, 0.1); ell(Lb, TAIL, s * 0.45, 1.02, -2.34, 0.08, 0.08, 0.05);
        B.add(at(new THREE.TorusGeometry(0.17, 0.035, 8, 20), s * 0.62, 1.1, -1.0, s * Math.PI / 2), CHROME); ell(B, 0x2fb5ff, s * 0.62, 1.1, -1.0, 0.03, 0.15, 0.15);
      }
    }, drv: [0, 1.56],
  },
  sedan: {
    name: 'Car', paint: 4, speed: 1, traffic: true, hat: false,
    p: { len: 4.5, wid: 1.96, b: 0.3, axF: 1.4, axR: -1.38, rF: 0.42, rR: 0.42 }, tw: 0.76, ww: 0.36, rim: CHROME,
    build(B, G, c, p) { sedanBody(B, G, c, p, {}); }, drv: [-0.3, 1.08],
  },
};
function sedanBody(B, G, c, p, o) {
  return stdCar(B, G, c, p, Object.assign({
    body: [[-2.28, 0.6, 0.42, 0.86], [-2.2, 0.88, 0.35, 0.96], [-1.9, 0.97, 0.31, 0.99], [-1.4, 0.99, 0.3, 1.0], [-0.6, 0.98, 0.3, 0.98], [0.3, 0.98, 0.3, 0.95], [1.0, 0.99, 0.3, 0.9], [1.6, 0.98, 0.31, 0.86], [2.05, 0.92, 0.33, 0.8], [2.25, 0.78, 0.36, 0.72], [2.32, 0.48, 0.42, 0.62]],
    glass: [[-1.6, 0.6, 0.86, 0.96], [-1.4, 0.75, 0.84, 1.25], [-0.98, 0.79, 0.82, 1.5], [-0.3, 0.8, 0.82, 1.55], [0.3, 0.79, 0.82, 1.53], [0.65, 0.77, 0.82, 1.3], [0.95, 0.68, 0.84, 0.98], [1.06, 0.5, 0.86, 0.9]],
    roof: [-1.02, 0.42], bp: [-0.3],
    head: [0.62, 0.7, 2.18, 0.22, 0.08, 0.35], tail: [0.68, 0.84, -2.24, 0.22, 0.07, 0.25], ind: [0.86, 0.66, 2.0],
    grille: [0.55, 2.3, 0.8, 0.18], bumper: [0.4, 2.3, 0.42, -2.28, 1.8, 0x30343c], plate: [0.42, 2.42, 0.62, -2.3],
    doors: [0.98, -0.25, -1.2], doorY: [0.38, 0.94], mirror: [0.82, 1.0], dash: [1.3, 0.92, 0.75],
  }, o));
}
export const PLAYABLE = ['racer', 'monster', 'buggy', 'police', 'fire', 'icecream', 'bubble', 'jeep', 'bus', 'digger', 'dino', 'rocket'];

const wheelCache = new Map();
const BLOB_GEO = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
export function buildCar(id, opt, mats) {
  const M = MODELS[id], p = M.p;
  const col = opt.color ?? (M.base ?? PAINTS[M.paint]);
  const B = new Bucket(), G = new Bucket(), Lb = new Bucket(); LB = Lb;
  SCULPT.on = true; SCULPT.th = M.th ?? 0.12; SCULPT.tp = M.tp ?? 0.1; SCULPT.cr = M.cr ?? 0.05;
  try { M.build(B, G, col, p); } finally { SCULPT.on = false; } LB = null;
  if (M.mir) for (const sx of [-1, 1]) { B.box(0.06, 0.05, 0.3, 0x30343c, sx * (p.wid / 2 + 0.05), M.mir[1] - 0.05, M.mir[0]); B.add(at(new THREE.BoxGeometry(0.1, 0.2, 0.32), sx * (p.wid / 2 + 0.2), M.mir[1], M.mir[0] - 0.05), col); B.add(at(new THREE.BoxGeometry(0.02, 0.15, 0.25), sx * (p.wid / 2 + 0.26), M.mir[1], M.mir[0] - 0.05), 0xd7dde5); }
  if (M.doors) for (const sx of [-1, 1]) for (const z of M.doors) B.box(0.02, M.doorH[1] - M.doorH[0], 0.03, 0x22262e, sx * (p.wid / 2 + 0.105), (M.doorH[0] + M.doorH[1]) / 2, z);
  if (M.doors) for (const sx of [-1, 1]) B.box(0.04, 0.04, 0.2, 0x9aa3ad, sx * (p.wid / 2 + 0.11), M.doorH[1] - 0.12, M.doors[0] - 0.3);
  if (opt.driver) addDriver(B, opt.driver, 0, M.drv[1], M.drv[0], opt.xmas && M.hat !== false, opt.shirt);
  if (M.spare) B.list.push(at(wheelGeo(0.5, 0.36, 0xd7dde5), 0, 1.2, -2.2, Math.PI / 2));
  const root = new THREE.Group(), tilt = new THREE.Group(), inner = new THREE.Group();
  const piv = 0.9; tilt.position.y = piv; inner.position.y = -piv;
  root.add(tilt); tilt.add(inner);
  const body = new THREE.Mesh(merge(B.list), mats.car); body.castShadow = true; inner.add(body);
  if (G.list.length) { const g = new THREE.Mesh(merge(G.list), mats.glass); inner.add(g); }
  let lamps = null; if (Lb.list.length) { lamps = new THREE.Mesh(merge(Lb.list), mats.lamp); inner.add(lamps); }
  const blob = new THREE.Mesh(BLOB_GEO, mats.blob); blob.scale.set(p.wid * 1.5, 1, p.len * 1.25); blob.renderOrder = 1; root.add(blob);
  let bar = null;
  if (M.bar) {
    const bp = M.barPos || [0, 1.86, -0.35];
    bar = { r: new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.2, 0.36), mats.red.clone()), b: new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.2, 0.36), mats.blue.clone()) };
    if (mats.mark) for (const m of [bar.r, bar.b]) mats.mark(m.material, '1.0 + min(1.5, length(emissive) * 0.4)');
    bar.r.position.set(bp[0] - 0.33, bp[1], bp[2]); bar.b.position.set(bp[0] + 0.33, bp[1], bp[2]);
    inner.add(bar.r, bar.b);
  }
  const key = id + ':' + (M.rim);
  if (!wheelCache.has(key)) {
    const wr = M.ww * (p.rR > p.rF ? 1.2 : 1);
    wheelCache.set(key, { f: tyreGeo(p.rF, M.ww, M.chunky), fr: rimGeo(p.rF, M.ww, M.rim), r: tyreGeo(p.rR, wr, M.chunky), rr: rimGeo(p.rR, wr, M.rim) });
  }
  const wg = wheelCache.get(key);
  const wheels = [];
  for (const [z, r, front] of [[p.axF, p.rF, true], [p.axR, p.rR, false]]) for (const s of [-1, 1]) {
    const pv = new THREE.Group(); pv.position.set(s * (M.tw + 0.0), r, z);
    const w = new THREE.Mesh(front ? wg.f : wg.r, mats.wheel); w.castShadow = true; pv.add(w); inner.add(pv);
    w.add(new THREE.Mesh(front ? wg.fr : wg.rr, mats.rim || mats.wheel));
    wheels.push({ pv, w, r, front });
  }
  return { id, M, root, tilt, inner, body, wheels, bar, blob, lamps, len: p.len, rad: Math.max(1.4, p.len * 0.36) };
}
