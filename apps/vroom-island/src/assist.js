// Easy-mode helper: when no arrow is pressed the car keeps to the road or track, curves around things
// in the way, and backs out by itself when it gets stuck. Pressing an arrow always wins.
import { clamp, wrapA } from './util.js';
import * as WD from './world.js';

const TP = WD.trackPts;
export const EZ = { back: 0, side: 1, stuck: 0, tries: 0, calm: 0, idle: 0, x: 0, z: 0, real: 9 };
export function resetAssist() { Object.assign(EZ, { back: 0, stuck: 0, tries: 0, calm: 0, idle: 0, real: 9 }); }

function blocked(x, z, y, m) {
  if (WD.islandR(x, z) > WD.LIMIT - 5) return true;
  for (const s of WD.near(x, z)) {
    if (y > s.top - 0.3) continue;
    if (s.box ? (x > s.x0 - m && x < s.x1 + m && z > s.z0 - m && z < s.z1 + m) : Math.hypot(x - s.cx, z - s.cz) < s.r + m) return true;
  }
  return false;
}
// how far the car could go in a direction before touching something
export function clearance(P, yaw, m, far = 18) {
  const dx = Math.sin(yaw), dz = Math.cos(yaw); let h = P.y;
  for (let d = 2; d <= far; d += 1.5) {
    const x = P.x + dx * d, z = P.z + dz * d, g = WD.groundAt(x, z);
    if (blocked(x, z, Math.max(g, P.y), m) || g - h > 1.3) return d; // the side of a ramp counts as a wall
    h = g;
  }
  return far;
}
// the heading that keeps to the nearest road or the race track, or null when off-road
function laneYaw(P, racing) {
  let bi = -1, bd = 1e9; for (let i = 0; i < TP.length; i++) { const d = (TP[i][0] - P.x) ** 2 + (TP[i][1] - P.z) ** 2; if (d < bd) { bd = d; bi = i; } }
  if (racing || bd < (WD.TRACK.W / 2 + 1) ** 2) {
    const n = TP.length, a = TP[bi], b = TP[(bi + 1) % n], fwd = racing || Math.cos(Math.atan2(b[0] - a[0], b[1] - a[1]) - P.yaw) >= 0 ? 1 : -1, t = TP[(bi + fwd * 5 + n) % n];
    return { yaw: Math.atan2(t[0] - P.x, t[1] - P.z), max: racing ? 4 : 1.1 };
  }
  let best = null, bo = 8;
  const tryLine = (off, yaw) => { // off: how far the car is to the right of the centre line
    for (const y of [yaw, yaw + Math.PI]) { const s = y === yaw ? off : -off; if (Math.abs(s) < bo && Math.abs(wrapA(y - P.yaw)) < 0.8) { bo = Math.abs(s); best = { yaw: y + clamp(s * 0.075, -0.4, 0.4), max: 0.8 }; } }
  };
  const inTown = v => v > -217 && v < 7;
  for (const l of WD.LINES) { if (inTown(P.z)) tryLine(-(P.x - l), 0); if (inTown(P.x)) tryLine(P.z - l, Math.PI / 2); }
  if (P.x > 0 && P.x < 236) tryLine(P.z, Math.PI / 2);
  if (P.z > 0 && P.z < 236) tryLine(-P.x, 0);
  return best;
}

export function assist(P, rad, dt, pressing, racing) {
  // stuck: roll back and turn towards the open side, and after a few tries ask for a lift to the road
  // real speed over the ground: wheels can keep pushing while the car is wedged in a corner
  EZ.real += (Math.min(40, Math.hypot(P.x - EZ.x, P.z - EZ.z) / dt) - EZ.real) * Math.min(1, dt * 6); EZ.x = P.x; EZ.z = P.z;
  if (EZ.back > 0) { EZ.back -= dt; if (EZ.back <= 0) EZ.idle = -0.7; return { thr: -1, steer: -EZ.side, own: true }; }
  if (P.grounded && EZ.real < 2) EZ.stuck += dt; else EZ.stuck = Math.max(0, EZ.stuck - dt * 2);
  if (EZ.real > 6) { EZ.calm += dt; if (EZ.calm > 2.5) EZ.tries = 0; } else EZ.calm = 0;
  if (EZ.stuck > 0.7) {
    EZ.stuck = 0; if (++EZ.tries > 3) { EZ.tries = 0; return { thr: 0, steer: 0, rescue: true }; }
    const l = clearance(P, P.yaw + 1.2, rad) + clearance(P, P.yaw + 0.7, rad), r = clearance(P, P.yaw - 1.2, rad) + clearance(P, P.yaw - 0.7, rad);
    EZ.side = l >= r ? 1 : -1; EZ.back = 0.95; return { thr: -1, steer: -EZ.side, own: true };
  }
  if (EZ.idle < 0) { EZ.idle += dt; return { thr: 0.7, steer: pressing || EZ.side }; } // finish the turn away from the wall
  if (pressing) { EZ.idle = 0; return null; }
  EZ.idle += dt; if (EZ.idle < 0.12) return null;
  if (!P.grounded) return { thr: 0.8, steer: 0 };
  const m = rad * 0.8, far = clamp(8 + Math.abs(P.speed) * 0.75, 9, 20), lane = laneYaw(P, racing);
  let want = P.yaw, thr = 0.8;
  if (lane) want = P.yaw + clamp(wrapA(lane.yaw - P.yaw), -lane.max, lane.max);
  const c = clearance(P, want, m, far);
  if (c < far - 1) {
    let best = c, by = want;
    for (const a of [0.25, 0.5, 0.8, 1.15, 1.5]) { for (const s of [1, -1]) { const q = clearance(P, want + a * s, m, far); if (q > best + 0.8) { best = q; by = want + a * s; } } if (best >= far - 1) break; }
    want = by; if (c < far * 0.6) thr = 0.5;
  }
  return { thr, steer: clamp(wrapA(want - P.yaw) * 2.2, -1, 1) };
}
