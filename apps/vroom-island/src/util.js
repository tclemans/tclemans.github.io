import * as THREE from 'three';
export { THREE };

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _c = new THREE.Color();

// Give a geometry one flat colour (stored as a vertex colour) and keep only position/normal/color.
export function paint(g, hex) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  _c.set(hex);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

// Move/rotate/scale a geometry in place.
export function at(g, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
  _m.compose(_p, _q, _s); g.applyMatrix4(_m); return g;
}

export function merge(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    P.set(g.attributes.position.array, o); N.set(g.attributes.normal.array, o); C.set(g.attributes.color.array, o);
    o += g.attributes.position.count * 3;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

// A bucket of coloured pieces that becomes one mesh.
export class Bucket {
  constructor() { this.list = []; }
  add(g, hex) { this.list.push(paint(g, hex)); return this; }
  box(w, h, d, hex, x, y, z, ry = 0) { return this.add(at(new THREE.BoxGeometry(w, h, d), x, y, z, ry), hex); }
  cyl(rt, rb, h, hex, x, y, z, seg = 10) { return this.add(at(new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z), hex); }
  sph(r, hex, x, y, z, sx = 1, sy = 1, sz = 1, det = 1) { return this.add(at(new THREE.IcosahedronGeometry(r, det), x, y, z, 0, 0, 0, sx, sy, sz), hex); }
  mesh(mat) { const m = new THREE.Mesh(merge(this.list), mat); this.list = []; return m; }
  // Split into spatial chunks so the camera and the shadow pass can skip far-away pieces.
  chunks(mat, size = 70, cast = true, recv = true) {
    const groups = new Map(), grp = new THREE.Group();
    for (const g of this.list) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      const c = g.boundingSphere.center, k = Math.floor(c.x / size) + ',' + Math.floor(c.z / size);
      if (!groups.has(k)) groups.set(k, []); groups.get(k).push(g);
    }
    for (const list of groups.values()) { const m = new THREE.Mesh(merge(list), mat); m.castShadow = cast; m.receiveShadow = recv; grp.add(m); }
    this.list = []; return grp;
  }
}

export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[(Math.random() * a.length) | 0];
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export function wrapA(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

// Seeded random so the world looks the same every visit.
let seed = 12345;
export function srand(s) { seed = s; }
export function sr(a = 0, b = 1) { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); }
export const spick = a => a[(sr() * a.length) | 0];

// Rounded polygon path: from the shape's current point through pts (pts[0] is the current point).
export function roundedPath(s, pts, r) {
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1];
    const d1 = Math.hypot(px - cx, py - cy), d2 = Math.hypot(nx - cx, ny - cy);
    const rr = Math.min(r, d1 / 2, d2 / 2);
    s.lineTo(cx + (px - cx) / d1 * rr, cy + (py - cy) / d1 * rr);
    s.quadraticCurveTo(cx, cy, cx + (nx - cx) / d2 * rr, cy + (ny - cy) / d2 * rr);
  }
  const l = pts[pts.length - 1]; s.lineTo(l[0], l[1]);
}

// Extrude a side profile (x = along the car, y = up) across width w, centred.
export function extrudeSide(shape, w, bev = 0.08, segs = 3, curve = 10) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, w - bev * 2), bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: segs, curveSegments: curve });
  g.rotateY(-Math.PI / 2);
  g.translate((w - bev * 2) / 2, 0, 0);
  return g;
}

export function starShape(R = 1, r = 0.45, n = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const a = Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r : R;
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  s.closePath(); return s;
}
