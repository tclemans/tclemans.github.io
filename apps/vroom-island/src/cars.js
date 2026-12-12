import { THREE, Bucket, at, paint, merge, roundedPath, extrudeSide, starShape, SCULPT } from './util.js';

export const PAINTS = [0xe8262b, 0xff7a1a, 0xffc419, 0x2fc65a, 0x1fb6ff, 0x3756e8, 0x9b5cf6, 0xff5fa8, 0xf5f5f5, 0x30343c];
export const DRIVERS = [
  { id: 'puppy', name: 'Puppy' }, { id: 'kitten', name: 'Kitten' }, { id: 'dino', name: 'Dino' },
  { id: 'bunny', name: 'Bunny' }, { id: 'panda', name: 'Panda' },
];
let LB = null; // the current car's lamp bucket (lit, unshaded)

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
export const MODELS = {
  racer: {
    name: 'Race Car', paint: 0, speed: 1.0,
    p: { len: 4.4, wid: 2.0, b: 0.3, axF: 1.4, axR: -1.35, rF: 0.44, rR: 0.5 }, tw: 0.86, ww: 0.42, rim: 0xe9eef5,
    build(B, G, c, p) {
      B.add(extrudeSide(bodyShape(p, [[2.2, 0.3], [2.28, 0.6], [1.7, 0.76], [0.55, 0.86], [-1.4, 0.98], [-2.2, 1.04], [-2.2, 0.3]], 0.3), p.wid, 0.1), c);
      G.add(extrudeSide(profile([[-1.25, 0.9], [-0.7, 1.42], [0.05, 1.42], [0.75, 0.84]], 0.2), p.wid * 0.74, 0.06), 0xffffff);
      B.add(extrudeSide(profile([[-0.95, 1.32], [-0.7, 1.48], [0.0, 1.48], [0.25, 1.32]], 0.12), p.wid * 0.72, 0.04), c);
      for (const s of [-1, 1]) {
        B.box(0.05, 0.13, 3.3, 0xffd21a, s * 1.07, 0.58, 0.05); B.box(0.05, 0.05, 3.3, 0xffffff, s * 1.07, 0.68, 0.05);
        B.add(at(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 20), s * 1.08, 0.72, -0.25, 0, 0, Math.PI / 2), 0xffffff);
        B.add(at(new THREE.ExtrudeGeometry(starShape(0.24, 0.1), { depth: 0.03, bevelEnabled: false }), s * 1.11, 0.72, -0.25, s * Math.PI / 2), 0xffc21a);
        B.box(0.08, 0.4, 0.08, DARK, s * 0.6, 1.2, -1.95); B.cyl(0.07, 0.07, 0.3, CHROME, s * 0.42, 0.42, -2.3, 8);
      }
      B.list[B.list.length - 1]; B.box(2.0, 0.08, 0.5, DARK, 0, 1.42, -2.0); B.box(0.06, 0.25, 0.55, c, -0.98, 1.42, -2.0); B.box(0.06, 0.25, 0.55, c, 0.98, 1.42, -2.0);
      B.box(1.2, 0.16, 0.1, DARK, 0, 0.42, 2.27);
      B.box(0.5, 0.04, 1.6, 0xffffff, -0.16, 0.86, 1.3); B.box(0.5, 0.04, 1.6, 0xffffff, 0.16, 0.86, 1.3);
      lights(B, p, 2.15, 0.6, 0.66, 0.82);
    }, drv: [-0.3, 1.1], mir: [0.62, 0.95], doors: [0.7, -0.75], doorH: [0.35, 0.92],
  },
  monster: {
    name: 'Monster Truck', paint: 1, speed: 0.96,
    p: { len: 4.3, wid: 2.1, b: 1.15, axF: 1.45, axR: -1.45, rF: 0.95, rR: 0.95 }, tw: 1.32, ww: 0.75, rim: 0xffd21a, chunky: true,
    build(B, G, c, p) {
      B.add(extrudeSide(bodyShape(p, [[2.15, 1.15], [2.22, 1.62], [1.3, 1.82], [-0.8, 1.86], [-0.85, 2.1], [-2.15, 2.1], [-2.18, 1.15]], 0.2), p.wid, 0.1), c);
      G.add(extrudeSide(profile([[-0.85, 1.8], [-0.7, 2.6], [0.15, 2.6], [0.65, 1.8]], 0.15), p.wid * 0.8, 0.05), 0xffffff);
      B.add(extrudeSide(profile([[-0.78, 2.52], [-0.7, 2.68], [0.1, 2.68], [0.3, 2.52]], 0.08), p.wid * 0.78, 0.03), c);
      B.box(1.7, 0.06, 1.2, DARK, 0, 2.13, -1.5);
      B.box(1.2, 0.5, 3.6, DARK, 0, 1.0, 0);
      for (const z of [-1.45, 1.45]) { B.box(2.4, 0.22, 0.22, DARK, 0, 0.95, z); for (const s of [-1, 1]) B.add(at(new THREE.CylinderGeometry(0.1, 0.1, 0.9, 8), s * 0.5, 1.15, z, 0, 0, s * 0.6), 0xff3b3b); }
      for (let k = 0; k < 4; k++) B.sph(0.13, 0xffe680, -0.45 + k * 0.3, 2.76, 0.0, 1, 1, 0.7);
      B.box(2.2, 0.28, 0.25, CHROME, 0, 1.2, 2.2); B.box(2.2, 0.28, 0.25, CHROME, 0, 1.2, -2.2);
      for (const s of [-1, 1]) B.add(at(new THREE.BoxGeometry(0.05, 0.16, 2.6), s * 1.12, 1.55, 0.2), 0x1b1b1b);
      lights(B, p, 2.15, 1.5, 0.7, 1.7);
    }, drv: [-0.25, 2.2], mir: [0.55, 1.95], doors: [0.5, -0.85], doorH: [1.2, 1.8],
  },
  buggy: {
    name: 'Beach Buggy', paint: 2, speed: 1.02,
    p: { len: 3.7, wid: 1.9, b: 0.45, axF: 1.25, axR: -1.15, rF: 0.5, rR: 0.62 }, tw: 0.98, ww: 0.55, rim: 0xff4f9a, chunky: true,
    build(B, G, c, p) {
      B.add(extrudeSide(bodyShape(p, [[1.85, 0.45], [1.9, 0.75], [1.0, 0.98], [-1.75, 1.02], [-1.85, 0.45]], 0.25), p.wid, 0.1), c);
      B.box(1.3, 0.08, 1.7, DARK, 0, 1.06, -0.35);
      B.box(0.9, 0.5, 0.18, 0x30343c, 0, 1.3, -0.85);
      for (const z of [-0.9, 0.5]) { const t = new THREE.TorusGeometry(0.75, 0.06, 6, 16, Math.PI); at(t, 0, 1.05, z, 0, 0, 0, 1, 1.25, 1); B.add(t, DARK); }
      B.add(at(new THREE.CylinderGeometry(0.06, 0.06, 1.45, 6), 0, 1.98, -0.2, 0, Math.PI / 2), DARK);
      for (let k = 0; k < 3; k++) B.sph(0.14, 0xffe680, -0.35 + k * 0.35, 1.98, 0.55, 1, 1, 0.7);
      B.box(1.5, 0.12, 0.12, DARK, 0, 0.6, 1.95);
      lights(B, p, 1.85, 0.75, 0.55, 0.9);
    }, drv: [-0.3, 1.45],
  },
  police: {
    name: 'Police Car', paint: 5, speed: 1.0,
    p: { len: 4.5, wid: 2.0, b: 0.35, axF: 1.45, axR: -1.4, rF: 0.44, rR: 0.44 }, tw: 0.86, ww: 0.4, rim: CHROME, bar: true,
    build(B, G, c, p) {
      B.add(extrudeSide(bodyShape(p, [[2.25, 0.35], [2.3, 0.72], [1.4, 0.9], [0.75, 0.95], [-1.45, 1.0], [-2.25, 1.0], [-2.28, 0.35]], 0.25), p.wid, 0.1), c);
      G.add(extrudeSide(profile([[-1.5, 0.95], [-0.95, 1.6], [0.25, 1.6], [0.85, 0.92]], 0.18), p.wid * 0.78, 0.05), 0xffffff);
      B.add(extrudeSide(profile([[-1.15, 1.5], [-0.9, 1.66], [0.15, 1.66], [0.4, 1.5]], 0.1), p.wid * 0.78, 0.03), 0xffffff);
      for (const s of [-1, 1]) { B.box(0.05, 0.42, 2.0, 0xffffff, s * 1.08, 0.66, -0.15); }
      B.box(1.4, 0.12, 0.5, DARK, 0, 1.74, -0.35);
      B.box(2.1, 0.22, 0.22, DARK, 0, 0.45, 2.3); B.box(2.1, 0.22, 0.22, DARK, 0, 0.45, -2.3);
      lights(B, p, 2.22, 0.65, 0.66, 0.8);
    }, drv: [-0.35, 1.18], mir: [0.75, 1.0], doors: [0.75, -0.2, -1.2], doorH: [0.4, 0.95],
  },
  fire: { th: 0.03, tp: 0.04, cr: 0.02,
    name: 'Fire Truck', paint: 0, speed: 0.93,
    p: { len: 6.2, wid: 2.2, b: 0.45, axF: 2.0, axR: -1.8, rF: 0.55, rR: 0.55 }, tw: 0.95, ww: 0.48, rim: CHROME, bar: true, honk: 'siren',
    build(B, G, c, p) {
      B.add(extrudeSide(bodyShape(p, [[3.1, 0.45], [3.18, 1.3], [2.95, 1.45], [1.0, 1.5], [1.0, 2.35], [-3.1, 2.35], [-3.12, 0.45]], 0.18), p.wid, 0.1), c);
      G.add(extrudeSide(profile([[1.1, 1.4], [1.15, 2.3], [2.35, 2.3], [2.95, 1.45]], 0.15), p.wid * 0.84, 0.05), 0xffffff);
      B.add(extrudeSide(profile([[1.08, 2.22], [1.12, 2.45], [2.3, 2.45], [2.45, 2.22]], 0.08), p.wid * 0.84, 0.03), c);
      for (const s of [-1, 1]) {
        B.box(0.05, 0.16, 6.0, 0xffffff, s * 1.13, 1.0, 0); B.box(0.05, 0.08, 6.0, 0xffd21a, s * 1.13, 1.15, 0);
        for (let k = 0; k < 4; k++) B.box(0.05, 0.9, 0.9, CHROME, s * 1.13, 1.75, -2.6 + k * 1.0);
        B.box(0.1, 0.12, 4.6, CHROME, s * 0.55, 2.62, -0.8);
      }
      for (let k = 0; k < 10; k++) B.box(1.1, 0.07, 0.07, CHROME, 0, 2.62, -3.0 + k * 0.48);
      for (const z of [-2.6, 1.3]) B.box(0.2, 0.3, 0.2, CHROME, 0, 2.45, z);
      B.add(at(new THREE.CylinderGeometry(0.45, 0.45, 0.6, 14), 0, 1.6, -3.2, 0, Math.PI / 2), 0xffd21a);
      B.box(2.3, 0.28, 0.25, CHROME, 0, 0.55, 3.2);
      lights(B, p, 3.1, 0.85, 0.75, 1.0);
    }, drv: [1.95, 1.95], mir: [2.9, 1.6], barPos: [0, 2.52, 1.75],
  },
  icecream: { th: 0.03, tp: 0.04, cr: 0.02,
    name: 'Ice Cream Van', paint: 8, base: 0x9ff0d8, speed: 0.92, honk: 'jingle',
    p: { len: 4.8, wid: 2.1, b: 0.4, axF: 1.6, axR: -1.5, rF: 0.46, rR: 0.46 }, tw: 0.9, ww: 0.42, rim: 0xff7ab8,
    build(B, G, c, p) {
      B.add(extrudeSide(bodyShape(p, [[2.4, 0.4], [2.45, 1.0], [2.15, 1.12], [1.45, 1.15], [1.4, 2.5], [-2.35, 2.55], [-2.4, 0.4]], 0.22), p.wid, 0.1), c);
      G.add(extrudeSide(profile([[1.3, 1.1], [1.35, 2.35], [1.6, 2.35], [2.25, 1.1]], 0.12), p.wid * 0.86, 0.05), 0xffffff);
      for (const s of [-1, 1]) { B.box(0.05, 0.3, 4.6, 0xff7ab8, s * 1.11, 0.7, 0); }
      B.box(0.05, 0.9, 1.6, 0x3a2b2b, -1.11, 1.7, -0.6);
      for (let k = 0; k < 5; k++) B.add(at(new THREE.BoxGeometry(0.7, 0.06, 0.34), -1.35, 2.3, -1.25 + k * 0.33, 0, 0, 0.35), k % 2 ? 0xffffff : 0xff7ab8);
      B.add(at(new THREE.ConeGeometry(0.42, 1.1, 12), 0, 3.0, -0.6, 0, Math.PI), 0xe0a458);
      B.sph(0.5, 0xffb3d1, 0, 3.6, -0.6); B.sph(0.4, 0xfff3c4, 0, 4.05, -0.6); B.sph(0.12, 0xe0233b, 0, 4.5, -0.6);
      B.box(2.2, 0.24, 0.24, CHROME, 0, 0.5, 2.42); B.box(2.2, 0.24, 0.24, CHROME, 0, 0.5, -2.42);
      lights(B, p, 2.4, 0.75, 0.7, 1.1);
    }, drv: [1.55, 1.62], mir: [2.1, 1.3], doors: [1.3], doorH: [0.45, 2.3],
  },
  bubble: {
    name: 'Bubble Car', paint: 4, base: 0x26c6b5, speed: 0.98,
    p: { len: 3.6, wid: 1.85, b: 0.32, axF: 1.15, axR: -1.15, rF: 0.42, rR: 0.42 }, tw: 0.82, ww: 0.36, rim: 0xffffff,
    build(B, G, c, p) {
      B.add(extrudeSide(bodyShape(p, [[1.8, 0.32], [1.88, 0.65], [1.3, 0.85], [0.6, 0.98], [-0.6, 1.02], [-1.6, 0.85], [-1.82, 0.32]], 0.6), p.wid, 0.12), c);
      G.add(extrudeSide(profile([[-0.95, 0.93], [-0.55, 1.52], [0.25, 1.52], [0.8, 0.9]], 0.4), p.wid * 0.74, 0.06), 0xffffff);
      B.add(extrudeSide(profile([[-0.7, 1.44], [-0.45, 1.6], [0.1, 1.6], [0.4, 1.44]], 0.18), p.wid * 0.72, 0.03), c);
      for (const s of [-1, 1]) for (const z of [p.axF, p.axR]) B.sph(0.6, c, s * 0.82, 0.62, z, 0.6, 0.6, 1.05, 2);
      for (const s of [-1, 1]) { B.sph(0.2, LITE, s * 0.75, 0.78, 1.55, 1, 1, 0.8); B.sph(0.12, TAIL, s * 0.7, 0.75, -1.75, 1, 1, 0.6); }
      B.box(1.7, 0.16, 0.2, CHROME, 0, 0.42, 1.86); B.box(1.7, 0.16, 0.2, CHROME, 0, 0.42, -1.86);
    }, drv: [-0.1, 1.08], mir: [0.72, 0.98], doors: [0.75, -0.75], doorH: [0.38, 0.95],
  },
  jeep: {
    name: 'Jungle Jeep', paint: 3, base: 0x58b947, speed: 1.0,
    p: { len: 4.0, wid: 2.0, b: 0.6, axF: 1.35, axR: -1.3, rF: 0.58, rR: 0.58 }, tw: 0.98, ww: 0.5, rim: 0xd7dde5, chunky: true,
    build(B, G, c, p) {
      B.add(extrudeSide(bodyShape(p, [[2.0, 0.6], [2.05, 1.25], [0.8, 1.32], [-1.95, 1.36], [-2.0, 0.6]], 0.12), p.wid, 0.08), c);
      B.box(1.6, 0.06, 1.9, DARK, 0, 1.38, -0.75);
      G.box(1.7, 0.6, 0.05, 0xffffff, 0, 1.68, 0.62);
      B.box(1.8, 0.07, 0.08, DARK, 0, 1.99, 0.62); B.box(0.07, 0.68, 0.08, DARK, -0.88, 1.66, 0.62); B.box(0.07, 0.68, 0.08, DARK, 0.88, 1.66, 0.62);
      const t = new THREE.TorusGeometry(0.85, 0.07, 6, 16, Math.PI); at(t, 0, 1.35, -1.0, 0, 0, 0, 1, 0.9, 1); B.add(t, DARK);
      B.box(1.2, 0.26, 0.1, DARK, 0, 0.95, 2.03);
      for (let k = 0; k < 5; k++) B.box(0.06, 0.24, 0.05, 0x111111, -0.4 + k * 0.2, 0.95, 2.08);
      for (const s of [-1, 1]) B.box(0.5, 0.1, 3.2, DARK, s * 1.05, 0.62, 0);
      lights(B, p, 2.04, 1.0, 0.68, 1.05);
    }, drv: [-0.35, 1.72], spare: true,
  },
  bus: { th: 0.03, tp: 0.04, cr: 0.02,
    name: 'School Bus', paint: 2, base: 0xffc21a, speed: 0.88, honk: 'bus',
    p: { len: 7.4, wid: 2.3, b: 0.45, axF: 2.5, axR: -2.3, rF: 0.55, rR: 0.55 }, tw: 0.98, ww: 0.5, rim: CHROME,
    build(B, G, c, p) {
      B.add(extrudeSide(bodyShape(p, [[3.7, 0.45], [3.78, 1.3], [3.6, 2.75], [-3.7, 2.8], [-3.72, 0.45]], 0.3), p.wid, 0.1), c);
      for (const s of [-1, 1]) {
        for (let k = 0; k < 5; k++) { B.box(0.04, 0.8, 1.05, 0x1a1f28, s * 1.155, 2.02, -2.8 + k * 1.25); G.box(0.05, 0.75, 1.0, 0xffffff, s * 1.17, 2.02, -2.8 + k * 1.25); }
        B.box(0.05, 0.07, 7.2, 0x1b1b1b, s * 1.17, 1.45, 0); B.box(0.05, 0.07, 7.2, 0x1b1b1b, s * 1.17, 1.15, 0);
      }
      G.box(2.0, 0.9, 0.05, 0xffffff, 0, 2.05, 3.66);
      B.box(0.05, 0.6, 0.6, 0xe03131, -1.2, 1.8, 2.6);
      B.box(2.3, 0.28, 0.25, DARK, 0, 0.55, 3.75); B.box(2.3, 0.28, 0.25, DARK, 0, 0.55, -3.75);
      for (const s of [-1, 1]) { B.sph(0.13, 0xff9f1c, s * 0.9, 2.65, 3.6); B.sph(0.13, 0xff2d2d, s * 0.9, 2.65, -3.72); }
      lights(B, p, 3.75, 0.85, 0.8, 1.0);
    }, drv: [2.85, 1.95], mir: [3.7, 2.2],
  },
  // traffic-only
  taxi: {
    name: 'Taxi', paint: 2, base: 0xffcf2b, speed: 1, traffic: true,
    p: { len: 4.4, wid: 1.95, b: 0.35, axF: 1.4, axR: -1.35, rF: 0.42, rR: 0.42 }, tw: 0.84, ww: 0.38, rim: CHROME,
    build(B, G, c, p) {
      MODELS.sedan.build(B, G, c, p);
      for (let k = 0; k < 8; k++) for (const s of [-1, 1]) B.box(0.05, 0.12, 0.25, k % 2 ? 0x111111 : 0xffffff, s * 1.06, 0.72, -1.0 + k * 0.25);
      B.box(0.7, 0.28, 0.35, 0xffffff, 0, 1.78, -0.4);
    }, drv: [-0.3, 1.15], mir: [0.72, 1.0], doors: [0.72, -0.25, -1.2], doorH: [0.4, 0.95],
  },
  sedan: {
    name: 'Car', paint: 4, speed: 1, traffic: true,
    p: { len: 4.4, wid: 1.95, b: 0.35, axF: 1.4, axR: -1.35, rF: 0.42, rR: 0.42 }, tw: 0.84, ww: 0.38, rim: CHROME,
    build(B, G, c, p) {
      B.add(extrudeSide(bodyShape(p, [[2.2, 0.35], [2.25, 0.72], [1.35, 0.88], [0.7, 0.95], [-1.35, 1.0], [-2.2, 0.98], [-2.22, 0.35]], 0.3), p.wid, 0.1), c);
      G.add(extrudeSide(profile([[-1.45, 0.95], [-0.95, 1.58], [0.25, 1.58], [0.8, 0.92]], 0.22), p.wid * 0.78, 0.05), 0xffffff);
      B.add(extrudeSide(profile([[-1.12, 1.48], [-0.9, 1.64], [0.15, 1.64], [0.4, 1.48]], 0.1), p.wid * 0.78, 0.03), c);
      B.box(2.0, 0.2, 0.2, CHROME, 0, 0.45, 2.24); B.box(2.0, 0.2, 0.2, CHROME, 0, 0.45, -2.24);
      lights(B, p, 2.18, 0.66, 0.64, 0.8);
    }, drv: [-0.3, 1.15], mir: [0.72, 1.0], doors: [0.72, -0.25, -1.2], doorH: [0.4, 0.95],
  },
};
export const PLAYABLE = ['racer', 'monster', 'buggy', 'police', 'fire', 'icecream', 'bubble', 'jeep', 'bus'];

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
  if (opt.driver) addDriver(B, opt.driver, 0, M.drv[1], M.drv[0], opt.xmas, opt.shirt);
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
