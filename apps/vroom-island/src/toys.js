// Things to play with around the island: farm animals, the train, giant bowling, soccer,
// traffic cones, and snowmen (hay stacks outside winter) that go poof.
import { THREE, Bucket, at, merge, paint, clamp, damp, wrapA, rnd, starShape } from './util.js';
import * as WD from './world.js';
import { S } from './audio.js';
import { addDriver } from './cars.js';

const E = 0x1b1b1b;
function animalGeo(kind) {
  const B = new Bucket(), eyes = (x, y, z, r = 0.07) => { for (const s of [-1, 1]) { B.sph(r, E, s * x, y, z); B.sph(r * 0.4, 0xffffff, s * x + 0.02, y + r * 0.4, z + r * 0.75); } };
  const legs = (x, z, h, r, c) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.cyl(r, r, h, c, sx * x, h / 2, sz * z, 8); };
  if (kind === 'cow') {
    legs(0.42, 0.7, 0.8, 0.14, 0xffffff); for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.cyl(0.16, 0.16, 0.18, 0x3a3034, sx * 0.42, 0.09, sz * 0.7, 8);
    B.sph(0.75, 0xffffff, 0, 1.3, 0, 0.95, 0.88, 1.5, 3);
    for (const [x, y, z, r] of [[0.52, 1.55, 0.35, 0.36], [-0.55, 1.4, -0.35, 0.42], [0.45, 1.3, -0.7, 0.3], [0, 1.88, -0.2, 0.34]]) B.sph(r, 0x2c2a30, x, y, z, 0.75, 0.7, 1, 2);
    B.sph(0.42, 0xffffff, 0, 1.85, 1.2, 1, 1, 1.05, 3); B.sph(0.3, 0xffb3c1, 0, 1.68, 1.55, 1.15, 0.75, 0.8, 2); for (const s of [-1, 1]) { B.sph(0.045, 0x9c5a68, s * 0.12, 1.72, 1.78); B.sph(0.2, 0x2c2a30, s * 0.46, 1.98, 1.1, 1.2, 0.5, 0.6); B.add(at(new THREE.ConeGeometry(0.07, 0.26, 7), s * 0.2, 2.3, 1.15, 0, 0, -s * 0.3), 0xf3e2b8); }
    B.sph(0.22, 0x2c2a30, 0.2, 1.98, 1.42, 0.9, 0.9, 0.5, 2); eyes(0.2, 1.98, 1.56, 0.075);
    B.sph(0.25, 0xffb3c1, 0, 0.72, -0.45, 1, 0.7, 1, 2); B.cyl(0.035, 0.035, 0.8, 0xffffff, 0, 1.2, -1.2, 5); B.sph(0.1, 0x2c2a30, 0, 0.78, -1.2);
    B.add(at(new THREE.TorusGeometry(0.4, 0.06, 6, 16), 0, 1.55, 0.98, 0, 0.7), 0xe8262b); B.sph(0.12, 0xffc419, 0, 1.24, 1.3);
  } else if (kind === 'sheep') {
    legs(0.26, 0.38, 0.6, 0.08, 0x3a3034);
    B.sph(0.5, 0xfffdf5, 0, 0.95, 0, 1, 0.9, 1.3, 2);
    for (let i = 0; i < 20; i++) { const a = i * 2.4, v = 1 - i / 10, r = Math.sqrt(Math.max(0, 1 - v * v)); B.sph(0.23, i % 3 ? 0xfffdf5 : 0xf1ecdf, Math.cos(a) * r * 0.45, 0.95 + v * 0.36, Math.sin(a) * r * 0.62, 1, 1, 1, 1); }
    B.sph(0.25, 0x4a4048, 0, 1.2, 0.8, 0.85, 1, 1.1, 2); B.sph(0.2, 0xfffdf5, 0, 1.45, 0.72); for (const s of [-1, 1]) B.sph(0.12, 0x4a4048, s * 0.28, 1.27, 0.7, 1.3, 0.45, 0.6);
    for (const s of [-1, 1]) { B.sph(0.07, 0xffffff, s * 0.11, 1.28, 1.02); B.sph(0.04, E, s * 0.11, 1.28, 1.08); }
  } else if (kind === 'pig') {
    legs(0.26, 0.4, 0.4, 0.1, 0xf58fa6); B.sph(0.52, 0xffa9bb, 0, 0.75, 0, 1, 0.9, 1.35, 3); B.sph(0.34, 0xffa9bb, 0, 0.95, 0.72, 1, 1, 0.95, 3);
    B.add(at(new THREE.CylinderGeometry(0.16, 0.17, 0.16, 14), 0, 0.9, 1.06, 0, Math.PI / 2), 0xf58fa6); for (const s of [-1, 1]) { B.sph(0.035, 0xa84a62, s * 0.06, 0.91, 1.14); B.add(at(new THREE.ConeGeometry(0.12, 0.24, 5), s * 0.22, 1.28, 0.72, 0, 0.4, -s * 0.35), 0xf58fa6); }
    eyes(0.15, 1.05, 1.0, 0.055); B.add(at(new THREE.TorusGeometry(0.11, 0.035, 6, 12), 0, 0.95, -0.72, Math.PI / 2), 0xf58fa6);
  } else {
    for (const s of [-1, 1]) B.cyl(0.03, 0.03, 0.3, 0xff9f1c, s * 0.1, 0.15, 0, 5);
    B.sph(0.3, 0xffffff, 0, 0.48, 0, 0.9, 0.9, 1.2, 2); B.sph(0.18, 0xffffff, 0, 0.82, 0.22, 1, 1.1, 1, 2); B.add(at(new THREE.ConeGeometry(0.07, 0.18, 6), 0, 0.8, 0.46, 0, Math.PI / 2), 0xff9f1c);
    for (let k = 0; k < 3; k++) B.sph(0.07, 0xe8262b, 0, 1.02 - Math.abs(k - 1) * 0.03, 0.12 + k * 0.09); B.sph(0.05, 0xe8262b, 0, 0.68, 0.38); eyes(0.1, 0.88, 0.34, 0.035);
    B.add(at(new THREE.ConeGeometry(0.16, 0.36, 6), 0, 0.68, -0.36, 0, -0.9), 0xffffff); for (const s of [-1, 1]) B.sph(0.18, 0xf0ead8, s * 0.25, 0.5, -0.03, 0.4, 0.8, 1.2);
  }
  return merge(B.list);
}

export function createToys(X) { // X: scene, mats, XMAS, P (player), car(), live(), fx helpers
  const { scene, mats, P, XMAS } = X, add = (geo, mat = mats.car) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; scene.add(m); return m; };
  const F = WD.farm, dirX = () => Math.sin(P.yaw), dirZ = () => Math.cos(P.yaw), rad = () => X.car().rad * P.scale;

  // ---------- Animals ----------
  const pen = { x0: F.x0 + 3, x1: F.x1 - 3, z0: F.z0 + 3, z1: F.bz - F.bd / 2 - 4 }, herd = [];
  for (const [kind, n, size, r] of [['cow', 3, 1.05, 1.3], ['sheep', 4, 1, 0.9], ['pig', 3, 1, 0.8], ['hen', 5, 1, 0.5]]) {
    const g = animalGeo(kind);
    for (let i = 0; i < n; i++) { const m = add(g); m.scale.setScalar(size * rnd(0.9, 1.1)); const x = rnd(pen.x0, pen.x1), z = rnd(pen.z0, pen.z1); herd.push({ m, kind, r, x, z, yaw: rnd(0, 6), tx: x, tz: z, wait: rnd(0, 5), ph: rnd(0, 6), vy: 0, y: 0, v: 0 }); }
  }
  const TALK = { cow: () => S.moo(), sheep: () => S.baa(), pig: () => S.oink(), hen: () => S.cluck() }, WORD = { cow: 'Moo!', sheep: 'Baa!', pig: 'Oink!', hen: 'Cluck!' };
  let talkT = 0, visited = false;
  function talk(a) { TALK[a.kind](); X.pop(WORD[a.kind], a.x, a.y + 2.8, a.z, 'big'); }
  function animals(dt, live) {
    talkT -= dt;
    let close = null, cd = 1e9;
    for (const a of herd) {
      const dx = a.x - P.x, dz = a.z - P.z, d = Math.hypot(dx, dz), near = rad() + a.r;
      a.m.visible = d < 160; // too small to see from further away
      if (d < cd) { cd = d; close = a; }
      let sp = 0;
      if (live && d < near + 3.5) { // always gets out of the way in time
        const side = dirX() * dz - dirZ() * dx > 0 ? 1 : -1; let ex = dx / (d || 1) + dirZ() * -side * 0.9, ez = dz / (d || 1) + dirX() * side * 0.9; const l = Math.hypot(ex, ez) || 1; ex /= l; ez /= l;
        a.tx = clamp(a.x + ex * 6, pen.x0, pen.x1); a.tz = clamp(a.z + ez * 6, pen.z0, pen.z1); sp = 9 + Math.abs(P.speed) * 0.5; a.wait = 0;
        if (d < near) { a.x = P.x + dx / (d || 1) * near; a.z = P.z + dz / (d || 1) * near; if (a.y < 0.1) a.vy = 6; }
      } else if (Math.hypot(a.tx - a.x, a.tz - a.z) > 0.4) sp = a.kind === 'hen' ? 1.8 : 1.1;
      else { a.wait -= dt; if (a.wait < 0) { a.wait = rnd(2, 8); a.tx = clamp(a.x + rnd(-9, 9), pen.x0, pen.x1); a.tz = clamp(a.z + rnd(-7, 7), pen.z0, pen.z1); } }
      a.v = damp(a.v, sp, 8, dt);
      const ex = a.tx - a.x, ez = a.tz - a.z, el = Math.hypot(ex, ez);
      if (a.v > 0.1 && el > 0.1) { const k = Math.min(1, a.v * dt / el); a.x += ex * k; a.z += ez * k; a.yaw += wrapA(Math.atan2(ex, ez) - a.yaw) * Math.min(1, dt * 7); }
      a.ph += dt * (4 + a.v * 2.2); a.vy -= 26 * dt; a.y = Math.max(0, a.y + a.vy * dt); if (a.y === 0 && a.vy < 0) a.vy = 0;
      const bob = Math.abs(Math.sin(a.ph)) * Math.min(1, a.v / 3) * 0.28;
      a.m.position.set(a.x, a.y + bob, a.z); a.m.rotation.set(Math.sin(a.ph * 0.35) * (a.v < 0.3 ? 0.06 : 0.02), a.yaw, 0);
    }
    if (live && close && cd < 14 && talkT <= 0) { talkT = rnd(2.5, 5); talk(close); if (!visited) { visited = true; X.say('Hello, animals!'); } X.sticker('farm'); }
  }

  // ---------- Train ----------
  const train = { s: 40, v: 6, cars: [], wait: 0, puff: 0, gap: 0 };
  {
    const wheels = (B, z, r = 0.42) => { for (const s of [-1, 1]) for (const dz of z) { B.add(at(new THREE.CylinderGeometry(r, r, 0.2, 16), s * 1, r + 0.35, dz, 0, 0, Math.PI / 2), 0x2a2d35); B.add(at(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.24, 12), s * 1, r + 0.35, dz, 0, 0, Math.PI / 2), 0xffc419); } };
    const L = new Bucket(); // engine
    L.box(2.1, 0.35, 5, 0x2a2d35, 0, 1.0, 0); wheels(L, [-1.6, 0], 0.55); wheels(L, [1.4], 0.4);
    L.add(at(new THREE.CylinderGeometry(0.88, 0.88, 3, 24), 0, 2.0, 0.9, 0, Math.PI / 2), 0x7a4fd0); for (const z of [-0.2, 0.8, 1.8]) L.add(at(new THREE.CylinderGeometry(0.91, 0.91, 0.12, 24), 0, 2.0, z, 0, Math.PI / 2), 0xffc419);
    L.add(at(new THREE.CylinderGeometry(0.8, 0.88, 0.2, 24), 0, 2.0, 2.48, 0, Math.PI / 2), 0x2a2d35); L.add(at(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 24), 0, 2.0, 2.6, 0, Math.PI / 2), 0xfff1d6);
    L.add(at(new THREE.ExtrudeGeometry(starShape(0.46, 0.2), { depth: 0.08, bevelEnabled: false }), 0, 2.0, 2.6), 0xffc419); L.sph(0.2, 0xfffbe0, 0, 3.0, 2.45, 1, 1, 0.7, 2); L.cyl(0.24, 0.24, 0.4, 0x2a2d35, 0, 2.95, 2.25, 14);
    L.cyl(0.36, 0.24, 1.1, 0x2a2d35, 0, 3.2, 1.8, 16); L.cyl(0.42, 0.42, 0.16, 0xffc419, 0, 3.75, 1.8, 16); L.sph(0.36, 0xffc419, 0, 2.9, 0.7, 1, 1, 1, 2);
    L.box(2.1, 1.1, 1.7, 0xe8262b, 0, 1.7, -1.5); for (const sx of [-1, 1]) for (const z of [-2.25, -0.75]) L.box(0.14, 1.4, 0.14, 0xe8262b, sx * 0.96, 2.9, z); L.box(2.5, 0.18, 2.1, 0x2a2d35, 0, 3.66, -1.5);
    L.add(at(new THREE.ConeGeometry(1.1, 0.8, 4), 0, 0.75, 2.75, Math.PI / 4, 0, 0, 1, 1, 1), 0xe8262b); addDriver(L, 'bunny', 0, 2.75, -1.4, XMAS, 0x3756e8);
    train.cars.push({ m: add(merge(L.list)), off: 0 });
    [['puppy', 'kitten', 0xe8262b], ['panda', 'dino', 0x2fb5ff], ['kitten', 'bunny', 0xffc419]].forEach(([a, b, col], i) => {
      const W = new Bucket(); W.box(2.1, 0.3, 3.9, 0x2a2d35, 0, 1.0, 0); wheels(W, [-1.2, 1.2]);
      for (const s of [-1, 1]) { W.box(0.14, 0.9, 3.8, col, s * 1.0, 1.6, 0); W.box(0.2, 0.12, 3.9, 0xffffff, s * 1.0, 2.08, 0); W.box(2.1, 0.9, 0.14, col, 0, 1.6, s * 1.85); }
      W.box(0.2, 0.15, 1.2, 0x2a2d35, 0, 1, 2.4); addDriver(W, a, -0.35, 2.3, 0.8, XMAS, 0xff9f1c); addDriver(W, b, 0.35, 2.3, -0.8, XMAS, 0x9b5cf6);
      if (XMAS && i === 1) W.sph(0.6, 0xe03131, 0, 1.9, 0, 1, 1, 1, 2);
      train.cars.push({ m: add(merge(W.list)), off: 5.2 + i * 4.7 });
    });
  }
  function toot() { S.toot(); const e = train.cars[0]; for (let k = 0; k < 5; k++) X.puff(e.x, e.y + 4.2, e.z, 0xffffff, 1, 0.8, 0.8); }
  function trainGo(dt, live) {
    let blocked = false; const [hx, hz, hy] = WD.railAt(train.s + 2.5), fx = P.x - hx, fz = P.z - hz, ahead = fx * Math.sin(hy) + fz * Math.cos(hy);
    if (live && ahead > -1 && ahead < 10 + rad() && Math.abs(fx * Math.cos(hy) - fz * Math.sin(hy)) < 2 + rad() && P.y < 3) blocked = true;
    if (blocked && !train.was) { toot(); X.sticker('train'); } train.was = blocked;
    train.v = damp(train.v, blocked ? 0 : 6.5, blocked ? 5 : 0.8, dt); train.s = (train.s + train.v * dt) % WD.railPts.len;
    for (const c of train.cars) {
      const [x, z, yaw] = WD.railAt(train.s - c.off), y0 = WD.terrainH(x + Math.sin(yaw) * 1.5, z + Math.cos(yaw) * 1.5), y1 = WD.terrainH(x - Math.sin(yaw) * 1.5, z - Math.cos(yaw) * 1.5);
      c.x = x; c.z = z; c.y = (y0 + y1) / 2; c.m.position.set(x, c.y + 0.05 + Math.sin(train.s * 1.7 + c.off) * 0.02, z); c.m.rotation.set(-Math.atan2(y0 - y1, 3), yaw, Math.sin(train.s * 0.9 + c.off) * 0.012, 'YXZ');
      if (!live || P.y - c.y > 3) continue;
      // slide the player off the side of the wagon: long box against a circle
      const dx = P.x - x, dz = P.z - z, s = Math.sin(yaw), k = Math.cos(yaw), u = clamp(dx * s + dz * k, -2.2, 2.2), px = dx - s * u, pz = dz - k * u, d = Math.hypot(px, pz) || 0.01, need = rad() + 0.8;
      if (d < need) { P.x += px / d * (need - d); P.z += pz / d * (need - d); const into = -(dirX() * px + dirZ() * pz) / d * P.speed; if (into > 3) { P.speed *= 0.5; P.kx += px / d * 5; P.kz += pz / d * 5; if (!(train.gap > 0)) { train.gap = 2; S.boing(); toot(); X.sticker('train'); } } }
    }
    train.gap -= dt; train.puff -= dt * train.v;
    const e = train.cars[0], dd = Math.hypot(P.x - e.x, P.z - e.z);
    if (train.puff <= 0 && dd < 150) { train.puff = 4; X.puff(e.x + Math.sin(e.m.rotation.y) * 1.8, e.y + 4, e.z + Math.cos(e.m.rotation.y) * 1.8, 0xf2f4f7, 1, 0.3, 0.55); if (live && dd < 45) S.chuff(); }
  }

  // ---------- Bowling ----------
  const L = WD.lane, pins = [];
  const pinPts = [[0, 0], [0.42, 0.08], [0.55, 0.5], [0.62, 0.95], [0.5, 1.5], [0.28, 2.05], [0.25, 2.35], [0.36, 2.7], [0.3, 3.0], [0.14, 3.14], [0, 3.16]].map(p => new THREE.Vector2(...p));
  const pinGeo = (() => { const g = new THREE.LatheGeometry(new THREE.SplineCurve(pinPts).getPoints(28), 20).toNonIndexed(), n = paint(g, 0xffffff), p = n.attributes.position, c = n.attributes.color, red = new THREE.Color(0xe8262b); for (let i = 0; i < p.count; i++) { const y = p.getY(i - i % 3); if ((y > 1.98 && y < 2.14) || (y > 2.26 && y < 2.42)) c.setXYZ(i, red.r, red.g, red.b); } n.translate(0, -1.2, 0); return n; })();
  for (let r = 0; r < 4; r++) for (let k = 0; k <= r; k++) { const m = add(pinGeo); pins.push({ m, hx: L.pins + r * 2.7, hz: L.z + (k - r / 2) * 2.75, v: new THREE.Vector3(), w: new THREE.Vector3(), up: true }); }
  const bowl = { t: 0, on: false, done: false };
  function resetPins() { for (const p of pins) { p.up = true; p.m.position.set(p.hx, 1.25, p.hz); p.m.rotation.set(0, 0, 0); p.v.set(0, 0, 0); } bowl.on = false; bowl.done = false; }
  resetPins();
  const _q = new THREE.Quaternion(), _ax = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _t = new THREE.Vector3();
  function hitPin(p, vx, vz) { p.up = false; p.v.set(vx, rnd(3, 7), vz); const sp = Math.hypot(vx, vz); p.w.set(vz, rnd(-2, 2), -vx).multiplyScalar(Math.min(1, 5 / (sp + 0.1))); if (!bowl.on) { bowl.on = true; bowl.t = 0; } S.pins(1); }
  function tumble(o, dt, floor, lie) { // simple flying and tumbling
    o.v.y -= 26 * dt; o.m.position.addScaledVector(o.v, dt);
    const l = o.w.length(); if (l > 0.05) { _ax.copy(o.w).divideScalar(l); o.m.quaternion.premultiply(_q.setFromAxisAngle(_ax, l * dt)); }
    if (o.m.position.y < floor) {
      o.m.position.y = floor; if (o.v.y < 0) o.v.y *= -0.35; const k = Math.exp(-2.6 * dt); o.v.x *= k; o.v.z *= k; o.w.multiplyScalar(Math.exp(-3 * dt));
      if (lie) { _t.copy(_y).applyQuaternion(o.m.quaternion); const flat = _ax.set(_t.x, 0, _t.z); if (flat.lengthSq() < 0.01) flat.set(1, 0, 0); flat.normalize(); _q.setFromUnitVectors(_t, flat); o.m.quaternion.premultiply(new THREE.Quaternion().slerp(_q, Math.min(1, dt * 8))); }
    }
  }
  function bowling(dt, live) {
    const pr = rad();
    if (live && P.y < 3) for (const p of pins) {
      const q = p.m.position, dx = q.x - P.x, dz = q.z - P.z, d = Math.hypot(dx, dz), need = pr + 0.5;
      if (d < need) { const sp = Math.max(6, Math.abs(P.speed)), sg = P.speed < 0 ? -1 : 1; if (p.up) hitPin(p, dirX() * sg * sp * 0.8 + dx / d * sp * 0.5, dirZ() * sg * sp * 0.8 + dz / d * sp * 0.5); else { q.x = P.x + dx / d * need; q.z = P.z + dz / d * need; p.v.x += dx / d * 4 * dt * 60 * 0.3; p.v.z += dz / d * 4 * dt * 60 * 0.3; } }
    }
    if (!bowl.on) return;
    bowl.t += dt;
    for (const p of pins) {
      if (p.up) continue;
      tumble(p, dt, 0.62, true);
      const q = p.m.position; if (q.x > L.x1 + 1.6) { q.x = L.x1 + 1.6; p.v.x *= -0.4; } if (Math.abs(q.z - L.z) > L.w / 2 + 0.6) { q.z = L.z + Math.sign(q.z - L.z) * (L.w / 2 + 0.6); p.v.z *= -0.5; }
      if (bowl.t < 3 && p.v.lengthSq() > 9) for (const o of pins) if (o.up && Math.hypot(o.m.position.x - q.x, o.m.position.z - q.z) < 1.7 && q.y < 3) hitPin(o, p.v.x * 0.8 + rnd(-1, 1), p.v.z * 0.8 + rnd(-1, 1));
    }
    if (!bowl.done && bowl.t > 1.9) {
      bowl.done = true; const n = pins.filter(p => !p.up).length;
      if (n === 10) { X.toast('STRIKE!', 'All ten pins!', 2200, 'gold'); X.say('Strike! Amazing!', true); X.addStars(15); S.cheer(); X.confettiAt(P.x, P.y + 3, P.z, 160); }
      else { X.toast(n + (n === 1 ? ' pin!' : ' pins!'), 'Try again for a strike', 1800); X.say(n + (n === 1 ? ' pin!' : ' pins!'), true); X.addStars(n); }
      X.sticker('bowl');
    }
    if (bowl.t > 6 && (P.x < L.pins - 14 || P.x > L.x1 + 12 || Math.abs(P.z - L.z) > 14)) { resetPins(); X.puff(L.pins + 4, 1, L.z, 0xffffff, 10, 5, 1); }
  }

  // ---------- Soccer ----------
  const F2 = WD.soccer, BR = 1.7, mid = { x: (F2.x0 + F2.x1) / 2, z: (F2.z0 + F2.z1) / 2 };
  const ballM = (() => {
    const verts = [], ico = new THREE.IcosahedronGeometry(1, 0).attributes.position; for (let i = 0; i < ico.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(ico, i); if (!verts.some(o => o.distanceTo(v) < 0.1)) verts.push(v); }
    const g = paint(new THREE.IcosahedronGeometry(BR, 12), 0xffffff), p = g.attributes.position, nr = g.attributes.normal, c = g.attributes.color, v = new THREE.Vector3(), cols = [0x2fb5ff, 0xe8262b, 0xffc419].map(h => new THREE.Color(h));
    for (let i = 0; i < p.count; i += 3) { v.set(0, 0, 0); for (let k = 0; k < 3; k++) v.add(_t.fromBufferAttribute(p, i + k)); v.normalize(); verts.forEach((q, j) => { if (q.dot(v) > 0.94) for (let k = 0; k < 3; k++) c.setXYZ(i + k, cols[j % 3].r, cols[j % 3].g, cols[j % 3].b); }); }
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); nr.setXYZ(i, v.x, v.y, v.z); }
    return add(g);
  })();
  const ball = { m: ballM, v: new THREE.Vector3(), w: new THREE.Vector3(), cool: 0, reset: 0 };
  const centre = () => { ballM.position.set(mid.x, BR + 5, mid.z); ball.v.set(0, 0, 0); ball.w.set(0, 0, 0); ball.reset = 0; }; centre();
  function soccer(dt, live) {
    const q = ballM.position; ball.cool -= dt;
    if (ball.reset > 0) { ball.reset -= dt; if (ball.reset <= 0) { centre(); X.puff(mid.x, 2, mid.z, 0xffffff, 6, 3, 0.8); } }
    const dx = q.x - P.x, dz = q.z - P.z, d = Math.hypot(dx, dz) || 0.01, need = rad() + BR;
    if (live && d < need && q.y - P.y < 3.4) {
      q.x = P.x + dx / d * need; q.z = P.z + dz / d * need;
      const sp = Math.max(4, Math.abs(P.speed)) * 1.35; let vx = dx / d * sp, vz = dz / d * sp;
      // a helping foot: bend the kick towards the goal it is heading for
      const gx = vx > 0 ? F2.x1 : F2.x0, tt = Math.abs((gx - q.x) / (vx || 1)); if (Math.abs(vx) > 3 && tt < 5) vz = vz * 0.35 + clamp((mid.z - q.z) / Math.max(0.4, tt), -14, 14) * 0.65;
      ball.v.x = vx; ball.v.z = vz; if (ball.cool <= 0) { ball.cool = 0.35; ball.v.y = Math.min(8, 2 + sp * 0.22); S.kick(); P.speed *= 0.92; }
    }
    if (ball.v.lengthSq() < 0.002 && q.y <= BR + 0.01) return;
    ball.v.y -= 24 * dt; q.addScaledVector(ball.v, dt);
    if (q.y < BR) { q.y = BR; ball.v.y = ball.v.y < -2 ? -ball.v.y * 0.6 : 0; const k = Math.exp(-0.55 * dt); ball.v.x *= k; ball.v.z *= k; }
    const l = Math.hypot(ball.v.x, ball.v.z); if (l > 0.02) { _ax.set(ball.v.z / l, 0, -ball.v.x / l); ballM.quaternion.premultiply(_q.setFromAxisAngle(_ax, l / BR * dt)); }
    const inGoal = q.z > F2.gz0 && q.z < F2.gz1 && q.y < 4.6;
    for (const [e, gx] of [[-1, F2.x0], [1, F2.x1]]) if (e * (q.x - gx) > 0) {
      if (inGoal || ball.reset > 0) {
        if (e * (q.x - gx) > 0.6 && ball.reset <= 0) { ball.reset = 3; X.toast('GOAL!', '', 1800, 'gold'); X.say('Goal!', true); S.cheer(); X.addStars(8); X.confettiAt(q.x, 4, q.z, 140); X.sticker('goal'); }
        if (e * (q.x - gx) > 1.2) { q.x = gx + e * 1.2; ball.v.x *= -0.1; ball.v.z *= 0.6; }
      } else { q.x = gx; ball.v.x *= -0.75; }
    }
    if (q.z < F2.z0 + BR) { q.z = F2.z0 + BR; ball.v.z = Math.abs(ball.v.z) * 0.75; } if (q.z > F2.z1 - BR) { q.z = F2.z1 - BR; ball.v.z = -Math.abs(ball.v.z) * 0.75; }
  }

  // ---------- Cones ----------
  const coneG = (() => { const B = new Bucket(); B.box(1.1, 0.12, 1.1, 0xff7a1a, 0, 0.06, 0); B.cyl(0.12, 0.42, 1.3, 0xff7a1a, 0, 0.75, 0, 16); B.cyl(0.25, 0.32, 0.28, 0xffffff, 0, 0.75, 0, 16); const g = merge(B.list); g.translate(0, -0.5, 0); return g; })();
  const cones = [];
  for (let k = 0; k < 8; k++) cones.push([k % 2 ? 2.6 : -2.6, 132 + k * 9]);
  for (let k = 0; k < 5; k++) cones.push([-183 + k * 4, -3.2]);
  for (let k = 0; k < 5; k++) cones.push([150 + k * 7, k % 2 ? 3 : -3]);
  cones.forEach((c, i) => { const m = add(coneG); m.position.set(c[0], WD.groundAt(c[0], c[1]) + 0.55, c[1]); cones[i] = { m, h: m.position.clone(), v: new THREE.Vector3(), w: new THREE.Vector3(), up: true, t: 0 }; });
  // ---------- Snowmen / hay stacks ----------
  const poofG = (() => {
    const B = new Bucket();
    if (XMAS) {
      B.sph(1.0, 0xffffff, 0, 0.85, 0, 1, 0.92, 1, 3); B.sph(0.72, 0xffffff, 0, 2.1, 0, 1, 1, 1, 3); B.sph(0.5, 0xffffff, 0, 3.05, 0, 1, 1, 1, 3); B.add(at(new THREE.ConeGeometry(0.1, 0.6, 8), 0, 3.02, 0.72, 0, Math.PI / 2), 0xff8c1a);
      for (const s of [-1, 1]) { B.sph(0.07, E, s * 0.17, 3.2, 0.44); B.add(at(new THREE.CylinderGeometry(0.04, 0.05, 1.2, 5), s * 1.1, 2.4, 0, 0, 0, -s * 1.1), 0x6e4a2c); } for (const y of [1.9, 2.2, 2.45]) B.sph(0.07, E, 0, y, 0.7);
      B.add(at(new THREE.TorusGeometry(0.46, 0.13, 8, 20), 0, 2.66, 0, 0, Math.PI / 2), 0xe8262b); B.box(0.24, 0.7, 0.12, 0xe8262b, 0.3, 2.25, 0.62); B.cyl(0.62, 0.62, 0.07, 0x2a2d35, 0, 3.42, 0, 18); B.cyl(0.4, 0.4, 0.6, 0x2a2d35, 0, 3.72, 0, 18); B.cyl(0.41, 0.41, 0.13, 0x2fc65a, 0, 3.52, 0, 18);
    } else { B.sph(1.25, 0xe3bd5a, 0, 0.8, 0, 1, 1, 1, 3); B.add(at(new THREE.ConeGeometry(1.1, 1.8, 16), 0, 2.0, 0), 0xe9c766); for (let k = 0; k < 16; k++) { const a = k * 2.4; B.add(at(new THREE.ConeGeometry(0.06, 0.8, 4), Math.cos(a) * 1.05, 0.5 + (k % 5) * 0.35, Math.sin(a) * 1.05, -a, 0, -0.9), 0xcfa544); } }
    return merge(B.list);
  })();
  const poofs = [[12, 60], [13, 92], [12, 150], [13, 182], [-11, 206], [80, -12.5], [122, -11], [160, -11.5], [200, 11.5], [-150, 12], [-184, 13], [-200, 44], [-92, 30], [-40, 60], [-118, -118], [-92, -90]].map(([x, z], i) => { const m = add(poofG); m.position.set(x, WD.groundAt(x, z), z); m.rotation.y = i * 1.7; return { m, x, z, t: 0 }; });
  function knock(dt, live) {
    const pr = rad();
    for (const c of cones) {
      const q = c.m.position, d = Math.hypot(q.x - P.x, q.z - P.z);
      if (live && c.up && d < pr + 0.4 && P.y - q.y < 1.4) { const sp = Math.max(5, Math.abs(P.speed)); c.up = false; c.t = 9; c.v.set(dirX() * sp * 0.9 + rnd(-4, 4), rnd(6, 11), dirZ() * sp * 0.9 + rnd(-4, 4)); c.w.set(rnd(-9, 9), rnd(-4, 4), rnd(-9, 9)); S.pins(1); X.addStars(1); }
      if (c.up) continue;
      if (c.v.lengthSq() > 0.05 || q.y > 1) tumble(c, dt, WD.terrainH(q.x, q.z) + 0.45, true);
      c.t -= dt; if (c.t <= 0 && Math.hypot(c.h.x - P.x, c.h.z - P.z) > 12) { c.up = true; q.copy(c.h); c.m.rotation.set(0, 0, 0); c.v.set(0, 0, 0); }
    }
    for (const s of poofs) {
      if (s.t > 0) { s.t -= dt; if (s.t <= 0) { if (Math.hypot(s.x - P.x, s.z - P.z) < 10) s.t = 2; else s.m.visible = true; } continue; }
      if (live && Math.hypot(s.x - P.x, s.z - P.z) < pr + 0.9 && P.y - s.m.position.y < 3) {
        s.t = 25; s.m.visible = false; S.poof(); X.addStars(2); X.pop('Poof!', s.x, s.m.position.y + 3, s.z, 'big'); X.sticker('poof');
        for (let k = 0; k < 3; k++) X.puff(s.x, s.m.position.y + 0.8 + k, s.z, XMAS ? 0xffffff : 0xe9c766, 6, 5, 0.7); X.burst(s.x, s.m.position.y + 2, s.z, 16, XMAS ? [0xffffff, 0xdbeaff] : [0xe3bd5a, 0xcfa544], 7, 0.3);
      }
    }
  }

  return {
    train, herd, pins, ball, bowl, cones,
    update(dt, live) { animals(dt, live); trainGo(dt, live); bowling(dt, live); soccer(dt, live); knock(dt, live); },
    honk() { // everyone nearby answers
      const by = {}; let n = 0;
      for (const a of herd) if (Math.hypot(a.x - P.x, a.z - P.z) < 45) { setTimeout(() => { if (a.y < 0.1) a.vy = rnd(6, 9); }, rnd(100, 700)); if (!by[a.kind]) { by[a.kind] = 1; setTimeout(() => talk(a), 350 + n++ * 450); } }
      if (n) { X.sticker('farm'); talkT = 4; }
      const e = train.cars[0]; if (Math.hypot(e.x - P.x, e.z - P.z) < 55) { setTimeout(toot, 500); X.sticker('train'); }
    },
  };
}
