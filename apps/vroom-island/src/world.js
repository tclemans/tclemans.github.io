import { THREE, Bucket, at, paint, merge, sr, srand, spick, extrudeSide, starShape, clamp } from './util.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- Layout ----------
export const EDGE = 258;          // island edge (superellipse radius) where the beach starts dipping
export const LIMIT = 266;         // soft wall
export const WATER_Y = -0.8;
export const LINES = [-210, -140, -70, 0];   // town road grid
export const ROAD_W = 12;
export const TRACK = { cx: 140, cz: -125, L: 60, R: 48, W: 17 };

export const hills = [
  { x: -150, z: 150, h: 20, r: 40 },
  { x: -215, z: 85, h: 7, r: 26 },
  { x: -95, z: 215, h: 8, r: 26 },
  { x: -205, z: 215, h: 6, r: 22 },
  { x: 30, z: -200, h: 6, r: 22 },
];
export const pond = { x: -70, z: 125, r: 26, d: 1.6 };

export const ramps = [
  // town
  { x: -52, z: 2.5, yaw: Math.PI / 2, len: 7, w: 7, h: 1.7, col: 0xff8a1f },
  { x: -137.5, z: -40, yaw: Math.PI, len: 7, w: 7, h: 1.7, col: 0x2fb5ff },
  { x: -90, z: -142.5, yaw: -Math.PI / 2, len: 7, w: 7, h: 1.7, col: 0xff4f9a },
  // jump deck (a block-sized platform you can drive off)
  { x: -175, z: -201, yaw: 0, len: 16, w: 18, h: 6, top: 28, col: 0xffc21a, deck: true },
  // stunt park line A
  { x: 70, z: 70, yaw: 0, len: 7, w: 8, h: 2, col: 0xff8a1f },
  { x: 70, z: 112, yaw: 0, len: 8, w: 8, h: 2.6, col: 0xff4f9a },
  { x: 70, z: 155, yaw: 0, len: 8, w: 9, h: 3, top: 8, down: 8, col: 0x2fb5ff },
  // line B: mega jump over the pool
  { x: 110, z: 85, yaw: 0, len: 14, w: 10, h: 6, col: 0xff3b3b, mega: true },
  { x: 110, z: 172, yaw: Math.PI, len: 16, w: 12, h: 5, col: 0xffc21a },
  // track jump
  { x: 188, z: -150, yaw: 0, len: 6, w: 14, h: 1.2, top: 3, down: 6, col: 0xffffff },
];
export const whoops = { x0: 142, x1: 158, z0: 66, z1: 204, a: 1.1, wl: 12 };
export const bouncePads = [80, 110, 140, 170].map(z => ({ x: 190, z, r: 3.4 }));
bouncePads.push({ x: -30, z: 60, r: 3.4 }, { x: 30, z: -110, r: 3.4 });
export const boostPads = [
  { x: 110, z: 52, yaw: 0 }, { x: 110, z: 68, yaw: 0 },
  { x: 35, z: 0, yaw: Math.PI / 2 }, { x: 0, z: 110, yaw: 0 },
  { x: 188, z: -172, yaw: 0 }, { x: 92, z: -150, yaw: Math.PI },
];
// ---------- Farm, railway, soccer field and bowling lane ----------
export const farm = { x0: -130, x1: -75, z0: 24, z1: 75, bx: -102, bz: 62, bw: 14, bd: 18 };
export const soccer = { x0: 14, x1: 56, z0: 13, z1: 39, gz0: 20, gz1: 32 };
export const lane = { x0: 134, x1: 206, z: 25, w: 13, pins: 188 };
// the railway is a closed loop around the farm and the pond
export const railPts = [];
{
  const c = new THREE.CatmullRomCurve3([[-125, 17], [-60, 17], [-24, 21], [-14, 45], [-14, 120], [-22, 156], [-50, 168], [-82, 162], [-101, 141], [-119, 108], [-136, 75], [-140, 36]].map(q => new THREE.Vector3(q[0], 0, q[1])), true);
  const n = 380; for (const q of c.getSpacedPoints(n).slice(0, n)) railPts.push([q.x, q.z]);
  railPts.len = c.getLength(); railPts.step = railPts.len / n;
}
export function railAt(s) { // [x, z, yaw] at a distance along the rails
  const n = railPts.length, u = ((s / railPts.step) % n + n) % n, i = Math.floor(u), t = u - i, a = railPts[i], b = railPts[(i + 1) % n];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[0] - a[0], b[1] - a[1])];
}
function keepClear(x, z) { // no trees or flowers on the farm or the rails
  if (x > farm.x0 - 3 && x < farm.x1 + 3 && z > farm.z0 - 3 && z < farm.z1 + 6) return true;
  for (let i = 0; i < railPts.length; i += 2) if (Math.abs(railPts[i][0] - x) < 5 && Math.abs(railPts[i][1] - z) < 5) return true;
  return false;
}

export const pool = { x0: 103, x1: 117, z0: 108, z1: 150 };

// ---------- Height ----------
function rampLocal(r, x, z) {
  const dx = Math.sin(r.yaw), dz = Math.cos(r.yaw);
  const px = x - r.x, pz = z - r.z;
  return [px * dx + pz * dz, px * dz - pz * dx];
}
function rampH(r, u) {
  const top = r.top || 0, down = r.down || 0;
  if (u < 0) return -1;
  if (u < r.len) return r.h * Math.pow(u / r.len, r.mega ? 1.5 : 1.3);
  if (u < r.len + top) return r.h;
  if (down && u < r.len + top + down) { const t = (u - r.len - top) / down; return r.h * (1 - t * t * (3 - 2 * t)); }
  return -1;
}
export function islandR(x, z) { return Math.pow(x ** 4 + z ** 4, 0.25); }
export function terrainH(x, z) {
  let h = 0;
  for (const k of hills) { const d2 = (x - k.x) ** 2 + (z - k.z) ** 2; if (d2 < k.r * k.r * 9) h += k.h * Math.exp(-d2 / (k.r * k.r)); }
  const pd = Math.hypot(x - pond.x, z - pond.z);
  if (pd < pond.r) { const t = 1 - pd / pond.r; h -= pond.d * Math.min(1, t * 2.2) ** 1.5; }
  const r = islandR(x, z);
  if (r > EDGE) h -= Math.min(5, (r - EDGE) * 0.09);
  return h;
}
export function groundAt(x, z) {
  let h = terrainH(x, z);
  for (const r of ramps) {
    const [u, v] = rampLocal(r, x, z);
    if (Math.abs(v) <= r.w / 2) { const rh = rampH(r, u); if (rh > h) h = rh; }
  }
  const w = whoops;
  if (x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1) {
    const ex = Math.min(1, (x - w.x0) / 2, (w.x1 - x) / 2);
    h += w.a * ex * (0.5 - 0.5 * Math.cos((z - w.z0) / w.wl * Math.PI * 2));
  }
  return h;
}

// ---------- Collision store ----------
const CELL = 16, grid = new Map();
export const solids = [];
function cellKey(i, j) { return i * 10000 + j; }
function addSolid(s) {
  solids.push(s);
  const i0 = Math.floor(s.x0 / CELL), i1 = Math.floor(s.x1 / CELL), j0 = Math.floor(s.z0 / CELL), j1 = Math.floor(s.z1 / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = cellKey(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); }
}
export function box(x0, x1, z0, z1, top = 99) { addSolid({ x0, x1, z0, z1, top, box: true }); }
export function circle(x, z, r, top = 99) { addSolid({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, cx: x, cz: z, r, top }); }
export function near(x, z) { return grid.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) || EMPTY; }
const EMPTY = [];
export function surfaceAt(x, z) {
  const pd = Math.hypot(x - pond.x, z - pond.z);
  if (pd < pond.r * 0.8) return 'water';
  if (x > pool.x0 && x < pool.x1 && z > pool.z0 && z < pool.z1) return 'pool';
  const r = islandR(x, z);
  if (r > EDGE - 14) return 'sand';
  if (onRoad(x, z)) return 'road';
  return 'grass';
}
export function onRoad(x, z) {
  for (const l of LINES) {
    if (Math.abs(x - l) < ROAD_W / 2 && z > -216 && z < 6) return true;
    if (Math.abs(z - l) < ROAD_W / 2 && x > -216 && x < 6) return true;
  }
  if (Math.abs(z) < 6 && x > 0 && x < 245) return true;
  if (Math.abs(x) < 6 && z > 0 && z < 245) return true;
  return false;
}

// ---------- Collectible spots ----------
export const spots = { stars: [], balloons: [], boxes: [], golden: [], rings: [], houses: [], lamps: [], busStops: [], school: null, signs: [] };

function starLine(x0, z0, x1, z1, n, y = 1.2) {
  for (let i = 0; i < n; i++) { const t = n === 1 ? 0.5 : i / (n - 1); spots.stars.push([x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t]); }
}
function starArc(r, speed, n = 7) {
  // follow a launch from the ramp lip
  const dx = Math.sin(r.yaw), dz = Math.cos(r.yaw);
  const slope = (r.mega ? 1.5 : 1.3) * r.h / r.len, vy = speed * slope;
  const lx = r.x + dx * (r.len + (r.top || 0)), lz = r.z + dz * (r.len + (r.top || 0));
  for (let i = 1; i <= n; i++) {
    const t = i * 0.16;
    spots.stars.push([lx + dx * speed * t, r.h + vy * t - 15 * t * t + 1.2, lz + dz * speed * t]);
  }
}

function layoutSpots() {
  // along every town road segment
  for (const a of LINES) for (let k = 0; k < 3; k++) {
    const b0 = LINES[k], b1 = LINES[k + 1];
    starLine(a, b0 + 18, a, b1 - 18, 5);
    starLine(b0 + 18, a, b1 - 18, a, 5);
  }
  starLine(20, 0, 230, 0, 22);
  starLine(0, 20, 0, 235, 22);
  // ramp arcs
  starArc(ramps[0], 22); starArc(ramps[1], 22); starArc(ramps[2], 22);
  starArc(ramps[4], 22); starArc(ramps[5], 22, 8); starArc(ramps[7], 26, 9);
  // ring around the fountain
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; spots.stars.push([-105 + Math.cos(a) * 15, 1.2, -105 + Math.sin(a) * 15]); }
  // spiral up lookout hill
  for (let i = 0; i < 16; i++) { const a = i * 0.55, rr = 34 - i * 1.9; const x = -150 + Math.cos(a) * rr, z = 150 + Math.sin(a) * rr; spots.stars.push([x, terrainH(x, z) + 1.3, z]); }
  // bounce pad towers
  for (const p of bouncePads.slice(0, 4)) for (let k = 0; k < 3; k++) spots.stars.push([p.x, 4 + k * 3, p.z]);
  // whoops
  starLine(150, 72, 150, 198, 14, 2.4);
  // deck top
  starLine(-175, -183, -175, -160, 5, 7.2);
  // track (filled later by race module through trackPts)
  // beach loop
  for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; const c = Math.cos(a), s = Math.sin(a); const k = 248 / Math.pow(c ** 4 + s ** 4, 0.25); const x = c * k, z = s * k; if (onRoad(x, z)) continue; spots.stars.push([x, terrainH(x, z) + 1.2, z]); }

  spots.balloons.push(
    [-105, 7, -105], [-90, 5, -120], [-120, 6, -90], [-35, 4, -105], [-175, 5, -105], [-105, 5, -35],
    [70, 6, 84], [70, 7, 128], [110, 12, 112], [110, 9, 140], [150, 5, 100], [150, 5, 170], [190, 13, 95], [190, 13, 155],
    [-150, 26, 150], [-70, 3, 125], [-60, 4, 110], [-200, 11, 85], [-95, 12, 215],
    [140, 4, -125], [140, 5, -150], [140, 5, -100], [30, 12, -200], [0, 4, 200], [120, 4, 0], [210, 4, 0],
    [-175, 11, -170], [-45, 5, 3], [-140, 5, -48], [-100, 5, -142]
  );
  spots.boxes.push(
    [-70, 1.2, -105], [-140, 1.2, -70], [0, 1.2, -140], [-210, 1.2, -140], [-70, 1.2, -210],
    [60, 1.2, 0], [0, 1.2, 60], [130, 1.2, 40], [170, 1.2, 210 - 15], [92, 1.2, -30], [-120, 1.2, 100], [-200, 1.2, 160], [60, 1.2, -100], [230, 1.2, -60]
  );
  spots.golden.push(
    { p: [-150, terrainH(-150, 150) + 2.6, 150], name: 'Lookout Hill' },
    { p: [110, 15, 133], name: 'Mega Jump' },
    { p: [190, 10.5, 170], name: 'Bounce Tower' },
    { p: [-70, 0.4, 125], name: 'Splash Pond' },
    { p: [0, 1.8, 250], name: 'Lighthouse' },
    { p: [-175, 8.2, -168], name: 'Jump Deck' },
    { p: [-35, 1.6, -22], name: 'Bubble Car Wash' },
    { p: [188, 3.4, -141], name: 'Race Track Jump' },
    { p: [farm.bx, 1.8, farm.bz], name: 'Big Red Barn' },
    { p: [lane.x1 + 9, 1.8, lane.z], name: 'Bowling Alley' },
  );
  spots.rings.push(
    { p: [110, 10, 114], yaw: 0, r: 4.2 },
    { p: [70, 4.2, 125], yaw: 0, r: 3.6 },
    { p: [190, 9.5, 125], yaw: 0, r: 3.8 },
    { p: [-52 + 15, 3.4, 2.5], yaw: Math.PI / 2, r: 3.6 },
  );
}

// ---------- Building helpers ----------
const W = new Bucket();   // world, vertex coloured lambert
const P = new Bucket();   // little lights: lamp heads, fairy lights (glow at night)
const WIN = new Bucket(); // window glass (reflective by day, lit at night)
const LEAF = new Bucket(); // tree leaves and needles (leafy shader)
let XMAS = false;
const ROOF = [0xe2574c, 0x4f7cff, 0x6c5b7b, 0x2a9d8f, 0xf28f3b, 0xc0504d];
const WALL = [0xfff1d6, 0xffd6e0, 0xd6f0ff, 0xe6ffd6, 0xfff7a8, 0xffe0c2, 0xe8dcff];
const LIGHTS = [0xff3b3b, 0x3bd16f, 0xffd21a, 0x3b8bff, 0xff7af0];

function windowsOnBox(cx, cz, w, d, y0, h, floors, cols, ry, col = 0x9fdcff) {
  const fh = h / floors;
  for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
    const y = y0 + fh * (f + 0.55);
    const ox = -w / 2 + (c + 0.5) * w / cols, oz = -d / 2 + (c + 0.5) * d / cols;
    const ww = Math.min(1.6, w / cols * 0.55), wd = Math.min(1.6, d / cols * 0.55);
    // front/back along z faces
    for (const s of [-1, 1]) {
      const g1 = at(new THREE.BoxGeometry(ww, fh * 0.5, 0.12), ox, y, s * (d / 2 + 0.03));
      const g2 = at(new THREE.BoxGeometry(0.12, fh * 0.5, wd), s * (w / 2 + 0.03), y, oz);
      WIN.add(at(g1, cx, 0, cz, ry), col); WIN.add(at(g2, cx, 0, cz, ry), col);
      W.add(at(at(new THREE.BoxGeometry(ww + 0.3, fh * 0.5 + 0.3, 0.08), ox, y, s * (d / 2 + 0.01)), cx, 0, cz, ry), 0xeeeeee);
      W.add(at(at(new THREE.BoxGeometry(0.08, fh * 0.5 + 0.3, wd + 0.3), s * (w / 2 + 0.01), y, oz), cx, 0, cz, ry), 0xeeeeee);
      W.add(at(at(new THREE.BoxGeometry(ww + 0.4, 0.12, 0.3), ox, y - fh * 0.25 - 0.18, s * (d / 2 + 0.1)), cx, 0, cz, ry), 0xdddddd);
      W.add(at(at(new THREE.BoxGeometry(0.3, 0.12, wd + 0.4), s * (w / 2 + 0.1), y - fh * 0.25 - 0.18, oz), cx, 0, cz, ry), 0xdddddd);
    }
  }
}
function lightString(x0, z0, x1, z1, y) {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.3));
  for (let i = 0; i <= n; i++) { const t = i / n; P.sph(0.16, LIGHTS[i % 5], x0 + (x1 - x0) * t, y - Math.sin(t * Math.PI * n) * 0.05, z0 + (z1 - z0) * t, 1, 1, 1, 0); }
}
function gableRoof(cx, cz, w, d, y, rh, col, ry) {
  const s = new THREE.Shape(); s.moveTo(-w / 2 - 0.6, 0); s.lineTo(0, rh); s.lineTo(w / 2 + 0.6, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d + 1.2, bevelEnabled: false });
  g.translate(0, 0, -(d + 1.2) / 2);
  W.add(at(g, cx, y, cz, ry), XMAS ? 0xf4f8ff : col);
  if (XMAS) {
    const c = Math.cos(ry), sn = Math.sin(ry);
    const ex = (dx, dz) => [cx + dx * c + dz * sn, cz - dx * sn + dz * c];
    for (const sx of [-1, 1]) { const a = ex(sx * (w / 2 + 0.5), -d / 2 - 0.5), b = ex(sx * (w / 2 + 0.5), d / 2 + 0.5); lightString(a[0], a[1], b[0], b[1], y - 0.1); }
  }
}
function house(cx, cz, w, d, ry = 0) {
  const h = sr(4.5, 6.5), wall = spick(WALL), roof = spick(ROOF), rh = sr(2.6, 3.6);
  const c = Math.cos(ry), s = Math.sin(ry), fx = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
  const L = (bw, bh, bd, col, lx, y, lz, B = W) => { const p = fx(lx, lz); B.box(bw, bh, bd, col, p[0], y, p[1], ry); };
  const TRIM = 0xffffff, SH = spick([0x2a6f97, 0x3b7d4f, 0x7a3b3b, 0x4a4e69]);
  W.box(w, h, d, wall, cx, h / 2, cz, ry);
  L(w + 0.24, 0.55, d + 0.24, 0x8f8a82, 0, 0.27, 0);                       // stone plinth
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) L(0.24, h, 0.24, TRIM, sx * w / 2, h / 2, sz * d / 2); // corner boards
  L(w + 0.1, 0.2, d + 0.1, TRIM, 0, h - 0.1, 0);                          // frieze under the eaves
  gableRoof(cx, cz, w, d, h, rh, roof, ry);
  for (const sx of [-1, 1]) { L(0.22, 0.2, d + 1.3, 0xe4e6ea, sx * (w / 2 + 0.66), h - 0.02, 0); L(0.12, h, 0.12, 0xe4e6ea, sx * (w / 2 + 0.66), h / 2, d / 2 + 0.6); } // gutters, downpipes
  // windows with frames, cross bars, sills and shutters (front, back and sides)
  const win = (lx, lz, y, ww, wh, side) => {
    const n = side ? [1, 0] : [0, 1], o = 0.08;
    const P = (dx, dz) => [lx + (side ? dz : dx), lz + (side ? dx : dz)];
    const bw = side ? 0.12 : ww, bd = side ? ww : 0.12;
    { const [x, z] = P(0, 0); const p = fx(x, z); WIN.box(side ? 0.14 : ww, wh, side ? ww : 0.14, 0x9fdcff, p[0], y, p[1], ry); }
    for (const [dx, dy, fw, fh] of [[0, wh / 2, ww + 0.24, 0.14], [0, -wh / 2, ww + 0.24, 0.14], [-ww / 2, 0, 0.14, wh + 0.2], [ww / 2, 0, 0.14, wh + 0.2], [0, 0, 0.07, wh], [0, 0, ww, 0.07]]) {
      const [x, z] = P(dx, 0); L(side ? 0.16 : fw, fh, side ? fw : 0.16, TRIM, x + n[0] * o * Math.sign(lx || 1), y + dy, z + n[1] * o * Math.sign(lz || 1));
    }
    { const [x, z] = P(0, 0); L(side ? 0.36 : ww + 0.45, 0.12, side ? ww + 0.45 : 0.36, TRIM, x + n[0] * 0.14 * Math.sign(lx || 1), y - wh / 2 - 0.12, z + n[1] * 0.14 * Math.sign(lz || 1)); }
    if (!side) for (const sxx of [-1, 1]) { const [x, z] = P(sxx * (ww / 2 + 0.38), 0); L(0.55, wh + 0.1, 0.08, SH, x, y, z + 0.06 * Math.sign(lz)); for (let k = 0; k < 4; k++) L(0.5, 0.04, 0.1, 0x1c1f26, x, y - wh / 2 + 0.2 + k * (wh - 0.3) / 3, z + 0.08 * Math.sign(lz)); }
    if (!side && !XMAS) { const [x, z] = P(0, 0); L(ww, 0.28, 0.32, 0x8a5a3a, x, y - wh / 2 - 0.35, z + 0.25 * Math.sign(lz)); for (let k = 0; k < 5; k++) { const q = fx(x - ww / 2 + 0.15 + k * (ww - 0.3) / 4, z + 0.3 * Math.sign(lz)); W.sph(0.13, spick([0xff6b8b, 0xffd21a, 0xff8c42, 0xc77dff]), q[0], y - wh / 2 - 0.12, q[1], 1, 1, 1, 0); } }
  };
  const wy = h * 0.58;
  for (const ox of [-w / 3, w / 3]) { win(ox, d / 2 + 0.03, wy, 1.4, 1.5, false); win(ox, -d / 2 - 0.03, wy, 1.4, 1.5, false); }
  for (const sx of [-1, 1]) win(sx * (w / 2 + 0.03), 0, wy, 1.3, 1.4, true);
  // front door with panels, knob, little porch roof on posts and steps
  const doorCol = spick([0x8a4b2a, 0x2a6f97, 0xc0392b, 0x2f6b4f]);
  L(1.8, 2.85, 0.16, TRIM, 0, 1.43, d / 2 + 0.04); L(1.5, 2.6, 0.2, doorCol, 0, 1.3 + 0.25, d / 2 + 0.06);
  for (const [dx, dy] of [[-0.35, 2.2], [0.35, 2.2], [-0.35, 1.1], [0.35, 1.1]]) L(0.5, 0.75, 0.05, doorCol, dx, dy, d / 2 + 0.18);
  L(0.08, 0.08, 0.12, 0xd4af37, 0.55, 1.5, d / 2 + 0.22);
  const ph = 3.35;
  for (const sx of [-1, 1]) L(0.18, ph, 0.18, TRIM, sx * 1.25, ph / 2, d / 2 + 1.55);
  { const s2 = new THREE.Shape(); s2.moveTo(-1.6, 0); s2.lineTo(0, 0.7); s2.lineTo(1.6, 0); s2.closePath(); const g = new THREE.ExtrudeGeometry(s2, { depth: 1.9, bevelEnabled: false }); g.translate(0, 0, -0.1); const p = fx(0, d / 2); W.add(at(g, p[0], ph, p[1], ry), XMAS ? 0xf4f8ff : roof); L(3.3, 0.16, 1.95, TRIM, 0, ph - 0.05, d / 2 + 0.85); }
  L(2.8, 0.25, 1.9, 0xb9b3a8, 0, 0.12, d / 2 + 1.0); L(2.2, 0.25, 0.6, 0xb9b3a8, 0, 0.12, d / 2 + 2.2); L(2.2, 0.12, 0.6, 0xb9b3a8, 0, 0.06, d / 2 + 2.75);
  for (let k = 0; k < 4; k++) L(1.0, 0.06, 0.7, 0xc9c3b8, 0, 0.04, d / 2 + 3.4 + k * 0.85); // stepping stones
  // shrubs and a mailbox
  for (const sx of [-1, 1]) { const q = fx(sx * (w / 2 - 0.9), d / 2 + 0.9); clump(0.75, XMAS ? 0x4f9a5e : 0x3f9e45, q[0], 0.55, q[1], 0, 1.3, sx * 13 + cx); }
  { const q = fx(w / 2 - 0.3, d / 2 + 6.2); W.cyl(0.06, 0.06, 1.1, 0x5b4636, q[0], 0.55, q[1], 6); L(0.35, 0.3, 0.55, 0x3b5ba5, w / 2 - 0.3, 1.2, d / 2 + 6.2); L(0.05, 0.22, 0.05, 0xe03131, w / 2 - 0.1, 1.35, d / 2 + 6.1); }
  { const o = fx(0, d / 2 + 6); const dp = fx(0, d / 2 + 1); spots.houses.push({ x: cx, z: cz, top: h + 2.5, door: dp, out: o }); }
  L(0.9, 2.5, 0.9, 0xa0522d, w / 2 - 1.2, h + 1.6, -d / 4); L(1.1, 0.2, 1.1, 0x6e6e6e, w / 2 - 1.2, h + 2.9, -d / 4);  // brick chimney with a cap
  box(cx - (Math.abs(c) * w + Math.abs(s) * d) / 2, cx + (Math.abs(c) * w + Math.abs(s) * d) / 2, cz - (Math.abs(s) * w + Math.abs(c) * d) / 2, cz + (Math.abs(s) * w + Math.abs(c) * d) / 2, h + 2);
}
function tower(cx, cz, w, d) {
  const floors = 3 + Math.floor(sr(0, 6)), h = floors * 3.6, col = spick([0xf6c667, 0x8ecae6, 0xffafcc, 0xb8e0d2, 0xffd6a5, 0xcdb4db, 0xa0c4ff]);
  W.box(w, h, d, col, cx, h / 2, cz);
  W.box(w + 0.6, 0.6, d + 0.6, 0xffffff, cx, h + 0.3, cz);
  W.box(w + 0.3, 1.0, d + 0.3, 0x8f8a82, cx, 0.5, cz); // base
  for (let f = 1; f < floors; f++) W.box(w + 0.3, 0.2, d + 0.3, 0xf2efe8, cx, f * 3.6, cz); // floor ledges
  windowsOnBox(cx, cz, w, d, 0.4, h - 0.4, floors, Math.max(2, Math.round(w / 4)), 0);
  // entrance canopy and glass doors on the +z side, rooftop units and railing
  W.box(4.2, 0.25, 2.2, 0x3d4b5c, cx, 3.0, cz + d / 2 + 1.0); for (const sx of [-1, 1]) W.box(0.15, 3.0, 0.15, 0x3d4b5c, cx + sx * 1.9, 1.5, cz + d / 2 + 2.0);
  WIN.box(2.6, 2.4, 0.15, 0x9fdcff, cx, 1.25, cz + d / 2 + 0.06); W.box(0.1, 2.4, 0.2, 0x3d4b5c, cx, 1.25, cz + d / 2 + 0.1);
  for (let k = 0; k < 2 + (w > 14 ? 1 : 0); k++) { const ux = cx - w / 3 + k * w / 3, uz = cz + (k % 2 ? 1 : -1) * d / 5; W.box(1.6, 1.0, 1.2, 0xc9ccd1, ux, h + 1.1, uz); W.cyl(0.4, 0.4, 0.05, 0x6b7078, ux, h + 1.62, uz, 12); }
  for (const sx of [-1, 1]) { W.box(0.06, 0.06, d + 0.4, 0x9aa3ad, cx + sx * (w / 2 + 0.1), h + 1.6, cz); W.box(w + 0.4, 0.06, 0.06, 0x9aa3ad, cx, h + 1.6, cz + sx * (d / 2 + 0.1)); }
  if (sr() < 0.5) { W.cyl(1.4, 1.4, 2.2, 0xd9d9d9, cx + w / 4, h + 1.6, cz - d / 4, 10); W.add(at(new THREE.ConeGeometry(1.6, 1.2, 10), cx + w / 4, h + 3.3, cz - d / 4), 0xe2574c); }
  if (XMAS) { lightString(cx - w / 2, cz + d / 2 + 0.2, cx + w / 2, cz + d / 2 + 0.2, h); lightString(cx - w / 2, cz - d / 2 - 0.2, cx + w / 2, cz - d / 2 - 0.2, h); }
  box(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2);
}
function shop(cx, cz, w, d, ry, signCol) {
  const h = 6, col = spick(WALL);
  W.box(w, h, d, col, cx, h / 2, cz, ry);
  W.box(w + 0.4, 0.8, d + 0.4, 0xffffff, cx, h + 0.4, cz, ry);
  const c = Math.cos(ry), s = Math.sin(ry), fx = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
  // striped awning
  const stripes = Math.round(w / 1.2);
  for (let i = 0; i < stripes; i++) {
    const lx = -w / 2 + (i + 0.5) * w / stripes, p = fx(lx, d / 2 + 1.1);
    W.add(at(new THREE.BoxGeometry(w / stripes, 0.2, 2.4), p[0], 3.6, p[1], ry, -0.35), i % 2 ? 0xffffff : signCol);
  }
  let p = fx(0, d / 2 + 0.06); WIN.box(w * 0.7, 2.2, 0.15, 0x9fdcff, p[0], 1.6, p[1], ry);
  for (const k of [-0.5, -0.35 / 2, 0.35 / 2, 0.5]) { const q = fx(k * w * (Math.abs(k) === 0.5 ? 0.98 : 0.7 / 0.35 * 0.5), d / 2 + 0.12); W.box(0.35, h, 0.3, 0xffffff, q[0], h / 2, q[1], ry); }
  { const q = fx(0, d / 2 + 0.1); W.box(w * 0.72, 0.18, 0.3, 0xffffff, q[0], 2.75, q[1], ry); W.box(w * 0.72, 0.4, 0.25, 0x8f8a82, q[0], 0.2, q[1], ry); }
  for (const sx of [-1, 1]) { const q = fx(sx * (w * 0.35 + 0.9), d / 2 + 1.0); W.box(0.9, 0.6, 0.9, 0x6b7078, q[0], 0.3, q[1], ry); clump(0.55, XMAS ? 0x4f9a5e : 0x3f9e45, q[0], 0.95, q[1], 0.5, 1.5, sx * 7 + cx); }
  { const o = fx(0, d / 2 + 6); spots.houses.push({ x: cx, z: cz, top: h + 1, door: fx(0, d / 2 + 1), out: o, shop: true }); }
  p = fx(0, d / 2 + 0.2); W.box(w * 0.6, 1.3, 0.3, signCol, p[0], 5.0, p[1], ry);
  p = fx(0, d / 2 + 0.37); spots.signs.push({ x: p[0], z: p[1], ry, w: w * 0.6, col: signCol, name: signCol === 0xff7ab8 ? 'ICE CREAM' : ['TOYS', 'BAKERY', 'BOOKS', 'PIZZA'][spots.signs.length % 4] });
  box(cx - (Math.abs(c) * w + Math.abs(s) * d) / 2, cx + (Math.abs(c) * w + Math.abs(s) * d) / 2, cz - (Math.abs(s) * w + Math.abs(c) * d) / 2, cz + (Math.abs(s) * w + Math.abs(c) * d) / 2, h + 1);
}
// Leafy clump: a lumpy smoothed ball, darker underneath and inside, with a little colour variation.
const _lc = new THREE.Color(), _ld = new THREE.Color();
function shadeGeo(g, hex, fn) {
  const pos = g.attributes.position, n = pos.count, col = new Float32Array(n * 3); _lc.set(hex);
  for (let i = 0; i < n; i++) { const k = fn(pos.getX(i), pos.getY(i), pos.getZ(i)); col[i * 3] = _lc.r * k; col[i * 3 + 1] = _lc.g * k; col[i * 3 + 2] = _lc.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
function lumpy(r, det, amt, seed) {
  let g = new THREE.IcosahedronGeometry(r, det); g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, y, z) || 1;
    const d = 1 + amt * (Math.sin(x * 2.1 / r + seed) * Math.sin(y * 2.7 / r + seed * 1.3) * Math.sin(z * 2.3 / r + seed * 0.7) + 0.5 * Math.sin(x * 5.3 / r + y * 4.1 / r + seed * 2.1));
    p.setXYZ(i, x * d, y * d * (y < 0 ? 0.8 : 1), z * d);
  }
  g.computeVertexNormals(); return g.toNonIndexed();
}
function clump(r, hex, x, y, z, ground, top, seed) {
  const g = lumpy(r, r > 1.5 ? 2 : 1, 0.14, seed); g.translate(x, y, z);
  shadeGeo(g, hex, (vx, vy, vz) => { const h = (vy - ground) / Math.max(0.01, top - ground), out = Math.hypot(vx - x, vz - z) / r; return 0.5 + 0.45 * Math.min(1, Math.max(0, h)) + 0.12 * out; });
  LEAF.list.push(g);
}
export function treeRound(x, z, s = 1, b = W) {
  const y = terrainH(x, z), seed = sr(0, 100);
  b.cyl(0.26 * s, 0.42 * s, 2.8 * s, 0x6e4a2c, x, y + 1.4 * s, z, 8);
  for (let k = 0; k < 3; k++) { const a = sr(0, 6.28); b.add(at(new THREE.CylinderGeometry(0.07 * s, 0.14 * s, 1.5 * s, 5), x + Math.cos(a) * 0.45 * s, y + 2.7 * s, z + Math.sin(a) * 0.45 * s, 0, Math.cos(a) * 0.7, -Math.sin(a) * 0.7 * 0), 0x6e4a2c); }
  const base = XMAS ? 0x4f9a5e : spick([0x3f9e45, 0x4fae4c, 0x2f8f42, 0x5cb84a]);
  const top = y + 6.2 * s, bot = y + 2.2 * s;
  const n = 6;
  clump(1.75 * s, base, x, y + 3.9 * s, z, bot, top, seed);
  for (let k = 0; k < n; k++) {
    const a = k / n * 6.28 + sr(-0.3, 0.3), rr = sr(0.9, 1.35) * s, hy = sr(3.0, 4.6) * s;
    _ld.set(base).offsetHSL(sr(-0.03, 0.03), sr(-0.05, 0.05), sr(-0.04, 0.04));
    clump(sr(0.95, 1.3) * s, _ld.getHex(), x + Math.cos(a) * rr, y + hy, z + Math.sin(a) * rr, bot, top, seed + k * 7);
  }
  clump(1.15 * s, base, x + 0.2 * s, y + 5.2 * s, z - 0.1 * s, bot, top, seed + 50);
  if (XMAS) { const g = lumpy(1.5 * s, 2, 0.12, seed); g.scale(1.15, 0.45, 1.15); g.translate(x, y + 5.65 * s, z); shadeGeo(g, 0xf4f8ff, () => 1); LEAF.list.push(g); }
  circle(x, z, 0.8 * s, y + 6 * s);
}
export function treePine(x, z, s = 1, b = W, lights = false) {
  const y = terrainH(x, z);
  b.cyl(0.22 * s, 0.38 * s, 2.0 * s, 0x6a4226, x, y + 1.0 * s, z, 8);
  const g = 0x2a7a46, tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const r = (2.3 - i * 0.42) * s, h = (2.0 - i * 0.12) * s, cy = y + (2.0 + i * 1.05) * s;
    const cg = new THREE.ConeGeometry(r, h, 14, 3);
    const p = cg.attributes.position;
    for (let k = 0; k < p.count; k++) { // jagged, drooping branch tips around the rim
      const vx = p.getX(k), vy = p.getY(k), vz = p.getZ(k), a = Math.atan2(vz, vx), rim = Math.max(0, -vy / h * 2);
      const tip = 1 + 0.18 * Math.max(0, Math.cos(a * 7 + i)) * rim;
      p.setXYZ(k, vx * tip, vy - 0.18 * s * rim * Math.abs(Math.sin(a * 7 + i)), vz * tip);
    }
    cg.computeVertexNormals(); cg.translate(x, cy, z);
    LEAF.list.push(shadeGeo(paint(cg, g), g, (vx, vy, vz) => 0.45 + 0.6 * Math.min(1, Math.max(0, (vy - (cy - h / 2)) / h)) * (0.85 + 0.15 * (i / tiers))));
    if (XMAS) { const sg = new THREE.ConeGeometry(r * 0.78, h * 0.42, 14); sg.translate(x, cy + h * 0.14, z); LEAF.list.push(shadeGeo(paint(sg, 0xf4f8ff), 0xf4f8ff, () => 1)); }
  }
  if (lights || XMAS) for (let i = 0; i < 10; i++) { const a = i * 2.4, hh = 1.6 + i * 0.36, rr = (2.1 - i * 0.17) * s; P.sph(0.17 * s, LIGHTS[i % 5], x + Math.cos(a) * rr, y + hh * s, z + Math.sin(a) * rr, 1, 1, 1, 0); }
  circle(x, z, 0.7 * s, y + 6 * s);
}
function palm(x, z) {
  const y = terrainH(x, z), lean = sr(-0.3, 0.3);
  for (let i = 0; i < 6; i++) W.cyl(0.32, 0.38, 1.1, 0xa47148, x + lean * i * 0.5, y + 0.55 + i * 1.05, z, 6);
  const tx = x + lean * 3, ty = y + 6.6;
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; W.add(at(new THREE.BoxGeometry(0.9, 0.12, 3.6), tx + Math.cos(a) * 1.5, ty - 0.4, z + Math.sin(a) * 1.5, -a + Math.PI / 2, 0.45), 0x3fae49); }
  W.sph(0.4, 0x6b4226, tx, ty - 0.2, z + 0.3, 1, 1, 1, 0);
  circle(x, z, 0.6, y + 7);
}
function lamp(x, z) {
  W.cyl(0.12, 0.16, 5, 0x3d4b5c, x, 2.5, z, 6);
  W.add(at(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 5), x - 0.5, 5.05, z, 0, 0, Math.PI / 2), 0x3d4b5c);
  W.add(at(new THREE.ConeGeometry(0.45, 0.4, 10), x - 1.0, 5.15, z), 0x3d4b5c);
  P.sph(0.3, 0xfff3c4, x - 1.0, 4.9, z, 1, 0.6, 1, 1);
  spots.lamps.push([x - 1.0, 4.7, z]);
  if (XMAS) W.add(at(new THREE.TorusGeometry(0.55, 0.14, 6, 12), x, 4.3, z, 0, Math.PI / 2), 0x2b8a4b);
  circle(x, z, 0.3, 5);
}

// ---------- Build ----------
function sign(scene, text, w, h, x, y, z, ry, bg, fg) {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg; g.font = `800 ${Math.round(c.height * 0.72)}px "Baloo 2", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height * 0.56);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
  m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
  const back = m.clone(); back.rotation.y = ry + Math.PI; back.position.set(x - Math.sin(ry) * 0.9, y, z - Math.cos(ry) * 0.9); scene.add(back);
  return m;
}
export function buildSigns(scene) {
  sign(scene, 'RACE!', 16, 2.1, 92, 7, -40 + 0.45, 0, '#e63946', '#ffffff');
  sign(scene, 'STUNT PARK', 24, 2.5, 110, 9.3, 40 - 0.45, Math.PI, '#ffd21a', '#e8262b');
  sign(scene, 'CAR WASH', 9.6, 1.9, -35, 6.6, -28.2, Math.PI, '#ff4f9a', '#ffffff');
  for (const s of spots.signs) sign(scene, s.name, s.w, 1.3, s.x, 5.0, s.z, s.ry, '#' + s.col.toString(16).padStart(6, '0'), '#ffffff');
  sign(scene, 'BOWLING', 12, 1.9, lane.x1 + 2.4, 7.3, lane.z, -Math.PI / 2, '#3756e8', '#ffffff');
  sign(scene, 'FARM', 8, 1.6, farm.bx, 6.4, farm.z0 - 0.35, Math.PI, '#8a4b2a', '#fff1d6');
  sign(scene, 'FIRE', 10.2, 0.85, -175, 7.6, -35 + 8 + 9 + 0.4, 0, '#d94030', '#ffffff');
}
export function buildWorld(scene, mats, xmas) {
  XMAS = xmas; srand(4242);
  layoutSpots();
  const groups = {};

  // Ground
  const S = 760, N = 152;
  const gg = new THREE.PlaneGeometry(S, S, N, N); gg.rotateX(-Math.PI / 2);
  const pos = gg.attributes.position, cols = new Float32Array(pos.count * 3), c = new THREE.Color();
  const grass = new THREE.Color(xmas ? 0xdfe8f2 : 0x6fbf45), grass2 = new THREE.Color(xmas ? 0xcbd8e8 : 0x4f9e33), sand = new THREE.Color(0xf3dca0), wet = new THREE.Color(0xc9b27a), hillC = new THREE.Color(xmas ? 0xf8fbff : 0x8fd45a), pad = new THREE.Color(0xe3dccb);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = terrainH(x, z);
    pos.setY(i, h);
    const r = islandR(x, z);
    const n = Math.sin(x * 0.07) * Math.cos(z * 0.06) * 0.5 + Math.sin(x * 0.21 + z * 0.17) * 0.25;
    c.copy(grass).lerp(grass2, clamp(0.5 + n, 0, 1));
    if (h > 2) c.lerp(hillC, clamp((h - 2) / 12, 0, 1));
    if (x > 40 && x < 205 && z > 40 && z < 212) c.copy(pad);
    const pd = Math.hypot(x - pond.x, z - pond.z);
    if (pd < pond.r + 3) c.lerp(sand, clamp((pond.r + 3 - pd) / 5, 0, 1));
    if (r > EDGE - 16) c.lerp(sand, clamp((r - EDGE + 16) / 6, 0, 1));
    if (h < WATER_Y - 0.2) c.copy(wet);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  gg.setAttribute('color', new THREE.BufferAttribute(cols, 3)); gg.computeVertexNormals();
  const ground = new THREE.Mesh(gg, mats.ground); ground.receiveShadow = true; scene.add(ground);

  // Water
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), mats.water); sea.rotation.x = -Math.PI / 2; sea.position.y = WATER_Y; scene.add(sea);
  const pw = new THREE.Mesh(new THREE.CircleGeometry(pond.r * 0.86, 40), mats.water); pw.rotation.x = -Math.PI / 2; pw.position.set(pond.x, -1.05, pond.z); scene.add(pw);
  groups.pondWater = pw;

  // Roads
  const R = new Bucket();
  const road = 0x47494f, line = 0xffd34d, walk = 0xd9d4cc;
  const seg = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
    R.add(at(new THREE.BoxGeometry(ROAD_W, 0.1, len), (x0 + x1) / 2, 0.02, (z0 + z1) / 2, ang), road);
    for (let d = 3; d < len - 3; d += 6) { const t = d / len; R.add(at(new THREE.BoxGeometry(0.35, 0.12, 3), x0 + (x1 - x0) * t, 0.04, z0 + (z1 - z0) * t, ang), line); }
  };
  for (const l of LINES) { seg(l, -216, l, 6); seg(-216, l, 6, l); }
  seg(6, 0, 245, 0); seg(0, 6, 0, 245); seg(92, -6, 92, -60);
  // intersections + crosswalks
  for (const a of LINES) for (const b of LINES) {
    R.add(at(new THREE.BoxGeometry(ROAD_W + 0.2, 0.11, ROAD_W + 0.2), a, 0.03, b), road);
    for (let k = -2; k <= 2; k++) {
      R.add(at(new THREE.BoxGeometry(0.8, 0.12, 2.6), a + k * 2, 0.05, b - ROAD_W / 2 - 1.6), 0xffffff);
      R.add(at(new THREE.BoxGeometry(2.6, 0.12, 0.8), a - ROAD_W / 2 - 1.6, 0.05, b + k * 2), 0xffffff);
    }
  }
  // sidewalks around blocks
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const cx = (LINES[i] + LINES[i + 1]) / 2, cz = (LINES[j] + LINES[j + 1]) / 2, s = 70 - ROAD_W;
    R.box(s, 0.14, 3, walk, cx, 0.07, cz - s / 2 + 1.5); R.box(s, 0.14, 3, walk, cx, 0.07, cz + s / 2 - 1.5);
    R.box(3, 0.14, s, walk, cx - s / 2 + 1.5, 0.07, cz); R.box(3, 0.14, s, walk, cx + s / 2 - 1.5, 0.07, cz);
  }
  for (const b of boostPads) {
    for (let k = 0; k < 3; k++) R.add(at(new THREE.BoxGeometry(5, 0.14, 1.2), b.x + Math.sin(b.yaw) * (k * 1.8 - 1.8), 0.08, b.z + Math.cos(b.yaw) * (k * 1.8 - 1.8), b.yaw), 0x2fd5ff);
    R.add(at(new THREE.BoxGeometry(6, 0.1, 6.5), b.x, 0.05, b.z, b.yaw), 0x1b3a8a);
  }
  scene.add(R.chunks(mats.road, 90, false, true));

  // Town blocks
  const blk = (i, j) => [(LINES[i] + LINES[i + 1]) / 2, (LINES[j] + LINES[j + 1]) / 2];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const [cx, cz] = blk(i, j);
    if (i === 1 && j === 1) { plaza(cx, cz); continue; }
    if (i === 0 && j === 0) { deck(); continue; }
    if (i === 2 && j === 2) { carWash(groups); continue; }
    if (i === 0 && j === 2) { fireStation(cx, cz); continue; }
    if (i === 1 && j === 2) { iceCream(cx, cz); continue; }
    if (i === 2 && j === 1) { school(cx, cz); continue; }
    for (const [ox, oz] of [[-13, -13], [13, -13], [-13, 13], [13, 13]]) {
      if (j === 0) tower(cx + ox, cz + oz, sr(14, 18), sr(14, 18));
      else if (j === 1) shop(cx + ox, cz + oz, 16, 14, oz > 0 ? 0 : Math.PI, spick([0xff4f6d, 0x2fb5ff, 0x22c55e, 0xff9f1c, 0xa855f7]));
      else house(cx + ox, cz + oz, sr(10, 13), sr(9, 11), oz > 0 ? 0 : Math.PI);
    }
  }
  for (const a of LINES) for (const b of LINES) lamp(a + 8, b + 8);
  busStop(-175, -61.5, Math.PI); busStop(-105, -148.5, 0); busStop(-8.5, -175, Math.PI / 2); busStop(-201.5, -105, -Math.PI / 2); busStop(60, 8.5, Math.PI); busStop(-112, 8.5, Math.PI); busStop(8.5, 120, -Math.PI / 2);

  // Meadow north-east of town
  windmill(42, -150, groups);
  for (let k = 0; k < 40; k++) { const x = sr(20, 75), z = sr(-235, -25); if (Math.hypot(x - 42, z - 150) < 8 || Math.abs(z) < 12) continue; if (Math.hypot(x - 42, z + 150) < 9) continue; sr() < 0.5 ? treeRound(x, z, sr(0.8, 1.2)) : treePine(x, z, sr(0.8, 1.3)); }
  // Big park & forest
  for (let k = 0; k < 150; k++) {
    const x = sr(-245, -18), z = sr(22, 245);
    if (islandR(x, z) > EDGE - 18) continue;
    if (Math.hypot(x - pond.x, z - pond.z) < pond.r + 5) continue;
    if (Math.hypot(x + 150, z - 150) < 10) continue;
    if (Math.hypot(x + 120, z - 175) < 6) continue;
    if (Math.abs(x) < 10) continue;
    if (keepClear(x, z)) continue;
    sr() < 0.45 ? treeRound(x, z, sr(0.8, 1.4)) : treePine(x, z, sr(0.8, 1.5));
  }
  // flowers
  for (let k = 0; k < 260; k++) {
    const x = sr(-240, 70), z = sr(-240, 240);
    if (onRoad(x, z) || islandR(x, z) > EDGE - 16 || (x < 6 && z < 6 && x > -216 && z > -216)) continue;
    if (Math.hypot(x - pond.x, z - pond.z) < pond.r + 2 || keepClear(x, z)) continue;
    const y = terrainH(x, z);
    W.sph(0.28, xmas ? spick([0xff3b3b, 0x3bd16f, 0xffd21a]) : spick([0xff5c8a, 0xffd23f, 0xffffff, 0xb388ff, 0xff8c42]), x, y + 0.35, z, 1, 0.7, 1, 0);
  }
  // Beach palms + lighthouse
  for (let k = 0; k < 70; k++) {
    const a = sr(0, Math.PI * 2), c2 = Math.cos(a), s2 = Math.sin(a), rr = sr(236, 250) / Math.pow(c2 ** 4 + s2 ** 4, 0.25);
    const x = c2 * rr, z = s2 * rr;
    if (onRoad(x, z) || Math.abs(x) < 14 || Math.abs(z) < 14) continue;
    if (x > 60 && x < 220 && z < -10 && z > -245) continue;
    if (x > -220 && x < 8 && z > -220 && z < 8) continue;
    palm(x, z);
  }
  lighthouse(0, 262);
  ferris(225, 115, groups);
  // stunt park bits
  stuntPark(groups);
  farmYard(); railway(); soccerField(); bowlingLane();
  // pond island ducks + benches done in plaza
  // Ramps
  const RB = new Bucket();
  for (const r of ramps) {
    const s = new THREE.Shape(); s.moveTo(0, 0);
    const end = r.len + (r.top || 0) + (r.down || 0);
    for (let i = 0; i <= 16; i++) { const u = r.len * i / 16; s.lineTo(u, rampH(r, u)); }
    if (r.top) s.lineTo(r.len + r.top, r.h);
    if (r.down) for (let i = 1; i <= 12; i++) { const u = r.len + r.top + r.down * i / 12; s.lineTo(u, Math.max(0, rampH(r, Math.min(u, end - 0.001)))); }
    s.lineTo(end, 0); s.closePath();
    const g = extrudeSide(s, r.w, 0.0);
    at(g, r.x, 0, r.z, r.yaw);
    RB.add(g, r.col);
    // white edges
    for (const sx of [-1, 1]) {
      const e = extrudeSide(s, 0.35, 0); at(e, 0, 0.03, 0); e.translate(sx * (r.w / 2 - 0.1), 0, 0); at(e, r.x, 0, r.z, r.yaw); RB.add(e, 0xffffff);
    }
    if (r.deck) {
      // railings + flags on the deck
      const zEnd = r.z + r.len + r.top;
      RB.box(0.4, 1.2, r.top, 0xffffff, r.x - r.w / 2 + 0.2, r.h + 0.6, r.z + r.len + r.top / 2);
      RB.box(0.4, 1.2, r.top, 0xffffff, r.x + r.w / 2 - 0.2, r.h + 0.6, r.z + r.len + r.top / 2);
      for (let k = 0; k < 4; k++) RB.box(0.6, r.h, 0.6, 0x9a8f80, r.x + (k - 1.5) * 5, r.h / 2, zEnd - 1);
    }
  }
  scene.add(RB.chunks(mats.world, 90, true, true));

  // Race track ribbon
  const trk = buildTrack(mats); scene.add(trk.mesh);
  groups.track = trk;

  scene.add(W.chunks(mats.world, 60, true, true));
  scene.add(P.chunks(mats.glow, 90, false, false));
  scene.add(WIN.chunks(mats.win, 70, false, true));
  scene.add(LEAF.chunks(mats.leaf, 70, true, true));
  return groups;
}

function plaza(cx, cz) {
  W.box(52, 0.2, 52, XMAS ? 0xeaf2fb : 0x8fdc5a, cx, 0.1, cz);
  // fountain
  W.cyl(8, 8.4, 0.9, 0xd9d4cc, cx, 0.45, cz, 28);
  W.cyl(7.2, 7.2, 0.95, 0x56c7ff, cx, 0.5, cz, 28);
  W.cyl(1.2, 1.6, 3.2, 0xd9d4cc, cx, 1.6, cz, 12);
  W.cyl(3, 2.6, 0.5, 0xd9d4cc, cx, 3.2, cz, 16);
  W.sph(0.9, 0x9fe6ff, cx, 4.0, cz, 1, 1.4, 1, 1);
  circle(cx, cz, 8.4, 1.2);
  if (XMAS) {
    // big Christmas tree beside fountain
    treePine(cx - 16, cz - 16, 3.2, W, true);
    W.add(at(new THREE.ExtrudeGeometry(starShape(1.4, 0.6), { depth: 0.3, bevelEnabled: false }), cx - 16, 3.2 * 6.8, cz - 16), 0xffd21a);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; W.box(1.4, 1.2, 1.4, LIGHTS[k % 5], cx - 16 + Math.cos(a) * 5, 0.6, cz - 16 + Math.sin(a) * 5, a); }
  } else treeRound(cx - 16, cz - 16, 1.6);
  treeRound(cx + 16, cz - 16, 1.4); treeRound(cx + 16, cz + 16, 1.5); treeRound(cx - 16, cz + 16, 1.4);
  for (const [bx, bz, r] of [[cx, cz - 20, 0], [cx, cz + 20, 0], [cx - 20, cz, Math.PI / 2], [cx + 20, cz, Math.PI / 2]]) {
    W.box(4, 0.3, 1.2, 0xb5651d, bx, 0.8, bz, r); W.box(4, 1, 0.25, 0xb5651d, bx, 1.3, bz + (r ? 0 : 0.5), r);
  }
}
function deck() {
  const x = -175, z0 = -201 + 16, z1 = z0 + 28;
  W.box(18, 0.3, 0.3, 0xffffff, x, 0.15, z0 - 16);
  // painted arrows on the ground
  for (let k = 0; k < 3; k++) W.add(at(new THREE.ConeGeometry(1.4, 2.4, 3), x, 0.15, -212 + k * 3.5, 0, Math.PI / 2), 0xffffff);
  box(x - 9, x + 9, z0 + 2.5, z1, 6);
  // little house next to it
  house(-196, -160, 10, 9, Math.PI / 2);
}
function fireStation(cx, cz) {
  const w = 30, d = 18, h = 9;
  const fz = cz + 8, fr = fz + d / 2;
  W.box(w, h, d, 0xd94030, cx, h / 2, fz);
  W.box(w + 1, 0.8, d + 1, 0xffffff, cx, h + 0.4, fz);
  for (let k = 0; k < 3; k++) { W.box(6, 6, 0.3, 0xf2f2f2, cx - 9 + k * 9, 3, fr + 0.1); for (let r = 0; r < 4; r++) W.box(6, 0.12, 0.35, 0xc8c8c8, cx - 9 + k * 9, 1 + r * 1.4, fr + 0.15); }
  W.box(12, 1.8, 0.3, 0xffffff, cx, 7.6, fr + 0.15); W.box(10.5, 0.9, 0.32, 0xd94030, cx, 7.6, fr + 0.2);
  W.sph(0.7, 0xffd21a, cx - 12, 7.6, fr + 0.3); W.sph(0.7, 0xffd21a, cx + 12, 7.6, fr + 0.3);
  W.box(4, 14, 4, 0xb53324, cx + 12, 7, fz - 6);
  box(cx - w / 2, cx + w / 2, fz - d / 2, fz + d / 2, h + 1);
  box(cx + 10, cx + 14, fz - 8, fz - 4);
  house(cx - 13, cz - 16, 11, 9, Math.PI);
  house(cx + 13, cz - 16, 11, 9, Math.PI);
}
function iceCream(cx, cz) {
  shop(cx - 12, cz + 12, 18, 14, 0, 0xff7ab8);
  const x = cx - 12, z = cz + 12;
  W.add(at(new THREE.ConeGeometry(2, 5, 12), x, 9.5, z, 0, Math.PI), 0xe0a458);
  W.sph(2.2, 0xffb3d1, x, 12.5, z); W.sph(1.8, 0xfff3c4, x, 14.6, z); W.sph(0.5, 0xe0233b, x, 16.4, z);
  tower(cx + 13, cz - 13, 14, 14);
  house(cx + 13, cz + 14, 11, 9, 0);
  house(cx - 13, cz - 15, 11, 9, Math.PI);
}
function school(cx, cz) {
  const w = 40, d = 18, h = 10, fz = cz + 3;
  W.box(w, h, d, 0xd9614c, cx, h / 2, fz);
  W.box(w + 1, 0.8, d + 1, 0xfff1d6, cx, h + 0.4, fz);
  W.box(12, 4, d * 0.8, 0xd9614c, cx, h + 2, fz);
  gableRoof(cx, fz, 12, d * 0.8, h + 4, 3, 0x6c5b7b, 0);
  W.cyl(1.6, 1.6, 0.3, 0xffffff, cx, h + 2.4, fz + d * 0.4 + 0.1, 20);
  const clk = W.list[W.list.length - 1]; clk.translate(-cx, -(h + 2.4), -(fz + d * 0.4 + 0.1)); clk.rotateX(Math.PI / 2); clk.translate(cx, h + 2.4, fz + d * 0.4 + 0.2);
  W.box(0.12, 1.1, 0.1, 0x222222, cx, h + 2.7, fz + d * 0.4 + 0.4); W.box(0.8, 0.12, 0.1, 0x222222, cx + 0.35, h + 2.4, fz + d * 0.4 + 0.4);
  windowsOnBox(cx, fz, w, d, 0.6, h - 1.2, 2, 8, 0);
  W.box(5, 3.6, 0.3, 0x2a6f97, cx, 1.8, fz + d / 2 + 0.1);
  W.box(7, 0.3, 3, 0xd9d4cc, cx, 3.8, fz + d / 2 + 1.4);
  for (const sx of [-1, 1]) W.cyl(0.18, 0.18, 3.8, 0xffffff, cx + sx * 3.2, 1.9, fz + d / 2 + 2.6, 8);
  W.cyl(0.1, 0.1, 12, 0xdddddd, cx + 16, 6, fz + d / 2 + 4, 6); W.box(2.6, 1.6, 0.05, 0x2fb5ff, cx + 17.4, 11, fz + d / 2 + 4);
  // playground
  W.box(3, 2.6, 0.3, 0xffd21a, cx - 14, 1.3, cz - 17); W.add(at(new THREE.BoxGeometry(1.4, 0.15, 5), cx - 14, 1.4, cz - 19.6, 0, -0.5), 0xff4f9a);
  for (const sx of [-1, 1]) W.cyl(0.12, 0.12, 4, 0x2fb5ff, cx + 8 + sx * 3, 2, cz - 18, 6);
  W.box(6.4, 0.2, 0.2, 0x2fb5ff, cx + 8, 4, cz - 18);
  box(cx - w / 2, cx + w / 2, fz - d / 2, fz + d / 2, h + 6); circle(cx + 16, fz + d / 2 + 4, 0.3, 12);
  spots.school = { door: [cx, fz + d / 2 + 4], stop: [cx, cz + 35 - 3] };
}
function busStop(x, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry), fx = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  let p = fx(0, -1.3); W.box(4, 0.15, 1.8, 0x2fb5ff, p[0], 2.8, p[1], ry);
  p = fx(0, -2); W.box(4, 2.6, 0.1, 0xbfe6ff, p[0], 1.4, p[1], ry);
  for (const sx of [-1.9, 1.9]) { p = fx(sx, -1.3); W.cyl(0.07, 0.07, 2.8, 0x8a93a8, p[0], 1.4, p[1], 6); }
  p = fx(0, -1.6); W.box(3, 0.15, 0.6, 0xb5651d, p[0], 0.55, p[1], ry);
  p = fx(2.6, -0.2); W.cyl(0.06, 0.06, 2.6, 0x8a93a8, p[0], 1.3, p[1], 6); W.box(0.7, 0.7, 0.08, 0xffd21a, p[0], 2.6, p[1], ry);
  spots.busStops.push({ x, z, ry, wait: fx(0, -1.2), stop: fx(0, 3.2) });
}
function carWash(groups) {
  const x0 = -48, x1 = -22, z = -22, h = 6;
  W.box(x1 - x0, 1.2, 12, 0x2fb5ff, (x0 + x1) / 2, h + 0.6, z);
  W.box(x1 - x0, h, 1.4, 0xffffff, (x0 + x1) / 2, h / 2, z - 5.3);
  W.box(x1 - x0, h, 1.4, 0xffffff, (x0 + x1) / 2, h / 2, z + 5.3);
  for (let k = 0; k < 5; k++) W.sph(1.1 + (k % 2) * 0.4, 0xffffff, x0 + 3 + k * 5, h + 1.8, z, 1, 0.8, 1);
  W.box(10, 2, 0.3, 0xff4f9a, (x0 + x1) / 2, h + 0.6, z - 6.1);
  box(x0, x1, z - 6, z - 4.6, h + 1); box(x0, x1, z + 4.6, z + 6, h + 1);
  // spinning brushes (animated)
  const bm = new Bucket();
  for (let k = 0; k < 6; k++) bm.box(0.25, 4.2, 1.6, [0xff4f9a, 0xffd21a, 0x2fd5ff][k % 3], 0, 2.4, 0, k * Math.PI / 6);
  bm.cyl(0.25, 0.25, 4.6, 0xdddddd, 0, 2.3, 0, 6);
  const geo = merge(bm.list);
  groups.brushes = [];
  for (const [bx, bz] of [[x0 + 8, z - 3.4], [x0 + 8, z + 3.4], [x0 + 17, z - 3.4], [x0 + 17, z + 3.4]]) {
    const m = new THREE.Mesh(geo, null); m.position.set(bx, 0, bz); groups.brushes.push(m);
  }
  groups.wash = { x0, x1, z0: z - 4.5, z1: z + 4.5 };
  // garage home
  const gx = -35, gz = -50;
  W.box(24, 7, 14, 0xfff1d6, gx, 3.5, gz);
  gableRoof(gx, gz, 24, 14, 7, 3, 0xe2574c, 0);
  for (const ox of [-6, 6]) { W.box(8, 5, 0.3, 0xf2f2f2, gx + ox, 2.5, gz + 7.1); for (let r = 0; r < 4; r++) W.box(8, 0.12, 0.35, 0xc8c8c8, gx + ox, 0.8 + r * 1.2, gz + 7.15); }
  box(gx - 12, gx + 12, gz - 7, gz + 7);
}
function windmill(x, z, groups) {
  const y = terrainH(x, z);
  W.cyl(2.2, 3.4, 12, 0xfff1d6, x, y + 6, z, 10);
  W.add(at(new THREE.ConeGeometry(3, 3.4, 10), x, y + 13.7, z), 0xe2574c);
  W.box(1.4, 2.2, 0.3, 0x8a4b2a, x, y + 1.1, z + 3.0);
  circle(x, z, 3.4);
  const b = new Bucket();
  for (let k = 0; k < 4; k++) { b.add(at(new THREE.BoxGeometry(0.5, 7, 0.15), 0, 3.6, 0, 0, 0, 0), 0x8a4b2a); b.add(at(new THREE.BoxGeometry(1.8, 6, 0.1), 0.95, 3.9, 0), 0xffffff); b.list.slice(-2).forEach(g => at(g, 0, 0, 0, 0, 0, k * Math.PI / 2)); }
  b.sph(0.6, 0x444444, 0, 0, 0);
  const m = b.mesh(null); m.position.set(x, y + 11, z + 3.3); groups.windmill = m;
}
function lighthouse(x, z) {
  const y = terrainH(x, z);
  for (let k = 0; k < 6; k++) W.cyl(2.6 - k * 0.2, 2.8 - k * 0.2, 2.4, k % 2 ? 0xffffff : 0xe03b3b, x, y + 1.2 + k * 2.4, z, 14);
  W.cyl(1.6, 1.6, 2, 0xfff3a8, x, y + 15.4, z, 12);
  W.add(at(new THREE.ConeGeometry(2.2, 2, 12), x, y + 17.4, z), 0xe03b3b);
  circle(x, z, 2.8);
}
function ferris(x, z, groups) {
  for (const sx of [-1, 1]) { W.add(at(new THREE.BoxGeometry(0.6, 16, 0.6), x + sx * 3.5, 7.4, z - 2, 0, 0, sx * 0.25), 0xffffff); W.add(at(new THREE.BoxGeometry(0.6, 16, 0.6), x - sx * 3.5, 7.4, z + 2, 0, 0, -sx * 0.25), 0xffffff); }
  box(x - 6, x + 6, z - 3, z + 3, 20);
  const b = new Bucket();
  b.add(at(new THREE.TorusGeometry(11, 0.3, 6, 40), 0, 0, 1.2), 0xff4f9a);
  b.add(at(new THREE.TorusGeometry(11, 0.3, 6, 40), 0, 0, -1.2), 0xff4f9a);
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; b.add(at(new THREE.BoxGeometry(0.2, 11, 0.2), Math.cos(a) * 5.5, Math.sin(a) * 5.5, 0, 0, 0, a - Math.PI / 2), 0xffffff); }
  b.cyl(0.8, 0.8, 3.4, 0xdddddd, 0, 0, 0, 10); b.list[b.list.length - 1].rotateX(Math.PI / 2);
  const wheel = b.mesh(null); wheel.position.set(x, 14.5, z); wheel.rotation.y = Math.PI / 2;
  const cb = new Bucket(); cb.box(2.2, 1.8, 2.2, 0xffffff, 0, -1.2, 0); cb.box(2.6, 0.3, 2.6, 0xffffff, 0, -0.2, 0);
  const cg = merge(cb.list); const cars = [];
  const cc = [0xff4f6d, 0x2fb5ff, 0xffd21a, 0x22c55e, 0xa855f7];
  for (let k = 0; k < 10; k++) { const m = new THREE.Mesh(cg, null); m.userData.col = cc[k % 5]; m.userData.a = k / 10 * Math.PI * 2; cars.push(m); }
  groups.ferris = { wheel, cars, x, z };
}
function stuntPark(groups) {
  // pool
  W.box(pool.x1 - pool.x0 + 2, 0.25, pool.z1 - pool.z0 + 2, 0xffffff, (pool.x0 + pool.x1) / 2, 0.12, (pool.z0 + pool.z1) / 2);
  W.box(pool.x1 - pool.x0, 0.3, pool.z1 - pool.z0, 0x3cc8ff, (pool.x0 + pool.x1) / 2, 0.16, (pool.z0 + pool.z1) / 2);
  // whoops dirt strip
  const w = whoops, gx = w.x1 - w.x0, gz = w.z1 - w.z0;
  const g = new THREE.PlaneGeometry(gx, gz, 6, Math.round(gz / 1.5)); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + (w.x0 + w.x1) / 2, z = p.getZ(i) + (w.z0 + w.z1) / 2; p.setY(i, groundAt(x, z) + 0.06); p.setX(i, x); p.setZ(i, z); }
  g.computeVertexNormals(); W.add(g, 0xc98b4f);
  // bounce pads
  for (const b of bouncePads) { W.cyl(b.r, b.r + 0.3, 0.5, 0x333a48, b.x, 0.25, b.z, 20); }
  groups.padTops = bouncePads.map(b => { const m = new THREE.Mesh(paint(new THREE.CylinderGeometry(b.r - 0.3, b.r - 0.3, 0.18, 20), 0xff4f9a), null); m.position.set(b.x, 0.55, b.z); return m; });
  // flags around the park
  for (let k = 0; k < 12; k++) {
    const x = 45 + k * 14, z = 44;
    W.cyl(0.1, 0.1, 6, 0xffffff, x, 3, z, 5);
    W.add(at(new THREE.ConeGeometry(0.9, 2.2, 3), x + 1.0, 5.3, z, 0, 0, -Math.PI / 2, 1, 1, 0.2), LIGHTS[k % 5]);
  }
  // big sign arch
  W.box(1, 9, 1, 0xff4f9a, 98, 4.5, 40); W.box(1, 9, 1, 0xff4f9a, 122, 4.5, 40); W.box(25, 2.6, 0.8, 0xffd21a, 110, 9.3, 40);
  circle(98, 40, 0.7); circle(122, 40, 0.7);
}

// ---------- Farm ----------
function fence(x0, z0, x1, z1) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 3)), ry = Math.atan2(x1 - x0, z1 - z0);
  for (let i = 0; i <= n; i++) W.box(0.22, 1.5, 0.22, 0xffffff, x0 + (x1 - x0) * i / n, 0.75, z0 + (z1 - z0) * i / n);
  for (const y of [0.6, 1.15]) W.box(0.1, 0.18, len, 0xf4f1ea, (x0 + x1) / 2, y, (z0 + z1) / 2, ry);
  box(Math.min(x0, x1) - 0.2, Math.max(x0, x1) + 0.2, Math.min(z0, z1) - 0.2, Math.max(z0, z1) + 0.2, 1.4);
}
function farmYard() {
  const f = farm, { bx, bz, bw, bd } = f, RED = 0xc0322b, h = 7;
  // fences with a wide gate at the front and another behind the barn
  fence(f.x0, f.z0, bx - 10, f.z0); fence(bx + 10, f.z0, f.x1, f.z0);
  fence(f.x0, f.z0, f.x0, f.z1); fence(f.x1, f.z0, f.x1, f.z1);
  fence(f.x0, f.z1, bx - 10, f.z1); fence(bx + 10, f.z1, f.x1, f.z1);
  // gate arch, dirt path
  for (const s of [-1, 1]) { W.box(0.6, 7.4, 0.6, 0x8a4b2a, bx + s * 5, 3.7, f.z0); circle(bx + s * 5, f.z0, 0.5); }
  W.box(11.4, 0.5, 0.7, 0x8a4b2a, bx, 7.4, f.z0); W.box(8.4, 1.8, 0.4, 0x6e3b20, bx, 6.4, f.z0);
  W.box(8, 0.08, f.z1 - f.z0 + 14, 0xc9a36b, bx, 0.03, (f.z0 + f.z1) / 2);
  // drive-through barn: two side walls, a loft and a big roof
  for (const s of [-1, 1]) {
    const wx = bx + s * (bw / 2 - 0.6);
    W.box(1.2, h, bd, RED, wx, h / 2, bz); box(wx - 0.6, wx + 0.6, bz - bd / 2, bz + bd / 2, h);
    for (const e of [-1, 1]) {
      const z = bz + e * (bd / 2 + 0.05);
      W.box(1.4, h, 0.2, 0xffffff, wx, h / 2, z);
      // open doors folded back against the front
      W.box(3.6, 5, 0.25, RED, bx + s * (bw / 2 + 1.9), 2.5, z); for (const y of [0.3, 2.5, 4.7]) W.box(3.6, 0.3, 0.32, 0xffffff, bx + s * (bw / 2 + 1.9), y, z);
      for (const dx of [-1.65, 1.65]) W.box(0.3, 5, 0.32, 0xffffff, bx + s * (bw / 2 + 1.9) + dx, 2.5, z);
    }
    for (const z of [-5, 0, 5]) { WIN.box(0.1, 1.4, 1.6, 0x9fdcff, bx + s * (bw / 2 + 0.02), 4, bz + z); W.box(0.06, 1.7, 1.9, 0xffffff, bx + s * (bw / 2), 4, bz + z); }
  }
  for (const e of [-1, 1]) {
    W.box(bw, 1.6, 0.6, RED, bx, h - 0.3, bz + e * (bd / 2 - 0.3)); W.box(bw + 0.2, 0.3, 0.7, 0xffffff, bx, h - 1.1, bz + e * (bd / 2 - 0.3));
  }
  gableRoof(bx, bz, bw, bd, h, 4.6, 0x5b6274, 0);
  for (const e of [-1, 1]) {
    const s = new THREE.Shape(); s.moveTo(-bw / 2, 0); s.lineTo(0, 4.1); s.lineTo(bw / 2, 0); s.closePath();
    W.add(at(new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false }), bx, h + 0.1, bz + e * (bd / 2 + 0.72) - 0.1), RED);
    W.box(2.2, 2, 0.3, 0xffffff, bx, h + 1.5, bz + e * (bd / 2 + 0.72)); W.box(1.8, 1.6, 0.36, 0x4a2a1a, bx, h + 1.5, bz + e * (bd / 2 + 0.72));
  }
  // silo, hay, water trough, pumpkin patch
  W.cyl(3, 3, 13, 0xd7dde5, bx - 18, 6.5, bz + 3, 20); for (let k = 1; k < 6; k++) W.cyl(3.06, 3.06, 0.2, 0xaab3be, bx - 18, k * 2.2, bz + 3, 20);
  W.add(at(new THREE.SphereGeometry(3.05, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), bx - 18, 13, bz + 3, 0, 0, 0, 1, 0.8, 1), XMAS ? 0xf4f8ff : RED); circle(bx - 18, bz + 3, 3.1);
  for (const [x, z, y] of [[14, 6, 0], [16.4, 6, 0], [18.8, 6, 0], [15.2, 6, 1.6], [17.6, 6, 1.6], [16.4, 6, 3.2]]) { W.add(at(new THREE.CylinderGeometry(0.95, 0.95, 2.4, 16), bx + x + 0.6, y + 0.95, bz + z, 0, Math.PI / 2), 0xe3bd5a); W.add(at(new THREE.CylinderGeometry(0.55, 0.55, 2.44, 12), bx + x + 0.6, y + 0.95, bz + z, 0, Math.PI / 2), 0xcfa544); }
  box(bx + 13.4, bx + 20.6, bz + 4.6, bz + 7.4, 5);
  W.box(4, 0.8, 1.4, 0x8a5a3a, f.x1 - 5, 0.4, f.z0 + 8); W.box(3.6, 0.1, 1, 0x56c7ff, f.x1 - 5, 0.8, f.z0 + 8);
  for (let k = 0; k < 14; k++) { const x = f.x0 + 1.4 + (k % 7) * 2.2, z = f.z1 - 3.6 + Math.floor(k / 7) * 2.2; if (XMAS) treePine(x, z, 0.32, W, false); else { W.sph(0.55, 0xf28f3b, x, 0.4, z, 1.2, 0.85, 1.2); W.cyl(0.07, 0.1, 0.3, 0x3f7d3a, x, 0.95, z, 5); } }
}

// ---------- Railway ----------
function railway() {
  const n = railPts.length;
  for (let i = 0; i < n; i++) {
    const [x, z] = railPts[i], [x2, z2] = railPts[(i + 1) % n], yaw = Math.atan2(x2 - x, z2 - z), y = terrainH(x, z), y2 = terrainH(x2, z2), len = Math.hypot(x2 - x, z2 - z);
    W.box(2.9, 0.24, 0.55, 0x7a5236, x, y + 0.1, z, yaw);
    for (const s of [-1, 1]) W.add(at(new THREE.BoxGeometry(0.16, 0.2, len + 0.08), (x + x2) / 2 + Math.cos(yaw) * s, (y + y2) / 2 + 0.3, (z + z2) / 2 - Math.sin(yaw) * s, yaw, -Math.atan2(y2 - y, len)), 0x8d97a5);
  }
  // little station by the road
  const x = -52, z = 21.6;
  W.box(16, 0.7, 4, 0xd9d4cc, x, 0.35, z); W.box(16, 0.1, 0.4, 0xffd21a, x, 0.72, z - 1.7); box(x - 8, x + 8, z - 2, z + 2, 0.75);
  for (const s of [-1, 1]) W.cyl(0.14, 0.14, 3.6, 0xffffff, x + s * 6, 2.4, z + 0.8, 8);
  W.box(15, 0.3, 4.2, 0x2a9d8f, x, 4.3, z + 0.2); W.box(15.4, 0.14, 4.6, XMAS ? 0xf4f8ff : 0xffffff, x, 4.5, z + 0.2); W.box(4, 0.2, 1, 0xb5651d, x, 1.15, z + 0.9);
}

// ---------- Soccer field and bowling lane ----------
function soccerField() {
  const s = soccer, cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, w = s.x1 - s.x0, d = s.z1 - s.z0, L = 0xffffff;
  for (let k = 0; k < 6; k++) W.box(w / 6, 0.08, d, k % 2 ? 0x4fae4c : 0x66c45a, s.x0 + (k + 0.5) * w / 6, 0.03, cz);
  for (const e of [-1, 1]) { W.box(w, 0.1, 0.3, L, cx, 0.05, cz + e * d / 2); W.box(0.3, 0.1, d, L, cx + e * w / 2, 0.05, cz); }
  W.box(0.3, 0.1, d, L, cx, 0.05, cz); W.add(at(new THREE.TorusGeometry(4.5, 0.15, 4, 40), cx, 0.06, cz, 0, Math.PI / 2), L);
  for (const e of [-1, 1]) { // goals with a net
    const x = cx + e * w / 2, gw = s.gz1 - s.gz0;
    for (const z of [s.gz0, s.gz1]) { W.cyl(0.22, 0.22, 4.6, L, x, 2.3, z, 10); W.cyl(0.1, 0.1, 4.2, L, x + e * 2.6, 2.1, z, 6); circle(x, z, 0.4); }
    W.box(0.44, 0.44, gw + 0.4, e < 0 ? 0xff4f6d : 0x2fb5ff, x, 4.6, cz);
    for (let k = 0; k <= 12; k++) W.box(0.05, 4.2, 0.05, 0xdfe6ee, x + e * 2.6, 2.1, s.gz0 + gw * k / 12);
    for (let k = 1; k <= 4; k++) W.box(0.05, 0.05, gw, 0xdfe6ee, x + e * 2.6, k, cz);
    for (let k = 0; k <= 12; k++) W.add(at(new THREE.BoxGeometry(2.65, 0.05, 0.05), x + e * 1.3, 4.4, s.gz0 + gw * k / 12, 0, 0, -e * 0.13), 0xdfe6ee);
  }
}
function bowlingLane() {
  const l = lane, len = l.x1 - l.x0, cx = (l.x0 + l.x1) / 2;
  for (let k = 0; k < 9; k++) W.box(len, 0.08, l.w / 9, k % 2 ? 0xe0a860 : 0xeebb78, cx, 0.03, l.z - l.w / 2 + (k + 0.5) * l.w / 9);
  for (const s of [-1, 1]) { W.box(len, 0.35, 0.7, 0x3756e8, cx, 0.17, l.z + s * (l.w / 2 + 0.35)); for (let k = 0; k < 9; k++) P.sph(0.2, LIGHTS[k % 5], l.x0 + 3 + k * 8, 0.45, l.z + s * (l.w / 2 + 0.35)); }
  for (let k = 0; k < 3; k++) for (const s of [-1, 1]) W.add(at(new THREE.BoxGeometry(3, 0.05, 0.7), l.x0 + 14 + k * 9, 0.09, l.z + s * 0.95, s * 0.7), 0xff4f6d); // arrows on the boards
  // back wall that catches the pins
  W.box(1, 8.6, l.w + 4, 0x3756e8, l.x1 + 3, 4.3, l.z); W.box(0.2, 5.4, l.w + 2, 0x1f2a5a, l.x1 + 2.45, 3, l.z);
  for (const s of [-1, 1]) W.box(8, 3, 0.6, 0x3756e8, l.x1 - 1, 1.5, l.z + s * (l.w / 2 + 1.6));
  box(l.x1 + 2.4, l.x1 + 3.6, l.z - l.w / 2 - 2, l.z + l.w / 2 + 2, 9);
  W.add(at(new THREE.SphereGeometry(1.7, 20, 14), l.x0 - 2, 1.7, l.z - l.w / 2 - 3), 0x9b5cf6); circle(l.x0 - 2, l.z - l.w / 2 - 3, 1.7, 3);
}

// ---------- Race track ----------
export const trackPts = [];
function buildTrack(mats) {
  const { cx, cz, L, R } = TRACK, step = 3;
  const xw = cx - R, xe = cx + R, zn = cz - L, zs = cz + L;
  const pts = trackPts;
  for (let z = cz + 1; z > zn; z -= step) pts.push([xw, z]);
  for (let a = Math.PI; a < Math.PI * 2; a += step / R) pts.push([cx + Math.cos(a) * R, zn + Math.sin(a) * R]);
  for (let z = zn; z < zs; z += step) pts.push([xe, z]);
  for (let a = 0; a < Math.PI; a += step / R) pts.push([cx + Math.cos(a) * R, zs + Math.sin(a) * R]);
  for (let z = zs; z > cz + 1; z -= step) pts.push([xw, z]);
  const n = pts.length, hw = TRACK.W / 2;
  const B = new Bucket();
  const P2 = [], C2 = [];
  const asphalt = new THREE.Color(0x4a4c53), kr = new THREE.Color(0xe63946), kw = new THREE.Color(0xffffff);
  const push = (x, y, z, c) => { P2.push(x, y, z); C2.push(c.r, c.g, c.b); };
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], c0 = pts[(i - 1 + n) % n], c1 = pts[(i + 2) % n];
    const t0 = [b[0] - c0[0], b[1] - c0[1]], t1 = [c1[0] - a[0], c1[1] - a[1]];
    const l0 = Math.hypot(...t0), l1 = Math.hypot(...t1);
    const n0 = [-t0[1] / l0, t0[0] / l0], n1 = [-t1[1] / l1, t1[0] / l1];
    const quad = (o0, o1, y, col) => {
      const A = [a[0] + n0[0] * o0, a[1] + n0[1] * o0], Bp = [a[0] + n0[0] * o1, a[1] + n0[1] * o1];
      const Cp = [b[0] + n1[0] * o1, b[1] + n1[1] * o1], D = [b[0] + n1[0] * o0, b[1] + n1[1] * o0];
      push(A[0], y, A[1], col); push(Bp[0], y, Bp[1], col); push(D[0], y, D[1], col);
      push(Bp[0], y, Bp[1], col); push(Cp[0], y, Cp[1], col); push(D[0], y, D[1], col);
    };
    quad(-hw, hw, 0.05, asphalt);
    const k = i % 2 ? kr : kw;
    quad(hw, hw + 1.4, 0.08, k); quad(-hw - 1.4, -hw, 0.08, k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C2, 3));
  g.computeVertexNormals();
  // fix normals that came out downward
  const nr = g.attributes.normal; for (let i = 0; i < nr.count; i++) nr.setXYZ(i, 0, 1, 0);
  B.list.push(g);
  // checkered start line
  for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) B.box(hw * 2 / 8, 0.12, 1, (i + j) % 2 ? 0x111111 : 0xffffff, xw - hw + (i + 0.5) * hw * 2 / 8, 0.06, cz + 0.5 + j);
  // start arch
  B.box(1.2, 9, 1.2, 0x333a48, xw - hw - 2, 4.5, cz + 1); B.box(1.2, 9, 1.2, 0x333a48, xw + hw + 2, 4.5, cz + 1);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) B.box((hw * 2 + 5) / 12, 1, 1, (i + j) % 2 ? 0x111111 : 0xffffff, xw - hw - 2.5 + (i + 0.5) * (hw * 2 + 5) / 12, 8.6 + j, cz + 1);
  circle(xw - hw - 2, cz + 1, 0.9); circle(xw + hw + 2, cz + 1, 0.9);
  // grandstand west of start straight
  const gx = xw - hw - 12;
  for (let r = 0; r < 5; r++) {
    B.box(4, 1.2 + r * 1.2, 70, 0xcfd6e0, gx - r * 3, (1.2 + r * 1.2) / 2, cz);
    for (let k = 0; k < 30; k++) { const z = cz - 33 + k * 2.3 + sr(-0.4, 0.4); if (sr() < 0.25) continue; B.sph(0.45, spick([0xff4f6d, 0x2fb5ff, 0xffd21a, 0x22c55e, 0xa855f7, 0xff9f1c, 0xffffff]), gx - r * 3, 1.2 + r * 1.2 + 0.6, z, 1, 1.2, 1, 0); }
  }
  B.box(18, 0.6, 72, 0xff4f9a, gx - 6, 8.4, cz);
  box(gx - 14, gx + 2, cz - 35, cz + 35);
  // race pad on connector road
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) B.box(2, 0.13, 2, (i + j) % 2 ? 0x111111 : 0xffffff, 92 - 5 + i * 2, 0.07, -40 - 3 + j * 2);
  B.box(1, 7, 1, 0xffd21a, 92 - 8, 3.5, -40); B.box(1, 7, 1, 0xffd21a, 92 + 8, 3.5, -40); B.box(17, 2.2, 0.8, 0xe63946, 92, 7, -40);
  circle(84, -40, 0.7); circle(100, -40, 0.7);
  // tyre stacks on the corners
  for (let k = 0; k < 14; k++) { const a = Math.PI + k / 13 * Math.PI; const x = cx + Math.cos(a) * (R + hw + 5), z = zn + Math.sin(a) * (R + hw + 5); for (let s = 0; s < 3; s++) B.add(at(new THREE.TorusGeometry(0.7, 0.35, 6, 10), x, 0.35 + s * 0.6, z, 0, Math.PI / 2), s % 2 ? 0xffffff : 0x222222); circle(x, z, 1.05, 2); }
  const mesh = B.chunks(mats.world, 90, true, true);
  // track stars
  for (let i = 6; i < n; i += 9) spots.stars.push([pts[i][0], 1.2, pts[i][1]]);
  return { mesh, pts };
}
