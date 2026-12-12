// Curved car bodies made by lofting cross-sections along the car (z = forward, y = up, x = across).
// Each station: [z, w (half width), b (bottom y), t (top y)]. Sections are superellipses, rounder on top,
// squarer underneath, with the sides leaning in near the top (tumblehome). Wheel arches are carved out.
import { THREE } from './util.js';

const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
export function sampler(st) {
  st = st.slice().sort((a, b) => a[0] - b[0]);
  return z => {
    if (z <= st[0][0]) return st[0].slice(1);
    if (z >= st[st.length - 1][0]) return st[st.length - 1].slice(1);
    let i = 0; while (st[i + 1][0] < z) i++;
    const a = st[Math.max(0, i - 1)], b0 = st[i], c = st[i + 1], d = st[Math.min(st.length - 1, i + 2)];
    const t = (z - b0[0]) / (c[0] - b0[0]);
    const out = []; for (let k = 1; k < b0.length; k++) out.push(Math.max(0.001, cr(a[k], b0[k], c[k], d[k], t)));
    // keep bottom under top
    if (out[1] > out[2] - 0.01) out[1] = out[2] - 0.01;
    return out;
  };
}
const sp = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
// point on a section: s in [-PI/2 (bottom), PI/2 (top)], side = +1 / -1
function sect(w, b, t, s, o) {
  const top = s > 0, n = top ? o.nt : o.nb, mid = b + (t - b) * o.mid, hh = top ? t - mid : mid - b;
  let x = w * Math.pow(Math.abs(Math.cos(s)), 2 / n);
  const y = mid + hh * sp(Math.sin(s), 2 / n);
  if (top) x *= 1 - o.tum * Math.pow(Math.sin(s), 1.6);
  return [x, y];
}
// opts: nt, nb (exponents), tum, mid (0..1 where the widest point sits), zs (samples along), ps (samples per half),
// arches [{z, y, r}], col (hex or fn(x,y,z)->hex)
export function loft(st, opts = {}) {
  const o = Object.assign({ nt: 2.6, nb: 5, tum: 0.15, mid: 0.4, zs: 44, ps: 18, arches: [], col: 0xffffff, cap: true }, opts);
  const S = sampler(st), z0 = Math.min(...st.map(s => s[0])), z1 = Math.max(...st.map(s => s[0]));
  const pos = [], idx = [], ring = o.ps * 2;
  for (let i = 0; i <= o.zs; i++) {
    const u = i / o.zs, z = z0 + (z1 - z0) * (0.5 - 0.5 * Math.cos(u * Math.PI)); // denser at the ends
    const [w, b, t] = S(z);
    for (let j = 0; j < ring; j++) {
      // j: 0..ps-1 right side bottom->top, ps..2ps-1 left side top->bottom
      const k = j < o.ps ? j / (o.ps - 1) : (ring - 1 - j) / (o.ps - 1);
      const s = -Math.PI / 2 + k * Math.PI, side = j < o.ps ? 1 : -1;
      let [x, y] = sect(w, b, t, s, o);
      x *= side;
      for (const a of o.arches) { // wheel well
        const dz = z - a.z, r = a.r;
        if (Math.abs(x) > w * 0.3 && Math.abs(dz) < r && y < a.y + Math.sqrt(r * r - dz * dz)) {
          const top = a.y + Math.sqrt(Math.max(0, r * r - dz * dz));
          const f = Math.min(1, (Math.abs(x) - w * 0.3) / (w * 0.25));
          y = y + (top - y) * f;
        }
      }
      pos.push(x, y, z);
    }
  }
  for (let i = 0; i < o.zs; i++) for (let j = 0; j < ring; j++) {
    const a = i * ring + j, b = i * ring + (j + 1) % ring, c = (i + 1) * ring + j, d = (i + 1) * ring + (j + 1) % ring;
    idx.push(a, b, c, b, d, c);
  }
  if (o.cap) for (const [i, dir] of [[0, -1], [o.zs, 1]]) { // close the ends with a small dome
    let cx = 0, cy = 0, cz = 0; for (let j = 0; j < ring; j++) { cy += pos[(i * ring + j) * 3 + 1]; cz += pos[(i * ring + j) * 3 + 2]; }
    cy /= ring; cz /= ring; const ci = pos.length / 3; pos.push(cx, cy, cz + dir * 0.02);
    for (let j = 0; j < ring; j++) { const a = i * ring + j, b = i * ring + (j + 1) % ring; dir < 0 ? idx.push(ci, b, a) : idx.push(ci, a, b); }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  g = g.toNonIndexed();
  const P = g.attributes.position, n = P.count, C = new Float32Array(n * 3), cc = new THREE.Color();
  for (let i = 0; i < n; i++) { cc.set(typeof o.col === 'function' ? o.col(P.getX(i), P.getY(i), P.getZ(i)) : o.col); C[i * 3] = cc.r; C[i * 3 + 1] = cc.g; C[i * 3 + 2] = cc.b; }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  // helpers for placing details on the surface
  g.userData.xAt = (z, y) => { // half width of the body at height y
    const [w, b, t] = S(z), mid = b + (t - b) * o.mid;
    if (y >= t || y <= b) return 0;
    const top = y > mid, n = top ? o.nt : o.nb, hh = top ? t - mid : mid - b;
    const sv = sp((y - mid) / hh, n / 2), s = Math.asin(Math.max(-1, Math.min(1, sv)));
    return sect(w, b, t, s, o)[0];
  };
  g.userData.S = S;
  return g;
}
