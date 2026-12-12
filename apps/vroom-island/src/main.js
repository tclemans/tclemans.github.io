import { THREE, Bucket, at, paint, merge, clamp, lerp, damp, wrapA, rnd, pick, starShape } from './util.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as WD from './world.js';
import { buildCar, MODELS, PLAYABLE, PAINTS, DRIVERS } from './cars.js';
import { A as AU, S, initAudio, engine, say, setMusic, setSound, suspend } from './audio.js';

const $ = id => document.getElementById(id);
const TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

// ================= Saved settings =================
const KEY = 'vroom-island-v1';
const DEF = { car: 'racer', paint: -1, driver: 'puppy', stars: 0, golden: [], limit: 15, rest: 60, xmas: 'december', steer: 'point', sound: true, music: true, voice: true, used: 0, restUntil: 0, races: 0, trophies: [0, 0, 0] };
let ST = { ...DEF };
try { Object.assign(ST, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { }
let saveT = 0;
function save() { try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) { } }
const XMAS = ST.xmas === 'always' || (ST.xmas === 'december' && new Date().getMonth() === 11);
AU.xmas = XMAS; AU.music = ST.music; AU.voice = ST.voice; AU.sound = ST.sound;
document.body.classList.toggle('xmas', XMAS);

// ================= Renderer / scene =================
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const DPR = window.devicePixelRatio || 1;
const Q = { level: 0, base: Math.min(DPR, TOUCH ? 1.6 : 2) };
renderer.setPixelRatio(Q.base);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene();
renderer.setClearColor(XMAS ? 0xd7ecff : 0xbfe9ff);
const SKY_H = XMAS ? 0xd7ecff : 0xbfe9ff, SKY_T = XMAS ? 0x7fb8f0 : 0x47a8f5;
scene.fog = new THREE.Fog(SKY_H, 160, 520);
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1400);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const hemi = new THREE.HemisphereLight(0xeaf6ff, XMAS ? 0x9fb5cc : 0x6fa84a, 1.15); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e0, 1.9);
sun.castShadow = true; sun.shadow.mapSize.set(TOUCH ? 1024 : 2048, TOUCH ? 1024 : 2048);
const sc = sun.shadow.camera; sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 260;
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);

// sky dome + clouds
{
  const g = new THREE.SphereGeometry(1100, 24, 16), p = g.attributes.position, col = [], a = new THREE.Color(SKY_H), b = new THREE.Color(SKY_T), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const t = clamp(p.getY(i) / 700, 0, 1); c.copy(a).lerp(b, Math.pow(t, 0.6)); col.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  var sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1; scene.add(sky);
  const cb = new Bucket();
  for (let k = 0; k < 16; k++) {
    const a2 = k / 16 * Math.PI * 2 + rnd(-0.1, 0.1), r = rnd(420, 640), x = Math.cos(a2) * r, z = Math.sin(a2) * r, y = rnd(90, 160);
    for (let j = 0; j < 5; j++) cb.sph(rnd(14, 26), 0xffffff, x + rnd(-30, 30), y + rnd(-6, 8), z + rnd(-14, 14), 1.4, 0.75, 1, 1);
  }
  var clouds = cb.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, emissive: 0x8899aa }));
  scene.add(clouds);
}

const mats = {
  world: new THREE.MeshLambertMaterial({ vertexColors: true }),
  bright: new THREE.MeshBasicMaterial({ vertexColors: true }),
  car: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.08 }),
  wheel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x24456e, roughness: 0.04, metalness: 0.4, transparent: true, opacity: 0.42 }),
  water: new THREE.MeshLambertMaterial({ color: 0x2db4ee, transparent: true, opacity: 0.86, emissive: 0x05304a }),
  red: new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff0000, emissiveIntensity: 0.4 }),
  blue: new THREE.MeshStandardMaterial({ color: 0x2050ff, emissive: 0x0030ff, emissiveIntensity: 0.4 }),
};
const W = WD.buildWorld(scene, mats, XMAS);
document.fonts && document.fonts.load('800 40px "Baloo 2"').finally(() => WD.buildSigns(scene));
for (const m of W.brushes) { m.material = mats.car; scene.add(m); }
W.windmill.material = mats.world; scene.add(W.windmill);
W.ferris.wheel.material = mats.car; scene.add(W.ferris.wheel);
for (const c of W.ferris.cars) { c.material = new THREE.MeshLambertMaterial({ color: c.userData.col }); scene.add(c); }
for (const m of W.padTops) { m.material = mats.car; scene.add(m); }

// ================= Particles =================
class Parts {
  constructor(n, geo, mat) {
    this.n = n; this.m = new THREE.InstancedMesh(geo, mat, n); this.m.frustumCulled = false;
    this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.size = new Float32Array(n); this.g = new Float32Array(n); this.rot = new Float32Array(n); this.grow = new Float32Array(n); this.i = 0;
    const c = new THREE.Color(1, 1, 1); for (let k = 0; k < n; k++) this.m.setColorAt(k, c);
    this.o = new THREE.Object3D(); this.c = new THREE.Color(); this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let k = 0; k < n; k++) this.m.setMatrixAt(k, this.zero);
    scene.add(this.m);
  }
  spawn(x, y, z, vx, vy, vz, life, size, col, g = 0, grow = 0) {
    const k = this.i; this.i = (this.i + 1) % this.n;
    this.p[k * 3] = x; this.p[k * 3 + 1] = y; this.p[k * 3 + 2] = z; this.v[k * 3] = vx; this.v[k * 3 + 1] = vy; this.v[k * 3 + 2] = vz;
    this.life[k] = life; this.max[k] = life; this.size[k] = size; this.g[k] = g; this.rot[k] = Math.random() * 6; this.grow[k] = grow;
    this.c.set(col); this.m.setColorAt(k, this.c); this.m.instanceColor.needsUpdate = true;
  }
  update(dt) {
    const o = this.o;
    for (let k = 0; k < this.n; k++) {
      if (this.life[k] <= 0) continue;
      this.life[k] -= dt;
      if (this.life[k] <= 0) { this.m.setMatrixAt(k, this.zero); continue; }
      const i = k * 3; this.v[i + 1] -= this.g[k] * dt;
      const dr = Math.exp(-1.5 * dt); this.v[i] *= dr; this.v[i + 2] *= dr;
      this.p[i] += this.v[i] * dt; this.p[i + 1] += this.v[i + 1] * dt; this.p[i + 2] += this.v[i + 2] * dt;
      const t = this.life[k] / this.max[k], s = this.size[k] * (this.grow[k] ? (1 + (1 - t) * this.grow[k]) * Math.min(1, t * 3) : Math.min(1, t * 2.5));
      this.rot[k] += dt * 5;
      o.position.set(this.p[i], this.p[i + 1], this.p[i + 2]); o.rotation.set(this.rot[k], this.rot[k] * 0.7, 0); o.scale.setScalar(s);
      o.updateMatrix(); this.m.setMatrixAt(k, o.matrix);
    }
    this.m.instanceMatrix.needsUpdate = true;
  }
}
const puffs = new Parts(220, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.85 }));
const sparks = new Parts(360, new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial());
const confetti = new Parts(300, new THREE.PlaneGeometry(1, 0.6), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
const RAINBOW = [0xff3b3b, 0xff9f1c, 0xffd21a, 0x3bd16f, 0x2fb5ff, 0x9b5cf6];
function burst(x, y, z, n = 14, cols = RAINBOW, sp = 8, size = 0.35) {
  for (let k = 0; k < n; k++) sparks.spawn(x, y, z, rnd(-sp, sp), rnd(sp * 0.3, sp * 1.2), rnd(-sp, sp), rnd(0.5, 0.9), size * rnd(0.7, 1.3), pick(cols), 14);
}
function confettiAt(x, y, z, n = 120) { for (let k = 0; k < n; k++) confetti.spawn(x + rnd(-3, 3), y + rnd(0, 3), z + rnd(-3, 3), rnd(-9, 9), rnd(6, 16), rnd(-9, 9), rnd(1.8, 3), rnd(0.35, 0.55), pick(RAINBOW), 9); }
function puff(x, y, z, col = 0xffffff, n = 1, sp = 1.5, size = 0.6) { for (let k = 0; k < n; k++) puffs.spawn(x + rnd(-0.4, 0.4), y, z + rnd(-0.4, 0.4), rnd(-sp, sp), rnd(0.5, 2.5), rnd(-sp, sp), rnd(0.5, 0.9), size, col, -0.5, 1.4); }

// snow
let snow = null;
if (XMAS) {
  const n = 1400, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { p[i * 3] = rnd(-70, 70); p[i * 3 + 1] = rnd(0, 50); p[i * 3 + 2] = rnd(-70, 70); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const cv = document.createElement('canvas'); cv.width = cv.height = 32; const x = cv.getContext('2d');
  const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
  snow = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.45, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, fog: true }));
  snow.frustumCulled = false; scene.add(snow);
}

// ================= Collectibles =================
const starGeo = new THREE.ExtrudeGeometry(starShape(0.8, 0.36), { depth: 0.22, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 }); starGeo.center();
const goldMat = new THREE.MeshStandardMaterial({ color: 0xffcc1a, emissive: 0x7a4b00, emissiveIntensity: 0.6, metalness: 0.55, roughness: 0.25 });
const stars = WD.spots.stars.map(p => ({ x: p[0], y: p[1], z: p[2], ox: p[0], oy: p[1], oz: p[2], on: true, t: 0 }));
const starMesh = new THREE.InstancedMesh(starGeo, goldMat, stars.length); starMesh.castShadow = false; scene.add(starMesh);
starMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

const balGeo = merge([paint(new THREE.SphereGeometry(1, 16, 12).scale(1, 1.18, 1), 0xffffff), paint(at(new THREE.ConeGeometry(0.22, 0.3, 8), 0, -1.25, 0, 0, Math.PI), 0xffffff), paint(at(new THREE.CylinderGeometry(0.02, 0.02, 3, 4), 0, -2.8, 0), 0xffffff)]);
const balloons = WD.spots.balloons.map((p, i) => ({ x: p[0], y: Math.max(p[1], WD.terrainH(p[0], p[2]) + 3), z: p[2], on: true, t: 0, c: RAINBOW[i % 6] }));
const balMesh = new THREE.InstancedMesh(balGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.0 }), balloons.length);
balloons.forEach((b, i) => balMesh.setColorAt(i, new THREE.Color(b.c))); scene.add(balMesh);

const boxGeo = (() => { const b = new Bucket(); b.box(1.7, 1.7, 1.7, 0xffffff, 0, 0, 0); b.box(1.76, 1.76, 0.36, 0xffe680, 0, 0, 0); b.box(0.36, 1.76, 1.76, 0xffe680, 0, 0, 0); b.sph(0.32, 0xffe680, -0.25, 1.0, 0, 1.2, 0.7, 0.7); b.sph(0.32, 0xffe680, 0.25, 1.0, 0, 1.2, 0.7, 0.7); return merge(b.list); })();
const boxes = WD.spots.boxes.map(p => ({ x: p[0], y: WD.terrainH(p[0], p[2]) + 1.4, z: p[2], on: true, t: 0 }));
const boxMesh = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, emissive: 0x222222 }), boxes.length);
boxes.forEach((b, i) => boxMesh.setColorAt(i, new THREE.Color(RAINBOW[i % 6]))); boxMesh.castShadow = true; scene.add(boxMesh);

const beamMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
const golden = WD.spots.golden.map((g, i) => {
  const grp = new THREE.Group(); grp.position.set(...g.p);
  const s = new THREE.Mesh(starGeo, goldMat); s.scale.setScalar(2.2); grp.add(s);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.1, 90, 10, 1, true), beamMat); beam.position.y = 45; grp.add(beam);
  const found = ST.golden.includes(i); grp.visible = !found; scene.add(grp);
  return { ...g, i, grp, s, found };
});
const rings = WD.spots.rings.map(r => {
  const b = new Bucket(); const segs = 6;
  for (let k = 0; k < segs; k++) { const t = new THREE.TorusGeometry(r.r, 0.32, 8, 12, Math.PI * 2 / segs); t.rotateZ(k * Math.PI * 2 / segs); b.add(t, RAINBOW[k]); }
  const m = b.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0x333333, roughness: 0.3 }));
  m.position.set(...r.p); m.rotation.y = r.yaw; scene.add(m);
  return { ...r, m, cd: 0, nx: Math.sin(r.yaw), nz: Math.cos(r.yaw) };
});

// ================= Cars =================
const SHIRTS = [0x2fb5ff, 0xff4f6d, 0x22c55e, 0xffd21a, 0xa855f7];
function carOpts(id, paintIx, driver) { const M = MODELS[id]; return { color: paintIx >= 0 ? PAINTS[paintIx] : (M.base ?? PAINTS[M.paint]), driver, xmas: XMAS, shirt: SHIRTS[DRIVERS.findIndex(d => d.id === driver) % 5] }; }
const START = { x: -127, z: 2.5, yaw: Math.PI / 2 };
const P = { x: START.x, y: 0, z: START.z, yaw: START.yaw, speed: 0, vy: 0, grounded: true, air: 0, kx: 0, kz: 0, pitch: 0, roll: 0, yawRate: 0, trick: null, scale: 1, power: null, powerT: 0, boost: 0, squash: 0, inWater: false, wash: 0, sparkle: 0 };
let car = null;
function setPlayerCar() {
  if (car) scene.remove(car.root);
  car = buildCar(ST.car, carOpts(ST.car, ST.paint, ST.driver), mats);
  scene.add(car.root);
}
setPlayerCar();

// AI racers
const RACERS = [
  { id: 'racer', paint: 4, driver: 'kitten' }, { id: 'buggy', paint: 3, driver: 'dino' }, { id: 'racer', paint: 6, driver: 'bunny' },
].map((r, i) => {
  const c = buildCar(r.id, carOpts(r.id, r.paint, r.driver), mats); scene.add(c.root);
  const k = (i * 40) % WD.trackPts.length;
  return { car: c, x: WD.trackPts[k][0], z: WD.trackPts[k][1], y: 0, vy: 0, yaw: 0, speed: 0, idx: k, lap: 0, lane: (i - 1) * 4.5, grounded: true, air: 0, pitch: 0, roll: 0, kx: 0, kz: 0, done: false, skill: 1 - i * 0.04, yawRate: 0 };
});

// Traffic
function loopPts(corners, lane) {
  const out = [];
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, rx = -dz, rz = dx;
    for (let d = 8; d < len - 8; d += 3) out.push([a[0] + dx * d - rx * lane, a[1] + dz * d - rz * lane]);
  }
  const L = [0]; for (let i = 1; i <= out.length; i++) L.push(L[i - 1] + Math.hypot(out[i % out.length][0] - out[i - 1][0], out[i % out.length][1] - out[i - 1][1]));
  return { pts: out, L, total: L[out.length] };
}
const LOOPS = [
  loopPts([[-210, -210], [0, -210], [0, 0], [-210, 0]], 3),
  loopPts([[-210, -70], [-210, -140], [0, -140], [0, -70]], 3),
  loopPts([[-140, -140], [-140, -70], [-70, -70], [-70, -140]], 3),
];
const TRAFFIC_MODELS = ['sedan', 'taxi', 'bus', 'sedan', 'icecream', 'police', 'sedan', 'taxi', 'fire'];
const traffic = [];
[[0, 0], [0, 0.25], [0, 0.5], [0, 0.75], [1, 0.1], [1, 0.6], [2, 0.3], [2, 0.8]].forEach(([li, f], i) => {
  const id = TRAFFIC_MODELS[i], c = buildCar(id, { color: id === 'sedan' ? pick([0xe8262b, 0x2fc65a, 0x1fb6ff, 0x9b5cf6, 0xff5fa8, 0xf5f5f5]) : undefined, driver: pick(DRIVERS).id, xmas: XMAS, shirt: pick(SHIRTS) }, mats);
  scene.add(c.root);
  traffic.push({ car: c, loop: LOOPS[li], s: LOOPS[li].total * f, v: 0, ox: 0, oz: 0, ovx: 0, ovz: 0, y: 0, vy: 0, spin: 0, spinV: 0, hold: 0, x: 0, z: 0, yaw: 0, grounded: true, air: 0, pitch: 0, roll: 0, yawRate: 0 });
});
function loopSample(lp, s) {
  s = ((s % lp.total) + lp.total) % lp.total;
  let lo = 0, hi = lp.pts.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (lp.L[m] <= s) lo = m; else hi = m - 1; }
  const a = lp.pts[lo], b = lp.pts[(lo + 1) % lp.pts.length], t = (s - lp.L[lo]) / (lp.L[lo + 1] - lp.L[lo] || 1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[0] - a[0], b[1] - a[1])];
}

// ================= Physics helpers =================
const G = 32;
function vertical(o, dt) {
  const g = WD.groundAt(o.x, o.z);
  const wasAir = !o.grounded, vyBefore = o.vy;
  o.vy -= G * dt; o.y += o.vy * dt;
  let landed = 0;
  if (o.y <= g + 0.02) {
    const gPrev = o.gPrev ?? g;
    if (wasAir && o.air > 0.22) landed = -vyBefore;
    o.y = g; o.vy = clamp((g - gPrev) / dt, -40, 40); if (o.vy < 0) o.vy *= 0.6;
    o.grounded = true; o.air = 0;
  } else { o.grounded = o.y - g < 0.12; if (!o.grounded) o.air += dt; }
  o.gPrev = g;
  return landed;
}
function collide(o, rad, dt) {
  let hit = 0;
  for (const s of WD.near(o.x, o.z)) {
    if (o.y > s.top - 0.3) continue;
    let nx, nz, d;
    if (s.box) {
      const cx = clamp(o.x, s.x0, s.x1), cz = clamp(o.z, s.z0, s.z1);
      nx = o.x - cx; nz = o.z - cz; d = Math.hypot(nx, nz);
      if (d >= rad) continue;
      if (d < 1e-4) { // inside: push out along the shortest side
        const l = o.x - s.x0, r = s.x1 - o.x, t = o.z - s.z0, b = s.z1 - o.z, m = Math.min(l, r, t, b);
        if (m === l) { nx = -1; nz = 0; d = -l; } else if (m === r) { nx = 1; nz = 0; d = -r; } else if (m === t) { nx = 0; nz = -1; d = -t; } else { nx = 0; nz = 1; d = -b; }
      } else { nx /= d; nz /= d; }
    } else {
      nx = o.x - s.cx; nz = o.z - s.cz; d = Math.hypot(nx, nz);
      if (d >= rad + s.r) continue; d -= s.r; if (d < 1e-4 && d > -1e-4) { nx = 1; nz = 0; } else { const l = Math.hypot(nx, nz); nx /= l; nz /= l; }
    }
    const push = rad - d; o.x += nx * push; o.z += nz * push;
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), into = -(fx * nx + fz * nz) * o.speed;
    if (into > 0) { hit = Math.max(hit, into); o.speed *= into > 6 ? 0.45 : 0.85; o.kx += nx * into * 0.35; o.kz += nz * into * 0.35; }
  }
  const r = WD.islandR(o.x, o.z);
  if (r > WD.LIMIT) { const k = WD.LIMIT / r; const ox = o.x, oz = o.z; o.x *= k; o.z *= k; o.kx += (o.x - ox) * 8; o.kz += (o.z - oz) * 8; o.speed *= 0.9; hit = Math.max(hit, 3); }
  return hit;
}
function stepMove(o, rad, dt) {
  const vx = Math.sin(o.yaw) * o.speed + o.kx, vz = Math.cos(o.yaw) * o.speed + o.kz;
  const n = Math.max(1, Math.ceil(Math.hypot(vx, vz) * dt / 0.9));
  let hit = 0;
  for (let i = 0; i < n; i++) {
    const px = o.x, pz = o.z;
    o.x += vx * dt / n; o.z += vz * dt / n;
    const g = WD.groundAt(o.x, o.z);
    if (g - o.y > 0.9) { o.x = px; o.z = pz; hit = Math.max(hit, Math.abs(o.speed)); o.kx -= Math.sin(o.yaw) * Math.abs(o.speed) * 0.3; o.kz -= Math.cos(o.yaw) * Math.abs(o.speed) * 0.3; o.speed *= -0.2; break; }
    hit = Math.max(hit, collide(o, rad, dt));
  }
  const k = Math.exp(-3.5 * dt); o.kx *= k; o.kz *= k;
  return hit;
}
function attitude(o, dt, len) {
  let tp, tr;
  if (o.grounded) {
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), h = len * 0.4;
    const gf = WD.groundAt(o.x + fx * h, o.z + fz * h), gb = WD.groundAt(o.x - fx * h, o.z - fz * h);
    const gl = WD.groundAt(o.x + fz * 0.9, o.z - fx * 0.9), gr = WD.groundAt(o.x - fz * 0.9, o.z + fx * 0.9);
    tp = -Math.atan2(gf - gb, h * 2); tr = Math.atan2(gl - gr, 1.8) + clamp(o.yawRate * o.speed * 0.006, -0.12, 0.12);
    o.pitch = damp(o.pitch, tp, 14, dt); o.roll = damp(o.roll, tr, 10, dt);
  } else {
    tp = -Math.atan2(o.vy, Math.max(8, Math.abs(o.speed))) * 0.7;
    o.pitch = damp(o.pitch, tp, 3, dt); o.roll = damp(o.roll, 0, 3, dt);
  }
}
function placeCar(c, o, dt, steer = 0) {
  c.root.position.set(o.x, o.y, o.z); c.root.rotation.y = o.yaw;
  c.tilt.rotation.set(o.pitch, 0, o.roll);
  for (const w of c.wheels) { w.w.rotation.x += o.speed / w.r * dt; if (w.front) w.pv.rotation.y = steer; }
}

// ================= Input =================
const IN = { jx: 0, jy: 0, joy: false, keys: {}, hop: false };
const joyEl = $('joy'), knob = $('knob');
let joyId = null, joyX = 0, joyY = 0;
const JR = () => Math.min(70, innerWidth * 0.14 + 20);
$('touch').addEventListener('pointerdown', e => {
  if (state !== 'play' || joyId !== null) return;
  initAudio(); joyId = e.pointerId; joyX = e.clientX; joyY = e.clientY;
  joyEl.style.transform = `translate(${joyX}px,${joyY}px)`; joyEl.classList.add('on'); knob.style.transform = 'translate(-50%,-50%)';
  IN.joy = true; IN.jx = 0; IN.jy = 0;
  try { e.target.setPointerCapture(e.pointerId); } catch (er) { }
});
addEventListener('pointermove', e => {
  if (e.pointerId !== joyId) return;
  let dx = e.clientX - joyX, dy = e.clientY - joyY; const r = JR(), d = Math.hypot(dx, dy);
  if (d > r) { // drag the base along so it never gets stuck
    joyX += dx * (1 - r / d); joyY += dy * (1 - r / d); dx = e.clientX - joyX; dy = e.clientY - joyY;
    joyEl.style.transform = `translate(${joyX}px,${joyY}px)`;
  }
  IN.jx = dx / r; IN.jy = -dy / r;
  knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
});
const joyEnd = e => { if (e.pointerId !== joyId) return; joyId = null; IN.joy = false; IN.jx = IN.jy = 0; joyEl.classList.remove('on'); };
addEventListener('pointerup', joyEnd); addEventListener('pointercancel', joyEnd);
addEventListener('keydown', e => {
  IN.keys[e.code] = true; initAudio();
  if (state === 'play') {
    if (e.code === 'Space') { e.preventDefault(); hop(); }
    if (e.code === 'KeyH') honk();
  }
});
addEventListener('keyup', e => { IN.keys[e.code] = false; });
function press(el, fn) { el.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); initAudio(); el.classList.add('down'); fn(); }); const up = () => el.classList.remove('down'); el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up); }
press($('btnHop'), () => hop());
press($('btnHonk'), () => honk());

// ================= HUD helpers =================
const popsEl = $('pops'), toastEl = $('toast');
const _v = new THREE.Vector3();
function pop(text, x, y, z, cls = '') {
  _v.set(x, y, z).project(camera); if (_v.z > 1) return;
  const d = document.createElement('div'); d.className = 'pop ' + cls; d.textContent = text;
  d.style.left = ((_v.x + 1) / 2 * innerWidth) + 'px'; d.style.top = ((1 - _v.y) / 2 * innerHeight) + 'px';
  popsEl.appendChild(d); setTimeout(() => d.remove(), 1100);
}
let toastT = 0;
function toast(text, sub = '', ms = 1600, cls = '') {
  toastEl.innerHTML = ''; const a = document.createElement('b'); a.textContent = text; toastEl.appendChild(a);
  if (sub) { const s = document.createElement('span'); s.textContent = sub; toastEl.appendChild(s); }
  toastEl.className = 'show ' + cls; toastT = ms / 1000;
}
function setStars() { $('starN').textContent = ST.stars; }
function setGold() { $('goldN').textContent = ST.golden.length + '/' + golden.length; }
setStars(); setGold();

// ================= Actions =================
const TRICKS = ['spin', 'flip', 'roll'];
let trickN = 0;
function hop() {
  if (state !== 'play') return;
  if (P.grounded) {
    P.vy = P.power === 'bouncy' ? 17 : 12.5; P.grounded = false; P.air = 0.01; P.squash = 1; S.hop();
    if (P.power !== 'bouncy') puff(P.x, P.y + 0.2, P.z, XMAS ? 0xffffff : 0xe8f5d0, 3, 2.5, 0.4);
  } else if (!P.trick && P.air > 0.05 && P.y - WD.groundAt(P.x, P.z) > 1.6) {
    P.trick = { type: TRICKS[trickN++ % 3], t: 0 }; S.trick();
  }
}
function honk() {
  if (state !== 'play') return;
  const M = car.M, kind = M.honk || (car.id === 'police' ? 'wail' : 'horn');
  S.honk(kind); pop(kind === 'jingle' ? '♪ ♫' : 'Beep beep!', P.x, P.y + 3.4, P.z, 'honk');
  // traffic hops out of the way a little
  for (const t of traffic) if (Math.hypot(t.x - P.x, t.z - P.z) < 18 && t.grounded) { t.vy = 7; t.grounded = false; }
}
function addStars(n, x, y, z) {
  ST.stars += n; setStars(); $('stars').classList.remove('bump'); void $('stars').offsetWidth; $('stars').classList.add('bump');
}
const POWERS = {
  rocket: { name: 'Rocket!', t: 5, col: '#ff6a2b' }, giant: { name: 'Giant car!', t: 9, col: '#9b5cf6' },
  bouncy: { name: 'Bouncy!', t: 9, col: '#ff4f9a' }, rainbow: { name: 'Rainbow!', t: 10, col: '#2fb5ff' }, magnet: { name: 'Star magnet!', t: 10, col: '#ffcc1a' },
};
let lastPower = '';
function givePower() {
  let k; do k = pick(Object.keys(POWERS)); while (k === lastPower); lastPower = k;
  P.power = k; P.powerT = POWERS[k].t; if (k === 'rocket') { P.boost = 5; S.whoosh(); }
  S.power(); say(POWERS[k].name); toast(POWERS[k].name, '', 1300, 'pw');
  const b = $('power'); b.dataset.p = k; b.className = 'on'; b.style.setProperty('--c', POWERS[k].col);
}

// ================= Race =================
const TP = WD.trackPts, TN = TP.length;
const R = { st: 'idle', t: 0, cd: 0, order: [], p: null };
function nearestIdx(x, z, from, win = 20) {
  let best = from, bd = 1e9;
  for (let k = -win; k <= win; k++) { const i = (from + k + TN) % TN, d = (TP[i][0] - x) ** 2 + (TP[i][1] - z) ** 2; if (d < bd) { bd = d; best = i; } }
  return [best, Math.sqrt(bd)];
}
function progressOf(o) { return o.lap * TN + o.idx; }
function trackAdvance(o) {
  const [ni] = nearestIdx(o.x, o.z, o.idx);
  if (ni < o.idx - TN / 2) o.lap++; else if (ni > o.idx + TN / 2) o.lap--;
  o.idx = ni;
}
const LAPS = 2;
function startRace() {
  R.st = 'count'; R.t = 3.6; R.order = []; R.shown = -1; $('posN').textContent = 'Ready'; $('lapN').textContent = 1;
  const cz = WD.TRACK.cz, x = WD.TRACK.cx - WD.TRACK.R;
  Object.assign(P, { x: x + 2, z: cz + 8, yaw: Math.PI, speed: 0, kx: 0, kz: 0, vy: 0, y: 0, power: null, boost: 0 }); $('power').className = '';
  P.lap = -1; P.idx = TN - 4;
  RACERS.forEach((r, i) => Object.assign(r, { x: x + [-6, -2, 6][i], z: cz + 8, yaw: Math.PI, speed: 0, kx: 0, kz: 0, lap: -1, idx: TN - 5, done: false, y: 0 }));
  camYaw = Math.PI; S.beep(false); say('Race time! Ready?', true);
  $('raceHud').className = 'on';
}
function updateRace(dt) {
  if (R.cd > 0) R.cd -= dt;
  if (R.st === 'idle') {
    if (R.cd <= 0 && Math.abs(P.x - 92) < 8 && Math.abs(P.z + 40) < 4 && state === 'play') startRace();
    return;
  }
  if (R.st === 'count') {
    R.t -= dt; const n = Math.ceil(R.t - 0.6);
    if (n !== R.shown && n >= 0) { R.shown = n; if (n > 0) { toast(String(n), '', 800, 'count'); S.beep(false); say(String(n), true); } else { toast('Go!', '', 900, 'count'); S.beep(true); say('Go!', true); } }
    if (R.t <= 0.6) { R.st = 'run'; R.t = 0; }
    return;
  }
  if (R.st === 'run' || R.st === 'done') {
    trackAdvance(P);
    for (const r of RACERS) trackAdvance(r);
    const pp = progressOf(P);
    const all = [{ me: true, p: pp }, ...RACERS.map(r => ({ me: false, p: progressOf(r), done: r.done, ft: r.ft }))];
    const place = R.st === 'done' ? R.place : 1 + RACERS.filter(r => r.done || progressOf(r) > pp).length;
    $('lapN').textContent = Math.min(LAPS, Math.max(1, P.lap + 1)); $('posN').textContent = R.t < 4 && R.st === 'run' ? 'Go!' : ['1st', '2nd', '3rd', '4th'][place - 1];
    for (const r of RACERS) if (!r.done && progressOf(r) >= LAPS * TN) { r.done = true; R.order.push(r); }
    if (R.st === 'run' && pp >= LAPS * TN) {
      R.st = 'done'; R.place = 1 + R.order.length; finishRace(R.place);
    }
    if (R.st === 'run' && P.lap === LAPS - 1 && !R.lastLap) { R.lastLap = true; toast('Last lap!', '', 1200); say('Last lap!'); }
    if (R.st === 'run') R.t += dt;
    if (R.st === 'run' && R.t > 150) { R.st = 'idle'; R.cd = 6; $('raceHud').className = ''; toast('Race over', 'Drive back to the checkered start to race again', 2200); }
  }
}
function finishRace(place) {
  R.lastLap = false;
  ST.races++; ST.trophies[place - 1 > 2 ? 2 : place - 1]++; save();
  S.cheer(); confettiAt(P.x, P.y + 2, P.z, 160);
  const words = ['You won!', 'Second place!', 'Third place!', 'Great racing!'][place - 1];
  say(words + (place > 1 ? ' Great racing!' : ''), true);
  addStars(10 - place * 2);
  const el = $('result'); el.className = 'on p' + place;
  $('resTitle').textContent = words; $('resPlace').textContent = ['1st', '2nd', '3rd', '4th'][place - 1];
  setTimeout(() => { el.className = ''; R.st = 'idle'; R.cd = 8; $('raceHud').className = ''; }, 4200);
}
function updateRacers(dt) {
  const racing = R.st === 'run' || R.st === 'done', counting = R.st === 'count';
  const pp = progressOf(P);
  for (const r of RACERS) {
    if (counting) { r.speed = 0; }
    else {
      const [ni, dist] = nearestIdx(r.x, r.z, r.idx, 12); if (!racing) { if (ni < r.idx - TN / 2) r.lap++; r.idx = ni; }
      const tgt = TP[(r.idx + 4) % TN], nxt = TP[(r.idx + 5) % TN];
      const tx = nxt[0] - tgt[0], tz = nxt[1] - tgt[1], tl = Math.hypot(tx, tz);
      const gx = tgt[0] + (-tz / tl) * r.lane, gz = tgt[1] + (tx / tl) * r.lane;
      const want = Math.atan2(gx - r.x, gz - r.z), d = wrapA(want - r.yaw);
      r.yawRate = clamp(d * 3, -2.2, 2.2); r.yaw += r.yawRate * dt;
      let top = 17;
      if (racing && !r.done) {
        const gap = progressOf(r) - pp; // waypoints ahead of the player (3 m each)
        top = 25 * r.skill * clamp(1 - gap / 40, 0.35, 1.12);
      } else if (r.done) top = 9;
      if (dist > 14) top = Math.min(top, 14);
      r.speed = damp(r.speed, top, 1.2, dt);
    }
    stepMove(r, r.car.rad, dt);
    const l = vertical(r, dt); if (l > 12) puff(r.x, r.y, r.z, 0xffffff, 4);
    attitude(r, dt, r.car.len); placeCar(r.car, r, dt, clamp(r.yawRate * 0.25, -0.5, 0.5));
  }
}

// ================= Traffic =================
function updateTraffic(dt) {
  for (const t of traffic) {
    const [bx, bz, byaw] = loopSample(t.loop, t.s);
    // stop if the player is just in front
    const fx = Math.sin(byaw), fz = Math.cos(byaw), dx = P.x - bx, dz = P.z - bz, ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
    const blocked = ahead > 0 && ahead < 9 + car.rad * P.scale && side < 3 * P.scale;
    if (t.hold > 0) t.hold -= dt;
    t.v = damp(t.v, blocked || t.hold > 0 ? 0 : (t.car.id === 'bus' ? 7 : 9.5), blocked ? 6 : 1.2, dt);
    t.s += t.v * dt;
    // knock offsets spring back
    t.ox += t.ovx * dt; t.oz += t.ovz * dt; const k = Math.exp(-2.4 * dt); t.ovx *= k; t.ovz *= k;
    if (t.hold <= 0) { t.ox = damp(t.ox, 0, 1.5, dt); t.oz = damp(t.oz, 0, 1.5, dt); }
    t.spin += t.spinV * dt; t.spinV *= Math.exp(-2 * dt); if (t.hold <= 0) t.spin = damp(t.spin, Math.round(t.spin / (Math.PI * 2)) * Math.PI * 2, 2, dt);
    t.x = bx + t.ox; t.z = bz + t.oz; t.yaw = byaw + t.spin; t.speed = t.v;
    vertical(t, dt);
    attitude(t, dt, t.car.len);
    t.car.root.position.set(t.x, t.y, t.z); t.car.root.rotation.y = t.yaw; t.car.tilt.rotation.set(t.pitch, 0, t.roll);
    for (const w of t.car.wheels) w.w.rotation.x += t.v / w.r * dt;
    if (t.car.bar) { const on = (performance.now() / 250 | 0) % 2; t.car.bar.r.material.emissiveIntensity = on ? 1.6 : 0.1; t.car.bar.b.material.emissiveIntensity = on ? 0.1 : 1.6; }
  }
}
function bumpCars(dt) {
  const pr = car.rad * P.scale;
  for (const t of [...traffic, ...RACERS]) {
    const dx = t.x - P.x, dz = t.z - P.z, d = Math.hypot(dx, dz), rr = pr + t.car.rad;
    if (d >= rr || Math.abs(t.y - P.y) > 2.5 * P.scale) continue;
    const nx = dx / (d || 1), nz = dz / (d || 1), push = rr - d;
    const rel = Math.max(0, (Math.sin(P.yaw) * nx + Math.cos(P.yaw) * nz) * P.speed);
    const isT = traffic.includes(t);
    if (isT) {
      t.ox += nx * push * 0.7; t.oz += nz * push * 0.7; P.x -= nx * push * 0.3; P.z -= nz * push * 0.3;
      if (rel > 5 || P.scale > 1.3) {
        const f = (rel * 0.7 + 4) * (P.scale > 1.3 ? 2.2 : 1);
        t.ovx += nx * f; t.ovz += nz * f; t.vy = Math.min(16, 4 + f * 0.4); t.grounded = false; t.spinV = (Math.random() < 0.5 ? -1 : 1) * (4 + f * 0.2); t.hold = 2.2;
        P.speed *= P.scale > 1.3 ? 0.95 : 0.7; S.boing(); burst(t.x, t.y + 1.5, t.z, 10, [0xffffff, 0xffd21a], 6, 0.3);
        pop(pick(['Boing!', 'Bonk!', 'Oops!', 'Wheee!']), t.x, t.y + 3, t.z);
      }
    } else {
      t.x += nx * push * 0.5; t.z += nz * push * 0.5; P.x -= nx * push * 0.5; P.z -= nz * push * 0.5;
      if (rel > 4) { t.kx += nx * rel * 0.5; t.kz += nz * rel * 0.5; P.speed *= 0.85; S.bonk(); }
    }
  }
}

// ================= Player update =================
let camYaw = START.yaw, camY = 6, shake = 0;
function updatePlayer(dt) {
  const M = car.M;
  // --- input ---
  let thr = 0, steerTo = null, steer = 0;
  const K = IN.keys, kUp = K.ArrowUp || K.KeyW, kDn = K.ArrowDown || K.KeyS, kL = K.ArrowLeft || K.KeyA, kR = K.ArrowRight || K.KeyD;
  const locked = R.st === 'count';
  if (kUp || kDn || kL || kR) { thr = kUp ? 1 : kDn ? -1 : 0; steer = (kL ? 1 : 0) - (kR ? 1 : 0); }
  else if (IN.joy) {
    const mag = Math.min(1, Math.hypot(IN.jx, IN.jy));
    if (mag > 0.18) {
      if (ST.steer === 'point') {
        const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
        const wx = fx * IN.jy + rx * IN.jx, wz = fz * IN.jy + rz * IN.jx;
        steerTo = Math.atan2(wx, wz); thr = Math.min(1, (mag - 0.18) / 0.6 + 0.35);
      } else { steer = clamp(-IN.jx * 1.4, -1, 1); thr = clamp(IN.jy * 1.4, -1, 1); }
    }
  }
  if (locked) { thr = 0; steer = 0; steerTo = null; }
  // --- steering ---
  const grip = P.grounded ? clamp(0.45 + Math.abs(P.speed) / 9, 0, 1) : 0.3;
  const TURN = 2.5 * (P.scale > 1.3 ? 0.8 : 1);
  let yr = 0;
  if (steerTo !== null) {
    const d = wrapA(steerTo - P.yaw);
    yr = clamp(d * 4, -TURN * grip, TURN * grip);
    if (Math.abs(d) > 1.9) thr *= 0.55;
  } else if (steer) yr = steer * TURN * grip * (P.speed < -0.5 ? -1 : 1);
  P.yawRate = damp(P.yawRate, yr, 10, dt); P.yaw += P.yawRate * dt;
  // --- speed ---
  P.inWater = P.y < -0.6;
  let maxS = 24 * M.speed * (P.scale > 1.3 ? 1.1 : 1);
  if (P.boost > 0) maxS = 40;
  if (P.inWater) maxS *= 0.45;
  if (P.grounded) {
    if (thr > 0.05) { const tgt = thr * maxS; P.speed += clamp(tgt - P.speed, -14 * dt, (P.speed < 0 ? 30 : 15) * dt); }
    else if (thr < -0.05) { P.speed -= (P.speed > 0 ? 28 : 10) * dt; P.speed = Math.max(P.speed, -9); }
    else P.speed -= Math.sign(P.speed) * Math.min(Math.abs(P.speed), 9 * dt);
  }
  if (P.boost > 0) { P.boost -= dt; P.speed = Math.max(P.speed, 38); }
  // --- move ---
  const px = P.x, pz = P.z;
  const hit = stepMove(P, car.rad * P.scale, dt);
  if (hit > 9) { S.bonk(); shake = 0.25; burst(P.x + Math.sin(P.yaw) * 2, P.y + 1.5, P.z + Math.cos(P.yaw) * 2, 6, [0xffffff, 0xffd21a], 4, 0.3); pop(pick(['Bonk!', 'Oops!', 'Boing!']), P.x, P.y + 3, P.z); }
  // pads
  if (P.grounded) {
    for (const b of WD.bouncePads) if (Math.hypot(P.x - b.x, P.z - b.z) < b.r && P.y < 1) { P.vy = 27; P.grounded = false; P.air = 0.01; S.boing(); b.sq = 1; pop('Boing!', P.x, P.y + 3, P.z, 'big'); say('Boing!'); }
    for (const b of WD.boostPads) if (Math.abs(P.x - b.x) < 3.5 && Math.abs(P.z - b.z) < 3.5 && P.y < 1) { if (P.boost <= 0.2) { S.whoosh(); pop('Zoom!', P.x, P.y + 3, P.z); } P.boost = Math.max(P.boost, 1.3); }
  }
  if (P.power === 'bouncy' && P.grounded && P.speed > 3) { P.vy = 11; P.grounded = false; P.air = 0.01; S.boing(); }
  // --- vertical ---
  const wasAir = P.air;
  const landed = vertical(P, dt);
  if (landed > 0) {
    P.squash = Math.min(1, landed / 18);
    if (landed > 13) { S.land(true); shake = Math.min(0.5, landed / 50); puff(P.x, P.y + 0.3, P.z, XMAS ? 0xffffff : 0xf0e6c8, 10, 5, 0.9); }
    else S.land(false);
    if (wasAir > 1.1) { const w = pick(['Super jump!', 'Wow!', 'Awesome!', 'Big air!']); toast(w, '', 1100); say(w); addStars(2); burst(P.x, P.y + 1, P.z, 18); }
    if (P.trick) { // landed mid-trick: just finish it smoothly
      P.trick = null;
    }
  }
  if (P.trick) {
    P.trick.t += dt / 0.75;
    if (P.trick.t >= 1) { const w = pick(['Cool trick!', 'Wow!', 'Spin-tastic!', 'Amazing!']); pop(w, P.x, P.y + 3, P.z, 'big'); say(w); addStars(3); burst(P.x, P.y + 1, P.z, 16); P.trick = null; }
  }
  // water
  const surf = WD.surfaceAt(P.x, P.z);
  if ((surf === 'water' && P.y < -0.5) || (surf === 'pool' && P.y < 0.6)) {
    if (!P.wet && Math.abs(P.speed) > 4) { S.splash(); for (let k = 0; k < 18; k++) sparks.spawn(P.x, P.y + 0.5, P.z, rnd(-6, 6), rnd(5, 11), rnd(-6, 6), 0.8, 0.3, 0xbfeaff, 18); }
    P.wet = true;
    if (Math.abs(P.speed) > 3 && Math.random() < 0.6) sparks.spawn(P.x + rnd(-1, 1), P.y + 0.3, P.z + rnd(-1, 1), rnd(-3, 3), rnd(3, 6), rnd(-3, 3), 0.6, 0.25, 0xd6f4ff, 18);
  } else P.wet = false;
  // dust on sand / dirt
  if (P.grounded && Math.abs(P.speed) > 12 && (surf === 'sand' || (XMAS && surf === 'grass' && !(P.x > 40 && P.x < 205 && P.z > 40 && P.z < 212))) && Math.random() < 0.3) puff(P.x - Math.sin(P.yaw) * 2.4, P.y + 0.15, P.z - Math.cos(P.yaw) * 2.4, XMAS && surf === 'grass' ? 0xf4f8ff : 0xf3dca0, 1, 0.8, 0.3);
  // car wash
  const w = W.wash;
  if (P.x > w.x0 && P.x < w.x1 && P.z > w.z0 && P.z < w.z1) {
    if (!P.inWash) { P.inWash = true; S.wash(); pop('Bubbles!', P.x, P.y + 3, P.z, 'big'); }
    for (let k = 0; k < 3; k++) puffs.spawn(P.x + rnd(-2, 2), P.y + rnd(0.5, 2.5), P.z + rnd(-2, 2), rnd(-1, 1), rnd(0.5, 2), rnd(-1, 1), 1.4, rnd(0.25, 0.5), pick([0xffffff, 0xd6f4ff, 0xffd6f0]), -0.4, 0.3);
    P.sparkle = 6;
  } else if (P.inWash) { P.inWash = false; toast('Squeaky clean!', '', 1200); say('Squeaky clean!'); S.ring(); }
  if (P.sparkle > 0) { P.sparkle -= dt; if (Math.random() < 0.3) sparks.spawn(P.x + rnd(-1.2, 1.2), P.y + rnd(0.6, 1.6), P.z + rnd(-1.2, 1.2), 0, 1, 0, 0.5, 0.18, 0xffffff, 0); }
  // power-ups tick
  if (P.power) {
    P.powerT -= dt;
    $('powerBar').style.transform = `scaleX(${Math.max(0, P.powerT / POWERS[P.power].t)})`;
    if (P.power === 'rainbow') for (let k = 0; k < 2; k++) sparks.spawn(P.x - Math.sin(P.yaw) * 2 + rnd(-0.6, 0.6), P.y + 0.6, P.z - Math.cos(P.yaw) * 2 + rnd(-0.6, 0.6), 0, rnd(0.5, 1.5), 0, 1.2, 0.35, RAINBOW[(performance.now() / 80 | 0) % 6], -0.5);
    if (P.powerT <= 0) { P.power = null; $('power').className = ''; }
  }
  if (P.boost > 0) for (let k = 0; k < 2; k++) sparks.spawn(P.x - Math.sin(P.yaw) * car.len * 0.55 * P.scale, P.y + 0.6 * P.scale, P.z - Math.cos(P.yaw) * car.len * 0.55 * P.scale, rnd(-1, 1), rnd(0, 1), rnd(-1, 1), 0.35, 0.45 * P.scale, pick([0xff6a2b, 0xffd21a, 0xff3b3b]), 0);
  // scale (giant)
  P.scale = damp(P.scale, P.power === 'giant' ? 2.1 : 1, 4, dt);
  // attitude + mesh
  attitude(P, dt, car.len);
  P.squash = damp(P.squash, 0, 7, dt);
  placeCar(car, P, dt, clamp(P.yawRate * 0.22, -0.5, 0.5));
  let tx = 0, ty = 0, tz = 0;
  if (P.trick) { const e = P.trick.t, a = (1 - Math.cos(e * Math.PI)) / 2 * Math.PI * 2; if (P.trick.type === 'spin') ty = a; else if (P.trick.type === 'flip') tx = -a; else tz = a; }
  car.tilt.rotation.set(P.pitch + tx, ty, P.roll + tz);
  const sq = P.squash, s = P.scale;
  car.tilt.scale.set(s * (1 + sq * 0.12), s * (1 - sq * 0.22), s * (1 + sq * 0.12));
  car.tilt.position.y = 0.9 * s;
  if (car.bar) { const on = (performance.now() / 220 | 0) % 2; car.bar.r.material.emissiveIntensity = on ? 1.8 : 0.1; car.bar.b.material.emissiveIntensity = on ? 0.1 : 1.8; }
  engine(P.speed, thr, state === 'play');
}

// ================= Collect =================
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
let starCombo = 0, comboT = 0;
function updateCollect(dt, t) {
  const live = state === 'play', pr = (P.power === 'rainbow' ? 4 : 2.6) * P.scale, magnet = live && P.power === 'magnet';
  comboT -= dt; if (comboT < 0) starCombo = 0;
  for (let i = 0; i < stars.length; i++) {
    const s = stars[i];
    if (!s.on) { s.t -= dt; if (s.t <= 0) s.on = true; else { _m4.makeScale(0, 0, 0); starMesh.setMatrixAt(i, _m4); continue; } }
    let dx = P.x - s.x, dy = P.y + 1 - s.y, dz = P.z - s.z;
    if (magnet && Math.abs(dx) < 30 && Math.abs(dz) < 30) { const d = Math.hypot(dx, dy, dz); if (d < 30) { const k = Math.min(1, dt * 40 / d); s.x += dx * k; s.y += dy * k; s.z += dz * k; dx = P.x - s.x; dy = P.y + 1 - s.y; dz = P.z - s.z; } }
    if (live && dx * dx + dy * dy + dz * dz < pr * pr) {
      s.on = false; s.t = 45; s.x = s.ox; s.y = s.oy; s.z = s.oz;
      S.star(starCombo++); comboT = 1.2; addStars(1); burst(P.x, P.y + 1.4, P.z, 6, [0xffd21a, 0xffffff], 5, 0.25);
      continue;
    }
    _e.set(0, t * 2.2 + i, 0); _q.setFromEuler(_e); _p.set(s.x, s.y + Math.sin(t * 2 + i) * 0.18, s.z); _s.setScalar(1);
    _m4.compose(_p, _q, _s); starMesh.setMatrixAt(i, _m4);
  }
  starMesh.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < balloons.length; i++) {
    const b = balloons[i];
    if (!b.on) { b.t -= dt; if (b.t <= 0) b.on = true; else { _m4.makeScale(0, 0, 0); balMesh.setMatrixAt(i, _m4); continue; } }
    const by = b.y + Math.sin(t * 1.3 + i) * 0.4;
    const dx = P.x - b.x, dy = P.y + 1 - by, dz = P.z - b.z, rr = 2.4 * P.scale;
    if (live && dx * dx + dy * dy + dz * dz < rr * rr + 2) { b.on = false; b.t = 30; S.pop(); confettiAt(b.x, by, b.z, 40); addStars(2); pop('Pop!', b.x, by + 1, b.z, 'big'); continue; }
    _e.set(Math.sin(t + i) * 0.1, 0, Math.cos(t * 0.8 + i) * 0.1); _q.setFromEuler(_e); _p.set(b.x, by, b.z); _s.setScalar(1);
    _m4.compose(_p, _q, _s); balMesh.setMatrixAt(i, _m4);
  }
  balMesh.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (!b.on) { b.t -= dt; if (b.t <= 0) b.on = true; else { _m4.makeScale(0, 0, 0); boxMesh.setMatrixAt(i, _m4); continue; } }
    const dx = P.x - b.x, dy = P.y + 1 - b.y, dz = P.z - b.z, rr = 2.6 * P.scale;
    if (live && dx * dx + dy * dy + dz * dz < rr * rr) { b.on = false; b.t = 25; givePower(); burst(b.x, b.y, b.z, 24); continue; }
    _e.set(0, t * 1.5 + i, 0); _q.setFromEuler(_e); _p.set(b.x, b.y + Math.sin(t * 2.5 + i) * 0.3, b.z); _s.setScalar(1 + Math.sin(t * 5 + i) * 0.05);
    _m4.compose(_p, _q, _s); boxMesh.setMatrixAt(i, _m4);
  }
  boxMesh.instanceMatrix.needsUpdate = true;
  for (const g of golden) {
    if (g.found) continue;
    g.s.rotation.y = t * 1.6; g.s.position.y = Math.sin(t * 2) * 0.3;
    const dx = P.x - g.p[0], dy = P.y + 1 - g.p[1], dz = P.z - g.p[2], rr = 3.6 * P.scale;
    if (live && dx * dx + dy * dy + dz * dz < rr * rr) {
      g.found = true; g.grp.visible = false; ST.golden.push(g.i); save(); setGold();
      S.golden(); confettiAt(P.x, P.y + 2, P.z, 200); addStars(10);
      const all = ST.golden.length === golden.length;
      toast(all ? 'You found them all!' : 'Golden star!', all ? 'Every golden star on the island. Super star driver!' : `${g.name} · ${ST.golden.length} of ${golden.length}`, 2600, 'gold');
      say(all ? 'You found every golden star! You are a super star!' : 'You found a golden star!', true);
    }
  }
  for (const r of rings) {
    if (r.cd > 0) { r.cd -= dt; }
    r.m.rotation.z = t * 0.8;
    const dx = P.x - r.p[0], dy = P.y + 0.9 - r.p[1], dz = P.z - r.p[2];
    const along = dx * r.nx + dz * r.nz, side = Math.hypot(dx - along * r.nx, dz - along * r.nz, dy);
    if (live && r.cd <= 0 && Math.abs(along) < 2.2 && side < r.r) { r.cd = 3; S.ring(); burst(r.p[0], r.p[1], r.p[2], 30); addStars(5); pop('Through the ring!', P.x, P.y + 3, P.z, 'big'); say('Ring!'); }
  }
}

// ================= Camera =================
let fovNow = 60;
function updateCamera(dt) {
  const aspect = innerWidth / innerHeight, portrait = aspect < 0.9;
  const goingBack = P.speed < -3;
  camYaw += wrapA(P.yaw + (goingBack ? 0 : 0) - camYaw) * (1 - Math.exp(-(P.grounded ? 3.2 : 1.5) * dt));
  const s = P.scale, sp = Math.abs(P.speed);
  const dist = ((portrait ? 12.5 : 9.6) + sp * 0.07) * (0.55 + 0.45 * s) * (car.len > 5.5 ? 1.25 : 1);
  const h = (portrait ? 5.2 : 4.0) * (0.6 + 0.4 * s);
  const tx = P.x - Math.sin(camYaw) * dist, tz = P.z - Math.cos(camYaw) * dist;
  camY = damp(camY, P.y + h, P.grounded ? 6 : 2.5, dt);
  let ty = Math.max(camY, WD.groundAt(tx, tz) + 1.6);
  for (const so of WD.near(tx, tz)) {
    const inside = so.box ? (tx > so.x0 - 1 && tx < so.x1 + 1 && tz > so.z0 - 1 && tz < so.z1 + 1) : Math.hypot(tx - so.cx, tz - so.cz) < so.r + 1.6;
    if (inside && ty < so.top + 1 && so.top < 40) ty = Math.max(ty, damp(camera.position.y, so.top + 1.5, 5, dt));
  }
  camera.position.x = damp(camera.position.x, tx, 10, dt); camera.position.z = damp(camera.position.z, tz, 10, dt); camera.position.y = damp(camera.position.y, ty, 8, dt);
  if (shake > 0) { shake -= dt; camera.position.x += rnd(-1, 1) * shake; camera.position.y += rnd(-1, 1) * shake; }
  camera.lookAt(P.x + Math.sin(P.yaw) * 3, P.y + 1.4 * s, P.z + Math.cos(P.yaw) * 3);
  const fov = (portrait ? 66 : 58) + (P.boost > 0 ? 10 : 0);
  fovNow = damp(fovNow, fov, 4, dt); if (Math.abs(camera.fov - fovNow) > 0.05) { camera.fov = fovNow; camera.updateProjectionMatrix(); }
}

// ================= Minimap =================
const map = $('map'), mctx = map.getContext('2d');
const MAPW = 300, MS = MAPW / 560;
const mbase = document.createElement('canvas'); mbase.width = mbase.height = MAPW;
{
  const c = mbase.getContext('2d'), tx = x => (x + 280) * MS;
  c.fillStyle = '#5cc8f2'; c.fillRect(0, 0, MAPW, MAPW);
  const img = c.getImageData(0, 0, MAPW, MAPW);
  for (let j = 0; j < MAPW; j++) for (let i = 0; i < MAPW; i++) {
    const x = i / MS - 280, z = j / MS - 280, h = WD.terrainH(x, z), k = (j * MAPW + i) * 4;
    let col = null;
    if (h > WD.WATER_Y + 0.1) { const r = WD.islandR(x, z); col = r > WD.EDGE - 14 ? [243, 220, 160] : XMAS ? [236, 244, 252] : (h > 3 ? [120, 205, 80] : [100, 190, 70]); if (x > 40 && x < 205 && z > 40 && z < 212) col = [220, 214, 200]; }
    if (Math.hypot(x - WD.pond.x, z - WD.pond.z) < WD.pond.r * 0.85) col = [92, 200, 242];
    if (col) { img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; }
  }
  c.putImageData(img, 0, 0);
  c.strokeStyle = '#5b6274'; c.lineWidth = 12 * MS; c.lineCap = 'round';
  c.beginPath();
  for (const l of WD.LINES) { c.moveTo(tx(l), tx(-216)); c.lineTo(tx(l), tx(6)); c.moveTo(tx(-216), tx(l)); c.lineTo(tx(6), tx(l)); }
  c.moveTo(tx(0), tx(0)); c.lineTo(tx(245), tx(0)); c.moveTo(tx(0), tx(0)); c.lineTo(tx(0), tx(245)); c.moveTo(tx(92), tx(0)); c.lineTo(tx(92), tx(-60));
  c.stroke();
  c.lineWidth = 17 * MS; c.strokeStyle = '#6a6f80'; c.beginPath(); TP.forEach((p, i) => i ? c.lineTo(tx(p[0]), tx(p[1])) : c.moveTo(tx(p[0]), tx(p[1]))); c.closePath(); c.stroke();
  c.fillStyle = '#e8b04a'; for (const s of WD.solids) if (s.box && s.x1 - s.x0 > 6) c.fillRect(tx(s.x0), tx(s.z0), (s.x1 - s.x0) * MS, (s.z1 - s.z0) * MS);
  for (const r of WD.ramps) { c.fillStyle = '#' + r.col.toString(16).padStart(6, '0'); c.beginPath(); c.arc(tx(r.x + Math.sin(r.yaw) * r.len / 2), tx(r.z + Math.cos(r.yaw) * r.len / 2), 4, 0, 7); c.fill(); }
  // checkered race flag
  const fx = tx(92), fy = tx(-40); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { c.fillStyle = (i + j) % 2 ? '#111' : '#fff'; c.fillRect(fx - 7 + i * 4.7, fy - 7 + j * 4.7, 4.7, 4.7); }
}
function drawMap(t) {
  const W2 = map.width, s = W2 / MAPW;
  mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.clearRect(0, 0, W2, W2);
  // zoomed view centred on the player
  const zoom = 2.4, cx = (P.x + 280) * MS, cz = (P.z + 280) * MS;
  mctx.save(); mctx.beginPath(); mctx.arc(W2 / 2, W2 / 2, W2 / 2, 0, 7); mctx.clip();
  mctx.fillStyle = '#5cc8f2'; mctx.fillRect(0, 0, W2, W2);
  mctx.translate(W2 / 2, W2 / 2); mctx.scale(s * zoom, s * zoom); mctx.translate(-cx, -cz);
  mctx.drawImage(mbase, 0, 0);
  for (const g of golden) if (!g.found) { mctx.fillStyle = '#ffcc1a'; mctx.strokeStyle = '#7a4b00'; mctx.lineWidth = 0.8; mctx.beginPath(); mctx.arc((g.p[0] + 280) * MS, (g.p[2] + 280) * MS, 3.2 + Math.sin(t * 5) * 0.6, 0, 7); mctx.fill(); mctx.stroke(); }
  for (const b of boxes) if (b.on) { mctx.fillStyle = '#ff4f9a'; mctx.fillRect((b.x + 280) * MS - 1.4, (b.z + 280) * MS - 1.4, 2.8, 2.8); }
  mctx.restore();
  // player arrow in the middle, pointing where the car faces
  mctx.save(); mctx.translate(W2 / 2, W2 / 2); mctx.rotate(Math.PI - P.yaw);
  mctx.fillStyle = '#e8262b'; mctx.strokeStyle = '#fff'; mctx.lineWidth = W2 * 0.02;
  mctx.beginPath(); mctx.moveTo(0, -W2 * 0.09); mctx.lineTo(W2 * 0.06, W2 * 0.06); mctx.lineTo(0, W2 * 0.03); mctx.lineTo(-W2 * 0.06, W2 * 0.06); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
}

// ================= Play time limit =================
let state = 'menu';
let warned = false;
function limitMs() { return ST.limit > 0 ? ST.limit * 60000 : Infinity; }
function restLen() { if (ST.rest === 'tomorrow') { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(6, 0, 0, 0); return d - Date.now(); } return ST.rest * 60000; }
function checkRest() {
  if (ST.restUntil && Date.now() < ST.restUntil) { showRest(); return true; }
  if (ST.restUntil && Date.now() >= ST.restUntil) { ST.restUntil = 0; ST.used = 0; save(); }
  return false;
}
function showRest() {
  state = 'rest'; suspend(true);
  $('rest').className = 'on'; $('menu').className = ''; $('hud').className = '';
  const d = new Date(ST.restUntil);
  $('restUntil').textContent = 'Resting until ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + (d.toDateString() !== new Date().toDateString() ? ' tomorrow' : '') + '.';
  $('restCar').textContent = MODELS[ST.car].name;
}
function tickTime(dt) {
  if (state !== 'play' || ST.limit <= 0) return;
  ST.used += dt * 1000;
  const left = limitMs() - ST.used;
  if (left < 60000 && !warned) { warned = true; toast('One more minute!', 'Then your car needs a rest', 2600); say('One more minute, then time to park!', true); }
  if (left <= 0) {
    ST.restUntil = Date.now() + restLen(); save();
    say('Time to rest! Great driving!', true);
    setTimeout(showRest, 300);
    state = 'resting';
  }
}

// ================= Menus =================
const menuState = { i: Math.max(0, PLAYABLE.indexOf(ST.car)) };
function showMenu() {
  state = 'menu'; $('menu').className = 'on'; $('hud').className = ''; joyEnd({ pointerId: joyId });
  renderMenu();
}
function renderMenu() {
  const id = PLAYABLE[menuState.i];
  $('carName').textContent = MODELS[id].name;
  const sw = $('paints'); sw.innerHTML = '';
  [-1, ...PAINTS.keys()].forEach(i => {
    const b = document.createElement('button'); b.className = 'sw' + (ST.paint === i ? ' sel' : '');
    const col = i < 0 ? (MODELS[id].base ?? PAINTS[MODELS[id].paint]) : PAINTS[i];
    b.style.background = '#' + col.toString(16).padStart(6, '0'); b.setAttribute('aria-label', i < 0 ? 'Usual colour' : 'Paint colour ' + (i + 1));
    if (i < 0) b.classList.add('orig');
    b.onclick = () => { ST.paint = i; S.click(); save(); setPlayerCar(); renderMenu(); };
    sw.appendChild(b);
  });
  const dv = $('drivers'); dv.innerHTML = '';
  DRIVERS.forEach(d => {
    const b = document.createElement('button'); b.className = 'drv' + (ST.driver === d.id ? ' sel' : ''); b.innerHTML = FACES[d.id]; b.setAttribute('aria-label', d.name);
    b.onclick = () => { ST.driver = d.id; S.click(); save(); setPlayerCar(); renderMenu(); };
    dv.appendChild(b);
  });
}
const FACE = (bg, extra) => `<svg viewBox="0 0 60 60"><circle cx="30" cy="32" r="20" fill="${bg}"/>${extra}<circle cx="23" cy="30" r="3" fill="#1b1b1b"/><circle cx="37" cy="30" r="3" fill="#1b1b1b"/><circle cx="24" cy="29" r="1" fill="#fff"/><circle cx="38" cy="29" r="1" fill="#fff"/></svg>`;
const FACES = {
  puppy: FACE('#c98a4b', '<ellipse cx="11" cy="32" rx="6" ry="12" fill="#7a4a24"/><ellipse cx="49" cy="32" rx="6" ry="12" fill="#7a4a24"/><ellipse cx="30" cy="40" rx="9" ry="7" fill="#f3d1a6"/><circle cx="30" cy="37" r="3" fill="#1b1b1b"/>'),
  kitten: FACE('#f6a04d', '<path d="M13 22 L16 6 L27 15Z M47 22 L44 6 L33 15Z" fill="#f6a04d"/><ellipse cx="30" cy="40" rx="8" ry="6" fill="#fff"/><circle cx="30" cy="37" r="2.4" fill="#ff7aa2"/>'),
  dino: FACE('#6fd36a', '<path d="M22 13 L26 4 L30 12 L34 4 L38 13Z" fill="#ff9f1c"/><circle cx="26" cy="42" r="1.6" fill="#1b1b1b"/><circle cx="34" cy="42" r="1.6" fill="#1b1b1b"/>'),
  bunny: FACE('#f5f5f5', '<ellipse cx="22" cy="9" rx="5" ry="13" fill="#f5f5f5" stroke="#ddd"/><ellipse cx="38" cy="9" rx="5" ry="13" fill="#f5f5f5" stroke="#ddd"/><ellipse cx="22" cy="9" rx="2.5" ry="9" fill="#ffb3c8"/><ellipse cx="38" cy="9" rx="2.5" ry="9" fill="#ffb3c8"/><circle cx="30" cy="38" r="2.6" fill="#ff7aa2"/>'),
  panda: FACE('#ffffff', '<circle cx="14" cy="16" r="7" fill="#1b1b1b"/><circle cx="46" cy="16" r="7" fill="#1b1b1b"/><ellipse cx="23" cy="30" rx="6" ry="7" fill="#1b1b1b"/><ellipse cx="37" cy="30" rx="6" ry="7" fill="#1b1b1b"/><circle cx="30" cy="39" r="2.6" fill="#1b1b1b"/>'),
};
$('prevCar').onclick = () => { menuState.i = (menuState.i + PLAYABLE.length - 1) % PLAYABLE.length; ST.car = PLAYABLE[menuState.i]; S.click(); save(); setPlayerCar(); renderMenu(); };
$('nextCar').onclick = () => { menuState.i = (menuState.i + 1) % PLAYABLE.length; ST.car = PLAYABLE[menuState.i]; S.click(); save(); setPlayerCar(); renderMenu(); };
$('go').onclick = () => {
  initAudio(); if (checkRest()) return;
  state = 'play'; $('menu').className = ''; $('hud').className = 'on'; save();
  if (!started) { started = true; say("Let's go!", true); toast("Let's go!", TOUCH ? 'Touch and drag anywhere to drive' : 'Arrow keys to drive, space to jump', 2400); }
  else say('Vroom!', true);
};
let started = false;
$('carBtn').onclick = e => { e.stopPropagation(); S.click(); if (R.st !== 'idle') return; showMenu(); };

// grown-ups: press and hold
function holdButton(el, fn, ms = 1500) {
  let t = null;
  let done = false;
  const start = e => { e.preventDefault(); e.stopPropagation(); done = false; el.classList.add('holding'); t = setTimeout(() => { done = true; el.classList.remove('holding'); fn(); }, ms); };
  const stop = () => { clearTimeout(t); el.classList.remove('holding'); };
  el.addEventListener('pointerdown', start); el.addEventListener('pointerup', stop); el.addEventListener('pointerleave', stop); el.addEventListener('pointercancel', stop);
  el.addEventListener('click', e => { e.stopPropagation(); if (!done) toast('Grown-ups: press and hold', '', 1300); });
}
let prevState = 'menu';
function openGrown() { prevState = state === 'rest' ? 'rest' : state; if (state === 'play') state = 'paused'; renderGrown(); $('grown').className = 'on'; }
holdButton($('gear'), openGrown); holdButton($('gear2'), openGrown); holdButton($('restHold'), openGrown, 2000);
$('grownClose').onclick = () => {
  $('grown').className = ''; save();
  if (needReload) { location.reload(); return; }
  if (prevState === 'rest') { if (!checkRest()) { $('rest').className = ''; suspend(false); showMenu(); } }
  else if (prevState === 'play' || prevState === 'paused') state = 'play';
};
let needReload = false;
const OPTS = [
  { k: 'add', label: 'Add time to this session', opts: [['+5 min', 5], ['+10 min', 10], ['+15 min', 15], ['Start fresh', 0]], act: true },
  { k: 'limit', label: 'Play-time limit', opts: [['Off', 0], ['5 min', 5], ['10 min', 10], ['15 min', 15], ['20 min', 20], ['30 min', 30], ['45 min', 45], ['60 min', 60]] },
  { k: 'rest', label: 'When time is up, rest for', opts: [['30 min', 30], ['1 hour', 60], ['2 hours', 120], ['Until tomorrow', 'tomorrow']] },
  { k: 'steer', label: 'Steering', opts: [['Point where to go (easiest)', 'point'], ['Classic stick', 'classic']] },
  { k: 'xmas', label: 'Christmas theme', opts: [['All of December', 'december'], ['Always on', 'always'], ['Off', 'off']], reload: true },
  { k: 'sound', label: 'Sounds', opts: [['On', true], ['Off', false]] },
  { k: 'music', label: 'Music', opts: [['On', true], ['Off', false]] },
  { k: 'voice', label: 'Talking voice', opts: [['On', true], ['Off', false]] },
  { k: 'reset', label: 'Progress', opts: [['Clear stars and golden stars', 1]], act: true },
];
function renderGrown() {
  const body = $('grownBody'); body.innerHTML = '';
  const left = ST.limit > 0 ? Math.max(0, Math.ceil((limitMs() - ST.used) / 60000)) : null;
  const info = document.createElement('p'); info.className = 'info';
  info.textContent = ST.restUntil && Date.now() < ST.restUntil ? 'Resting now. Add time or start fresh to play again.' : left === null ? 'No play-time limit is set.' : `About ${left} min of play left in this session.`;
  body.appendChild(info);
  for (const o of OPTS) {
    const h = document.createElement('h3'); h.textContent = o.label; body.appendChild(h);
    const row = document.createElement('div'); row.className = 'row';
    for (const [lab, v] of o.opts) {
      const b = document.createElement('button'); b.textContent = lab;
      if (!o.act && ST[o.k] === v) b.className = 'sel';
      b.onclick = () => {
        S.click();
        if (o.k === 'add') { if (v === 0) ST.used = 0; else ST.used = Math.max(0, ST.used - v * 60000); ST.restUntil = 0; warned = false; }
        else if (o.k === 'reset') { ST.stars = 0; ST.golden = []; golden.forEach(g => { g.found = false; g.grp.visible = true; }); setStars(); setGold(); }
        else {
          ST[o.k] = v; if (o.reload) needReload = true;
          if (o.k === 'sound') setSound(v); if (o.k === 'music') setMusic(v); if (o.k === 'voice') AU.voice = v;
          if (o.k === 'limit') warned = false;
        }
        save(); renderGrown();
      };
      row.appendChild(b);
    }
    body.appendChild(row);
  }
  if (needReload) { const p = document.createElement('p'); p.className = 'info'; p.textContent = 'The island will redecorate when you close this.'; body.appendChild(p); }
}

// ================= Resize / quality =================
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const ms = Math.round(map.getBoundingClientRect().width * Math.min(2, DPR)) || 220; map.width = map.height = ms;
}
addEventListener('resize', resize); resize();
let fpsAcc = 0, fpsN = 0, fpsT = 0;
function adapt(dt) {
  fpsAcc += dt; fpsN++; fpsT += dt;
  if (fpsT < 3) return;
  const fps = fpsN / fpsAcc; fpsAcc = fpsN = fpsT = 0;
  if (fps < 42 && Q.level < 3) {
    Q.level++;
    if (Q.level === 1) renderer.setPixelRatio(Math.min(Q.base, 1.25));
    if (Q.level === 2) { renderer.shadowMap.enabled = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
    if (Q.level === 3) { renderer.setPixelRatio(1); scene.fog.far = 380; }
    resize();
  }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { suspend(true); if (state === 'play') { state = 'paused'; pausedByHide = true; } } else { if (state !== 'rest') suspend(false); if (pausedByHide) { pausedByHide = false; state = 'play'; } } });
let pausedByHide = false;

// ================= Main loop =================
let last = performance.now(), T = 0, menuA = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (state === 'rest' || document.hidden) { last = now; return; }
  let dt = Math.min(0.05, (now - last) / 1000); last = now; T += dt;
  if (state === 'play') {
    updatePlayer(dt); bumpCars(dt); updateCollect(dt, T); updateRace(dt); tickTime(dt);
    updateCamera(dt);
    saveT += dt; if (saveT > 5) { saveT = 0; save(); }
  } else {
    if (state === 'menu') {
      menuA += dt * 0.35;
      P.speed = 0; placeCar(car, P, 0); car.tilt.scale.setScalar(1); car.tilt.position.y = 0.9; car.tilt.rotation.set(0, 0, 0);
      const r = (car.len > 5.5 ? 14 : 10) * (innerWidth / innerHeight < 0.9 ? 1.25 : 1);
      camera.position.set(P.x + Math.sin(menuA) * r, P.y + 3.4, P.z + Math.cos(menuA) * r);
      camera.lookAt(P.x, P.y - 0.4, P.z);
      if (innerWidth / innerHeight < 0.9) { camera.fov = 70; camera.updateProjectionMatrix(); }
      updateCollect(0, T);
    }
    engine(0, 0, false);
  }
  updateTraffic(dt); updateRacers(dt);
  puffs.update(dt); sparks.update(dt); confetti.update(dt);
  // ambient animation
  for (const b of W.brushes) b.rotation.y += dt * 6;
  W.windmill.rotation.z += dt * 0.8;
  const fw = W.ferris; fw.wheel.rotation.x += dt * 0.15;
  fw.cars.forEach(c => { const a = c.userData.a - fw.wheel.rotation.x; c.position.set(fw.x, 14.5 + Math.sin(a) * 11, fw.z + Math.cos(a) * 11); });
  for (let i = 0; i < W.padTops.length; i++) { const b = WD.bouncePads[i]; b.sq = Math.max(0, (b.sq || 0) - dt * 3); W.padTops[i].scale.y = 1 - b.sq * 0.8 + Math.sin(T * 6 + i) * 0.1; }
  W.pondWater.position.y = -1.05 + Math.sin(T * 1.2) * 0.04;
  clouds.rotation.y += dt * 0.004;
  sky.position.copy(camera.position);
  if (snow) {
    const p = snow.geometry.attributes.position, a = p.array;
    for (let i = 0; i < a.length; i += 3) { a[i + 1] -= dt * (2 + (i % 7) * 0.3); a[i] += Math.sin(T + i) * dt * 0.4; if (a[i + 1] < 0) a[i + 1] += 50; }
    p.needsUpdate = true;
    snow.position.set(camera.position.x, camera.position.y - 25, camera.position.z);
  }
  // shadow follows the player
  sun.position.set(P.x + 45, P.y + 90, P.z + 30); sun.target.position.set(P.x, P.y, P.z);
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.className = ''; }
  if (state === 'play') drawMap(T);
  adapt(dt);
  renderer.render(scene, camera);
}

// race arrow guide (shown during a race)
const arrow = (() => {
  const s = new THREE.Shape(); s.moveTo(0, 1.2); s.lineTo(0.9, 0); s.lineTo(0.35, 0); s.lineTo(0.35, -1); s.lineTo(-0.35, -1); s.lineTo(-0.35, 0); s.lineTo(-0.9, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.center();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffd21a })); m.visible = false; scene.add(m); return m;
})();
const _af = frame;
function frame2(now) { // wrap to place the arrow before rendering
  if (R.st === 'run') {
    const tg = TP[(P.idx + 8) % TN];
    arrow.visible = true; arrow.position.set(P.x, P.y + 3.6 * P.scale, P.z); arrow.rotation.y = Math.atan2(tg[0] - P.x, tg[1] - P.z) + Math.PI;
  } else arrow.visible = false;
}
const origRender = renderer.render.bind(renderer);
renderer.render = (s, c) => { frame2(); origRender(s, c); };

// ================= Boot =================
P.y = WD.groundAt(P.x, P.z);
for (const t of traffic) { const [x, z] = loopSample(t.loop, t.s); t.x = x; t.z = z; t.y = 0; }
for (const r of RACERS) { r.y = 0; }
$('loading').remove();
if (!checkRest()) showMenu();
requestAnimationFrame(frame);
window.__game = { info: () => JSON.stringify({ ...renderer.info.render, q: Q.level }), P, ST, R, startRace, state: () => state, golden, setPlayer: (x, z, yaw) => { Object.assign(P, { x, z, yaw, y: WD.groundAt(x, z), speed: 0 }); camYaw = yaw; }, IN, hop };
