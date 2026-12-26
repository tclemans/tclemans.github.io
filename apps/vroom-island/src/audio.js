let ac = null, master, sfxG, musG, noiseBuf, eng = null, musTimer = null;
export const A = { music: true, voice: true, sound: true, xmas: false };

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = A.sound ? 0.9 : 0; master.connect(ac.destination);
    sfxG = ac.createGain(); sfxG.gain.value = 0.8; sfxG.connect(master);
    musG = ac.createGain(); musG.gain.value = A.music ? 0.22 : 0; musG.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    startEngine(); startMusic();
  } catch (e) { ac = null; }
}
export function setSound(on) { A.sound = on; if (master) master.gain.value = on ? 0.9 : 0; }
export function setMusic(on) { A.music = on; if (musG) musG.gain.setTargetAtTime(on ? 0.22 : 0, ac.currentTime, 0.1); }
export function suspend(s) { if (!ac) return; s ? ac.suspend() : ac.resume(); }

function tone(f, dur, type = 'sine', vol = 0.2, slide = 0, at = 0, dest = sfxG) {
  if (!ac) return;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, type = 'lowpass', f = 1200, vol = 0.3, f2 = 0, at = 0) {
  if (!ac) return;
  const t = ac.currentTime + at, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(sfxG); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
// a buzzy voice through a filter, for animals and roars
function voice(f0, f1, dur, cut, vol, at = 0) {
  if (!ac) return;
  const t = ac.currentTime + at, o = ac.createOscillator(), fl = ac.createBiquadFilter(), g = ac.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  fl.type = 'lowpass'; fl.Q.value = 4; fl.frequency.setValueAtTime(cut * 0.5, t); fl.frequency.linearRampToValueAtTime(cut, t + dur * 0.35); fl.frequency.linearRampToValueAtTime(cut * 0.5, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.15); g.gain.setValueAtTime(vol, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(fl); fl.connect(g); g.connect(sfxG); o.start(t); o.stop(t + dur + 0.05);
}
const N = n => 440 * Math.pow(2, (n - 69) / 12);

export const S = {
  star(k = 0) { const b = 76 + (k % 8); tone(N(b), 0.09, 'triangle', 0.16); tone(N(b + 7), 0.16, 'triangle', 0.14, 0, 0.05); },
  pop() { noise(0.12, 'highpass', 1500, 0.35); tone(700, 0.12, 'square', 0.06, 200); [0, 4, 7].forEach((n, i) => tone(N(79 + n), 0.1, 'triangle', 0.12, 0, 0.06 + i * 0.05)); },
  boing() { tone(180, 0.35, 'sine', 0.3, 720); tone(360, 0.3, 'triangle', 0.08, 900, 0.02); },
  hop() { tone(320, 0.18, 'square', 0.07, 760); },
  land(big) { tone(big ? 110 : 150, 0.18, 'sine', big ? 0.45 : 0.25, 45); if (big) noise(0.25, 'lowpass', 600, 0.25); },
  bonk() { tone(220, 0.16, 'triangle', 0.25, 90); noise(0.1, 'lowpass', 900, 0.2); tone(1200, 0.25, 'sine', 0.06, 1500, 0.05); },
  power() { [0, 4, 7, 12, 16, 19].forEach((n, i) => tone(N(72 + n), 0.14, 'square', 0.06, 0, i * 0.06)); },
  golden() { [[72, 0], [76, 0.12], [79, 0.24], [84, 0.36]].forEach(([n, t]) => { tone(N(n), 0.5, 'triangle', 0.18, 0, t); tone(N(n - 12), 0.5, 'sine', 0.12, 0, t); }); [84, 88, 91].forEach(n => tone(N(n), 0.9, 'triangle', 0.1, 0, 0.5)); },
  whoosh() { noise(0.6, 'bandpass', 300, 0.35, 2500); },
  splash() { noise(0.5, 'lowpass', 2500, 0.35, 300); tone(500, 0.2, 'sine', 0.05, 200); },
  trick() { [0, 5, 9, 12].forEach((n, i) => tone(N(79 + n), 0.12, 'triangle', 0.13, 0, i * 0.07)); },
  beep(hi) { tone(hi ? 880 : 440, hi ? 0.5 : 0.25, 'square', 0.1); },
  cheer() { noise(1.4, 'bandpass', 1400, 0.22, 2200); [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => tone(N(72 + n), 0.18, 'square', 0.07, 0, i * 0.11)); },
  ring() { [0, 7, 12, 19].forEach((n, i) => tone(N(76 + n), 0.25, 'sine', 0.15, 0, i * 0.05)); },
  skid() { noise(0.3, 'bandpass', 2400, 0.06, 1800); },
  firework() { noise(0.6, 'lowpass', 1800, 0.25, 200); [0, 1, 2, 3].forEach(i => noise(0.08, 'highpass', 3000, 0.08, 0, 0.15 + i * 0.09)); },
  click() { tone(660, 0.06, 'triangle', 0.12); },
  wash() { noise(0.4, 'bandpass', 900, 0.12, 1800); },
  moo() { voice(150, 118, 0.9, 520, 0.3); },
  baa() { for (let i = 0; i < 6; i++) voice(330 - i * 6, 300 - i * 6, 0.1, 1300, 0.16, i * 0.085); },
  oink() { for (const at of [0, 0.2]) { voice(210, 320, 0.13, 900, 0.2, at); noise(0.1, 'bandpass', 700, 0.12, 1100, at); } },
  cluck() { for (const at of [0, 0.13, 0.26]) voice(620, at > 0.2 ? 980 : 480, 0.09, 2200, 0.1, at); },
  toot() { for (const at of [0, 0.32]) for (const f of [466, 587, 698]) tone(f, at ? 0.6 : 0.22, 'triangle', 0.09, 0, at); noise(0.7, 'highpass', 2500, 0.05); },
  chuff() { noise(0.12, 'bandpass', 700, 0.05, 300); },
  pins(n = 1) { for (let i = 0; i < n; i++) { tone(700 + Math.random() * 500, 0.09, 'triangle', 0.16, 300, i * 0.045); noise(0.06, 'highpass', 1800, 0.14, 0, i * 0.045); } },
  kick() { tone(200, 0.16, 'sine', 0.4, 70); noise(0.08, 'lowpass', 1500, 0.2); },
  poof() { noise(0.35, 'lowpass', 1600, 0.3, 200); tone(520, 0.2, 'sine', 0.08, 180); },
  sticker() { [0, 4, 7, 12].forEach((n, i) => tone(N(79 + n), 0.16, 'sine', 0.13, 0, i * 0.07)); tone(N(96), 0.5, 'triangle', 0.07, 0, 0.3); },
  honk(kind) {
    if (kind === 'roar') { voice(190, 62, 1.1, 700, 0.42); voice(120, 48, 1.1, 420, 0.3); noise(1.0, 'lowpass', 900, 0.22, 180); return; }
    if (kind === 'rocket') { noise(1.2, 'bandpass', 250, 0.4, 2600); tone(90, 1.1, 'sawtooth', 0.1, 420); return; }
    if (kind === 'truck') { for (const f of [185, 233, 277]) tone(f, 0.75, 'sawtooth', 0.055); return; }
    if (kind === 'siren') { if (!ac) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; for (let i = 0; i < 4; i++) { o.frequency.setValueAtTime(i % 2 ? 760 : 980, t + i * 0.32); } g.gain.setValueAtTime(0.14, t); g.gain.setValueAtTime(0.14, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.35); o.connect(g); g.connect(sfxG); o.start(t); o.stop(t + 1.4); return; }
    if (kind === 'wail') { tone(600, 0.7, 'triangle', 0.13, 1100); tone(1100, 0.7, 'triangle', 0.13, 600, 0.7); return; }
    if (kind === 'jingle') { [72, 76, 79, 76, 77, 74, 72].forEach((n, i) => tone(N(n + 12), 0.18, 'sine', 0.16, 0, i * 0.16)); return; }
    if (kind === 'bus') { for (const at of [0, 0.3]) { tone(311, 0.22, 'square', 0.08, 0, at); tone(392, 0.22, 'square', 0.06, 0, at); } return; }
    for (const at of [0, 0.22]) { tone(466, 0.16, 'square', 0.08, 0, at); tone(587, 0.16, 'square', 0.06, 0, at); }
  },
};

function startEngine() {
  const o1 = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
  o1.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 300; g.gain.value = 0;
  o1.connect(f); o2.connect(f); f.connect(g); g.connect(sfxG); o1.start(); o2.start();
  eng = { o1, o2, f, g };
}
export function engine(speed, throttle, on) {
  if (!eng) return;
  const t = ac.currentTime, s = Math.abs(speed); throttle = Math.abs(throttle);
  const gear = Math.min(4, Math.floor(s / 10)), rpm = (s - gear * 10) / 10;
  const base = 48 + gear * 9 + rpm * 38;
  eng.o1.frequency.setTargetAtTime(base, t, 0.05); eng.o2.frequency.setTargetAtTime(base * 0.5, t, 0.05);
  eng.f.frequency.setTargetAtTime(260 + s * 22 + throttle * 300, t, 0.05);
  eng.g.gain.setTargetAtTime(on ? 0.035 + throttle * 0.03 + s * 0.0006 : 0, t, 0.08);
}

// --- music: a tiny lookahead sequencer ---
const TUNE = {
  beat: 0.24,
  mel: [[72, 1], [76, 1], [79, 1], [76, 1], [81, 1], [79, 1], [76, 2], [74, 1], [76, 1], [79, 1], [81, 1], [79, 4],
    [72, 1], [76, 1], [79, 1], [76, 1], [81, 1], [79, 1], [76, 1], [72, 1], [74, 1], [76, 1], [74, 1], [71, 1], [72, 4],
    [77, 2], [76, 1], [74, 1], [72, 2], [69, 2], [71, 1], [72, 1], [74, 1], [76, 1], [74, 4],
    [77, 1], [79, 1], [81, 2], [79, 1], [77, 1], [76, 2], [74, 1], [72, 1], [71, 1], [74, 1], [72, 4]],
  bass: [48, 45, 41, 43, 48, 45, 43, 48, 41, 45, 43, 43, 41, 48, 43, 48],
};
const JINGLE = {
  beat: 0.22,
  mel: [[76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2], [76, 1], [79, 1], [72, 1.5], [74, 0.5], [76, 4],
    [77, 1], [77, 1], [77, 1.5], [77, 0.5], [77, 1], [76, 1], [76, 1], [76, 0.5], [76, 0.5], [76, 1], [74, 1], [74, 1], [76, 1], [74, 2], [79, 2],
    [76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2], [76, 1], [79, 1], [72, 1.5], [74, 0.5], [76, 4],
    [77, 1], [77, 1], [77, 1.5], [77, 0.5], [77, 1], [76, 1], [76, 1], [76, 0.5], [76, 0.5], [79, 1], [79, 1], [77, 1], [74, 1], [72, 4]],
  bass: [48, 48, 41, 43, 48, 48, 41, 48],
};
function startMusic() {
  let mi = 0, next = ac.currentTime + 0.3, bar = 0, barT = next, bi = 0;
  musTimer = setInterval(() => {
    if (!ac || ac.state !== 'running') return;
    const T = A.xmas ? JINGLE : TUNE;
    while (next < ac.currentTime + 0.4) {
      const [n, len] = T.mel[mi % T.mel.length];
      const at = next - ac.currentTime;
      tone(N(n), T.beat * len * 0.9, 'square', 0.05, 0, at, musG);
      tone(N(n + 12), T.beat * len * 0.5, 'sine', 0.025, 0, at, musG);
      next += T.beat * len; mi++;
    }
    while (barT < ac.currentTime + 0.4) {
      const b = T.bass[bi % T.bass.length], at = barT - ac.currentTime;
      for (let k = 0; k < 4; k++) tone(N(b + (k % 2 ? 7 : 0)), T.beat * 0.8, 'triangle', 0.12, 0, at + k * T.beat, musG);
      barT += T.beat * 4; bi++;
    }
  }, 100);
}

let lastSay = 0;
export function say(text, force) {
  if (!A.voice || !('speechSynthesis' in window)) return;
  const now = performance.now(); if (!force && now - lastSay < 1200) return; lastSay = now;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.rate = 1.02; u.pitch = 1.35; u.volume = 0.9;
    speechSynthesis.speak(u);
  } catch (e) { }
}
