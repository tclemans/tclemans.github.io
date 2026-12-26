import { THREE, Bucket, at, paint, merge, clamp, lerp, damp, wrapA, rnd, pick, starShape } from './util.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import * as WD from './world.js';
import { buildCar, addDriver, MODELS, PLAYABLE, PAINTS, DRIVERS } from './cars.js';
import { createToys } from './toys.js';
import { STICKERS, stickerSvg } from './stickers.js';
import { assist, resetAssist } from './assist.js';
import { A as AU, S, initAudio, engine, say, setMusic, setSound, suspend } from './audio.js';

const $ = id => document.getElementById(id);
const TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

// ================= Saved settings =================
const KEY = 'vroom-island-v1';
const DEF = { car: 'racer', paint: -1, driver: 'puppy', stars: 0, golden: [], limit: 15, rest: 60, xmas: 'december', steer: TOUCH ? 'easy' : 'point', sound: true, music: true, voice: true, used: 0, restUntil: 0, races: 0, trophies: [0, 0, 0], sky: 'cycle', jobs: true, gfx: 'auto', assist: true, stickers: [] };
let ST = { ...DEF };
try { Object.assign(ST, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { }
const locked = id => ST.stars < (MODELS[id].need || 0);
if (!MODELS[ST.car] || locked(ST.car)) ST.car = 'racer';
if (!Array.isArray(ST.stickers)) ST.stickers = [];
let saveT = 0;
function save() { try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) { } }
const XMAS = ST.xmas === 'always' || (ST.xmas === 'december' && new Date().getMonth() === 11);
AU.xmas = XMAS; AU.music = ST.music; AU.voice = ST.voice; AU.sound = ST.sound;
document.body.classList.toggle('xmas', XMAS);

// ================= Renderer / scene =================
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const DPR = window.devicePixelRatio || 1;
const FAST = ST.gfx === 'fast' || (ST.gfx !== 'best' && TOUCH && Math.min(screen.width, screen.height) < 500 && DPR < 2.5 && (navigator.hardwareConcurrency || 4) < 6);
const Q = { level: 0, base: Math.min(DPR, FAST ? 1.25 : TOUCH ? 1.75 : 2) };
renderer.setPixelRatio(Q.base); renderer.info.autoReset = false;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.62;
const scene = new THREE.Scene();
renderer.setClearColor(0x9fd2ff);
scene.fog = new THREE.Fog(0xbfe0ff, 170, 560);
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 4000);

// physically based sky with a moving sun
const sky = new Sky(); sky.scale.setScalar(3500); scene.add(sky);
const SU = sky.material.uniforms;
// the sky writes alpha 0 so the glow pass can skip it (only lamps, windows and sirens glow)
// without the glow pass the canvas itself would turn see-through (a white sky), so then it writes 1
const SKY_A = { value: 0 };
sky.material.onBeforeCompile = sh => {
  sh.uniforms.uSkyA = SKY_A; sh.fragmentShader = 'uniform float uSkyA;\n' + sh.fragmentShader; 
  // by day the scattering model washes out to white, so blend in a proper blue; sunrise and sunset stay as they are
  sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', `
    float up = max(0.0, normalize(vWorldPosition - cameraPosition).y), dayK = smoothstep(0.1, 0.4, vSunDirection.y);
    vec3 blue = mix(vec3(${XMAS ? '0.42, 0.85, 1.35' : '0.3, 0.78, 1.4'}), vec3(${XMAS ? '0.03, 0.3, 1.05' : '0.01, 0.24, 1.0'}), pow(smoothstep(0.0, 0.75, up), 0.6));
    float sunK = max(0.0, dot(normalize(vWorldPosition - cameraPosition), vSunDirection));
    blue += vec3(1.0, 0.9, 0.7) * (pow(sunK, 90.0) * 0.7 + pow(sunK, 2000.0) * 8.0);
    gl_FragColor = vec4( mix(min(texColor, vec3(60.0)), blue, dayK), uSkyA );`); };
SU.turbidity.value = XMAS ? 2.5 : 3.2; SU.rayleigh.value = XMAS ? 1.4 : 1.15; SU.mieCoefficient.value = 0.004; SU.mieDirectionalG.value = 0.82;
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene(), envSky = new Sky(); envSky.scale.setScalar(1000); envScene.add(envSky);
envScene.add(new THREE.Mesh(new THREE.CircleGeometry(900, 24).rotateX(-Math.PI / 2).translate(0, -8, 0), new THREE.MeshBasicMaterial({ color: XMAS ? 0xb9c6d6 : 0x4f7a3a })));
Object.assign(envSky.material.uniforms.turbidity, { value: SU.turbidity.value }); envSky.material.uniforms.rayleigh.value = SU.rayleigh.value;
let envRT = null;
function bakeEnv() {
  envSky.material.uniforms.sunPosition.value.copy(SU.sunPosition.value);
  const rt = pmrem.fromScene(envScene, 0, 1, 1200);
  if (envRT) envRT.dispose(); envRT = rt; scene.environment = rt.texture;
}

const hemi = new THREE.HemisphereLight(0xdfeeff, XMAS ? 0xa7b4c4 : 0x5d8a3c, 0.9); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
sun.castShadow = true; sun.shadow.mapSize.set(FAST ? 1024 : 2048, FAST ? 1024 : 2048);
const sc = sun.shadow.camera; sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 300;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.5; if (!FAST) sun.shadow.radius = 3;
scene.add(sun, sun.target);
const moon = new THREE.DirectionalLight(0x9fb8ff, 0); scene.add(moon, moon.target);

// clouds
const cb = new Bucket();
// cumulus clouds: many soft puffs per cloud, flat bottoms, shaded darker underneath
for (let k = 0; k < 24; k++) {
  const a2 = k / 24 * Math.PI * 2 + rnd(-0.12, 0.12), r = rnd(420, 760), x = Math.cos(a2) * r, z = Math.sin(a2) * r, base = rnd(105, 170), big = rnd(0.8, 1.35);
  for (let j = 0; j < 9; j++) {
    let g = new THREE.IcosahedronGeometry(rnd(11, 24) * big, 2); const u = j / 9; g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
    g.scale(1.35, 0.85, 1.1); g.translate(x + rnd(-40, 40) * big, base + rnd(2, 14) * big * (1 - Math.abs(u - 0.5)), z + rnd(-18, 18) * big);
    const P = g.attributes.position, C = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { if (P.getY(i) < base) P.setY(i, base + (P.getY(i) - base) * 0.12); const kk = 0.66 + 0.34 * Math.min(1, Math.max(0, (P.getY(i) - base) / 26)); C[i * 3] = kk; C[i * 3 + 1] = kk * 1.01; C[i * 3 + 2] = kk * 1.04; }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.computeVertexNormals(); cb.list.push(g.toNonIndexed());
  }
}
const cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, emissive: 0x9aa6b8, transparent: true, opacity: 0.95 });
const clouds = cb.mesh(cloudMat); scene.add(clouds);

// night stars + moon
const starPts = (() => {
  const n = 900, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const u = Math.random(), v = Math.random() * 0.9 + 0.08, th = u * Math.PI * 2, ph = Math.acos(1 - v); p[i * 3] = Math.sin(ph) * Math.cos(th) * 1500; p[i * 3 + 1] = Math.cos(ph) * 1500; p[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * 1500; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  m.frustumCulled = false; scene.add(m); return m;
})();
const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(40, 20, 14), new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false, transparent: true, opacity: 0 })); scene.add(moonMesh);

// Shader detail for every untextured world surface. Everything is made in the shader from world position,
// so there are no image files: asphalt with stones and patches, worn road paint, paving slabs, bricks,
// wooden siding, roof shingles, concrete, grass and sparkly snow. Each pattern also bends the lighting
// (bump) and changes shininess, so surfaces catch the sun like real materials.
const T_U = { value: 0 };
const NOISE_GLSL = `
varying vec3 vWP; varying vec3 vWN; uniform float uTime;
float gH = 0.0, gR = 0.0, gB = 1.0;
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float h2(vec2 p){ return h3(vec3(p, 1.7)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return n3(p) * 0.5 + n3(p * 2.03) * 0.25 + n3(p * 4.01) * 0.125 + n3(p * 8.02) * 0.0625; }
vec3 bumpN(vec3 n, vec3 pos, float h, float s){
  vec3 dpx = dFdx(pos), dpy = dFdy(pos); float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1);
  vec3 g = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * n - s * g);
}
float lum3(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
`;
function detail(mat, kind = 'world', snowy = false) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = T_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    let body;
    if (kind === 'ground') body = snowy ? `
  float g = fbm(vWP * 0.35);
  diffuseColor.rgb *= 0.9 + 0.12 * g;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.93, 0.96, 1.04), smoothstep(0.4, 0.8, n3(vWP * 0.04)));
  gH = fbm(vWP * 0.6) * 0.12 + n3(vWP * 6.0) * 0.01; gB = 1.0;
  float sp = step(0.992, h3(floor(vWP * 22.0))) * (1.0 - smoothstep(0.01, 0.04, length(fwidth(vWP))));
  gR = -0.45 * sp;
  diffuseColor.rgb += sp * 0.25;` : `
  float g = n3(vWP * 1.7) * 0.5 + n3(vWP * 0.23) * 0.35 + n3(vWP * 7.0) * 0.15;
  float blade = n3(vec3(vWP.x * 9.0, 0.0, vWP.z * 9.0));
  diffuseColor.rgb *= 0.74 + 0.36 * g + 0.14 * (blade - 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.08, 0.95, 0.72), smoothstep(0.55, 0.8, n3(vWP * 0.05)) * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.33, 0.22) * 0.8, smoothstep(0.78, 0.92, n3(vWP * 0.11 + 7.0)) * 0.55);
  gH = blade * 0.03 + fbm(vWP * 0.5) * 0.1; gR = 0.05;`;
    else if (kind === 'leaf') body = `
  float n = n3(vWP * 2.2), n2 = n3(vWP * 7.0), n4 = h3(floor(vWP * 16.0));
  diffuseColor.rgb *= 0.72 + 0.4 * n + 0.22 * (n2 - 0.5) + 0.1 * (n4 - 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.15, 1.1, 0.7), smoothstep(0.6, 0.9, n2) * 0.4);
  gH = n * 0.12 + n2 * 0.06 + n4 * 0.015; gB = 1.0; gR = 0.0;`;
    else if (kind === 'road') body = `
  float up = abs(vWN.y); vec3 c = diffuseColor.rgb; float L = lum3(c), sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  if (up > 0.9) {
    if (L < 0.3 && sat < 0.2) { // asphalt
      float fw = length(fwidth(vWP)), kk = 1.0 - smoothstep(0.008, 0.04, fw); // fade fine grain with distance (no shimmer)
      float st = n3(vWP * 30.0), st2 = h3(floor(vWP * 45.0)), patchy = smoothstep(0.62, 0.7, n3(vWP * 0.09 + 3.0));
      diffuseColor.rgb *= 0.82 + 0.28 * fbm(vWP * 0.8) + 0.1 * (st - 0.5) * kk;
      diffuseColor.rgb += step(0.94, st2) * 0.05 * kk;
      diffuseColor.rgb *= 1.0 - patchy * 0.18;
      gH = (st * 0.004 + st2 * 0.003) * kk + fbm(vWP * 0.8) * 0.01; gB = 1.0; gR = 0.08 - patchy * 0.12;
    } else if (sat > 0.25 || L > 0.85) { // road paint
      float worn = smoothstep(0.55, 0.75, fbm(vWP * 3.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.21, 0.23), worn * 0.55);
      gH = n3(vWP * 30.0) * 0.003; gR = -0.1;
    } else { // paving slabs
      vec2 q = vWP.xz / 1.5; vec2 f = abs(fract(q) - 0.5);
      float joint = smoothstep(0.47, 0.49, max(f.x, f.y));
      float slab = h2(floor(q));
      diffuseColor.rgb *= (0.9 + 0.12 * slab) * (0.92 + 0.12 * fbm(vWP * 2.0)) * (1.0 - joint * 0.35);
      gH = -joint * 0.01 + n3(vWP * 20.0) * 0.002; gR = 0.0;
    }
  } else { // kerbs
    diffuseColor.rgb *= 0.85 + 0.2 * fbm(vWP * 3.0);
    gH = n3(vWP * 18.0) * 0.004;
  }`;
    else body = `
  float up = abs(vWN.y); vec3 c = diffuseColor.rgb;
  float g = fbm(vWP * 1.3);
  if (up < 0.35) {
    float t = abs(vWN.x) > abs(vWN.z) ? vWP.z : vWP.x;
    float ground = mix(0.6, 1.0, smoothstep(0.0, 1.4, vWP.y - max(0.0, vWP.y - 40.0)));
    if (c.g < c.r * 0.3 && c.b < c.r * 0.3 && c.r > 0.2 && c.r < 0.66) { // brick
      float row = floor(vWP.y / 0.24), bx = t / 0.5 + 0.5 * mod(row, 2.0);
      vec2 f = vec2(fract(bx), fract(vWP.y / 0.24));
      float mortar = max(smoothstep(0.9, 0.96, f.y), smoothstep(0.94, 0.98, abs(f.x - 0.5) * 2.0));
      float id = h2(vec2(floor(bx), row));
      diffuseColor.rgb *= (0.78 + 0.32 * id) * (0.9 + 0.15 * g);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.74, 0.68), mortar * 0.85);
      gH = (1.0 - mortar) * 0.012 + n3(vWP * 25.0) * 0.002; gR = 0.05;
    } else if (vWP.y < 14.0) { // painted wooden siding
      float b = fract(vWP.y / 0.3);
      float lip = smoothstep(0.0, 0.08, b) * (1.0 - smoothstep(0.9, 1.0, b));
      diffuseColor.rgb *= (0.86 + 0.14 * lip) * (0.93 + 0.1 * g);
      gH = b * 0.012; gR = -0.1;
    } else { // tall buildings: rendered concrete panels
      vec2 q = vec2(t / 3.0, vWP.y / 3.0); vec2 f = abs(fract(q) - 0.5);
      float seam = smoothstep(0.485, 0.495, max(f.x, f.y));
      diffuseColor.rgb *= (0.88 + 0.16 * g) * (1.0 - seam * 0.25) * (0.96 + 0.08 * h2(floor(q)));
      gH = -seam * 0.01 + n3(vWP * 12.0) * 0.003;
    }
    diffuseColor.rgb *= ground;
    float streak = smoothstep(0.6, 1.0, n3(vec3(t * 2.0, vWP.y * 0.25, 0.0))) * 0.1;
    diffuseColor.rgb *= 1.0 - streak;
  } else if (up < 0.95) { // roof shingles
    float rowF = vWP.y * 4.0, row = floor(rowF);
    float t = abs(vWN.x) > abs(vWN.z) ? vWP.z : vWP.x;
    float tab = floor(t * 2.6 + 0.5 * mod(row, 2.0));
    float id = h2(vec2(tab, row)), b = fract(rowF);
    float edge = smoothstep(0.0, 0.12, b);
    float gap = smoothstep(0.92, 0.98, abs(fract(t * 2.6 + 0.5 * mod(row, 2.0)) - 0.5) * 2.0);
    diffuseColor.rgb *= (0.8 + 0.25 * id) * (0.75 + 0.25 * edge) * (1.0 - gap * 0.3) * (0.92 + 0.12 * g);
    gH = b * 0.02 - gap * 0.005; gR = 0.05 * id;
  } else { // flat tops: concrete / weathered
    diffuseColor.rgb *= 0.88 + 0.14 * g + 0.06 * (n3(vWP * 14.0) - 0.5);
    gH = n3(vWP * 10.0) * 0.004 + g * 0.01;
  }`;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{' + body + '\n}')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + gR, 0.04, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bumpN(normal, -vViewPosition, gH, gB);');
  };
  mat.customProgramCacheKey = () => 'detail:' + kind + snowy;
  return mat;
}
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.6, 'rgba(0,0,0,.25)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const waterMat = new THREE.MeshStandardMaterial({ color: 0x1b8fc9, roughness: 0.22, metalness: 0.0, transparent: true, opacity: 0.9, envMapIntensity: 0.32 });
waterMat.onBeforeCompile = sh => {
  sh.uniforms.uTime = T_U;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uTime;')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec2 p = vWP.xz; float t = uTime;
  vec2 gr = vec2(0.0);
  gr += vec2(0.8, 0.3) * cos(dot(p, vec2(0.8, 0.3)) * 0.35 + t * 1.3) * 0.10;
  gr += vec2(-0.4, 0.9) * cos(dot(p, vec2(-0.4, 0.9)) * 0.55 + t * 1.7) * 0.07;
  gr += vec2(0.6, -0.7) * cos(dot(p, vec2(0.6, -0.7)) * 1.3 + t * 2.3) * 0.05;
  gr += vec2(-0.9, -0.2) * cos(dot(p, vec2(-0.9, -0.2)) * 2.9 + t * 3.1) * 0.03;
  normal = normalize(normal + (viewMatrix * vec4(-gr.x, 0.0, -gr.y, 0.0)).xyz);
}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
{
  // shallow turquoise near the beach, deep blue further out, and foam that laps at the shore
  vec2 a = abs(vWP.xz); float r = pow(pow(a.x, 4.0) + pow(a.y, 4.0), 0.25);
  if (r > ${WD.EDGE - 30}.0) {
    float shore = r - ${WD.EDGE + 8.9};
    float wob = sin(vWP.x * 0.21 + uTime * 0.7) * 0.6 + sin(vWP.z * 0.17 - uTime * 0.9) * 0.6;
    vec3 shallow = vec3(0.02, 0.28, 0.33), deep = vec3(0.0, 0.06, 0.18);
    diffuseColor.rgb = mix(shallow, deep, smoothstep(0.0, 45.0, shore));
    float wave = 0.5 + 0.5 * sin(shore * 1.1 - uTime * 1.6 + wob);
    float foam = (1.0 - smoothstep(0.0, 2.6, shore + wob * 0.5)) * smoothstep(-1.0, 0.2, shore + wob * 0.5);
    foam = max(foam, smoothstep(0.86, 0.99, wave) * (1.0 - smoothstep(1.0, 7.0, shore)) * 0.35);
    float speck = fract(sin(dot(floor(vWP.xz * 3.0), vec2(12.9898, 78.233))) * 43758.5453);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.98, 1.0), foam * (0.65 + 0.35 * speck));
    diffuseColor.a = mix(0.95, 1.0, foam);
  }
}`);
};
// Glowing surfaces write alpha above 1 into the (half-float) frame so the glow pass picks out only them.
function glowMark(mat, expr) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => { prev && prev(sh, r); sh.fragmentShader = sh.fragmentShader.replace(/}\s*$/, `  gl_FragColor.a = ${expr};\n}`); };
  mat.customProgramCacheKey = () => 'glow:' + expr + (prev ? prev.toString() : '');
  return mat;
}
const mats = {
  world: detail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 })),
  ground: detail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: XMAS ? 0.7 : 0.95, metalness: 0 }), 'ground', XMAS),
  road: detail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }), 'road'),
  leaf: detail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 }), 'leaf'),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  win: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.65, emissive: 0xffc77a, emissiveIntensity: 0 }),
  car: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.06 }),
  wheel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }),
  rim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.9 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x0f1c2e, roughness: 0.03, metalness: 0.3, transparent: true, opacity: 0.66, clearcoat: 1, envMapIntensity: 1.6 }),
  lamp: new THREE.MeshBasicMaterial({ vertexColors: true }),
  blob: new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  water: waterMat,
  bright: new THREE.MeshBasicMaterial({ vertexColors: true }),
  red: new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff0000, emissiveIntensity: 0.4 }),
  blue: new THREE.MeshStandardMaterial({ color: 0x2050ff, emissive: 0x0030ff, emissiveIntensity: 0.4 }),
};
glowMark(mats.glow, '1.0 + clamp((length(diffuse) - 2.2) * 0.6, 0.0, 1.5)'); glowMark(mats.lamp, '1.0 + clamp((length(diffuse) - 2.2) * 0.6, 0.0, 1.5)'); glowMark(mats.win, '1.0 + min(0.6, length(emissive) * 0.4)'); glowMark(mats.red, '1.0 + min(1.5, length(emissive) * 0.4)'); glowMark(mats.blue, '1.0 + min(1.5, length(emissive) * 0.4)'); mats.mark = glowMark;
if (FAST) { mats.car = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.15 }); }

// ================= Film look: ambient occlusion, glow, anti-aliasing, colour grade =================
// best: everything (desktops and big tablets); auto on phones: glow and grade, no AO; fast: plain render.
const BIG = !TOUCH || Math.min(screen.width, screen.height) >= 700;
const FX = { on: !FAST, ao: !FAST && (ST.gfx === 'best' || (ST.gfx === 'auto' && BIG)), bloom: !FAST };
let composer = null, aoPass = null, bloomPass = null, gradePass = null;
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uNight: { value: 0 }, uSat: { value: 1.12 }, uContrast: { value: 1.08 }, uVig: { value: 0.32 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uNight, uSat, uContrast, uVig; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSat + uNight * 0.05);
      c.rgb = (c.rgb - 0.5) * uContrast + 0.5;
      // warm highlights, cool shadows (stronger blue at night)
      c.rgb += vec3(0.025, 0.012, -0.02) * smoothstep(0.45, 1.0, l) + vec3(-0.015, 0.0, 0.03 + uNight * 0.03) * (1.0 - smoothstep(0.0, 0.45, l));
      vec2 d = vUv - 0.5; c.rgb *= 1.0 - uVig * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
      gl_FragColor = vec4(clamp(c.rgb, 0.0, 1.0), 1.0);
    }`,
};
function buildComposer() {
  if (!FX.on) { composer = null; return; }
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: renderer.capabilities.isWebGL2 ? 4 : 0 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  if (FX.ao) {
    aoPass = new GTAOPass(scene, camera, 2, 2);
    aoPass.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.6, thickness: 6, scale: 1.25, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
    aoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    aoPass.blendIntensity = 0.9;
    composer.addPass(aoPass);
  }
  if (FX.bloom) {
    bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.5, 1.7);
    const hp = bloomPass.materialHighPassFilter;
    // only pixels marked as glowing (alpha above 1.5, see glowMark) feed the glow
    hp.fragmentShader = hp.fragmentShader.replace('gl_FragColor = mix( outputColor, texel, alpha );', 'gl_FragColor = vec4(texel.rgb * smoothstep(1.2, 2.0, texel.a), 1.0);');
    composer.addPass(bloomPass);
  }
  composer.addPass(new OutputPass());
  gradePass = new ShaderPass(GradeShader); composer.addPass(gradePass);
}
buildComposer();
function dropFx(what) { // called by the speed watcher when the device struggles
  if (what === 'ao' && aoPass) { aoPass.enabled = false; }
  if (what === 'all') { FX.on = false; composer = null; }
}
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
const puffs = new Parts(220, new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.7, depthWrite: false }));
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
const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc400, emissive: 0xc97a00, emissiveIntensity: 0.6, metalness: 0.15, roughness: 0.25 });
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
function setPlayerCar(keepJob) {
  if (car) { scene.remove(car.root); car.root.traverse(o => { if (o.isMesh && o.parent === car.inner) o.geometry.dispose(); }); }
  car = buildCar(ST.car, carOpts(ST.car, ST.paint, ST.driver), mats);
  scene.add(car.root);
  if (booted) { attachHeadlights(); if (keepJob) placeParcel(); else clearJob(); }
}
let booted = false;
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
// points along every road loop, for putting a stuck car back on the road
let ROADPTS = null;
function nearestRoad(x, z) {
  if (!ROADPTS) { ROADPTS = []; for (const lp of LOOPS) for (let s = 0; s < lp.total; s += 3) ROADPTS.push(loopSample(lp, s)); }
  let best = null, bd = 1e18;
  for (const q of ROADPTS) { const d = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (d < bd) { bd = d; best = q; } }
  return best;
}
function unstick() {
  if (state !== 'play' || R.st === 'count') return;
  const q = nearestRoad(P.x, P.z); if (!q) return;
  const yaw = Math.cos(q[2] - P.yaw) >= 0 ? q[2] : q[2] + Math.PI; // keep roughly the way the car was facing
  Object.assign(P, { x: q[0], z: q[1], y: WD.groundAt(q[0], q[1]) + 0.3, yaw, speed: 0, vy: 0, kx: 0, kz: 0, pitch: 0, roll: 0, yawRate: 0, trick: null, air: 0 });
  camYaw = yaw; stuckT = 0; resetAssist(); $('btnFix').classList.remove('hint');
  puff(P.x, P.y + 0.5, P.z, 0xffffff, 12, 3, 0.8); S.whoosh(); say('Back on the road!', true);
}
let stuckT = 0;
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
// Easy buttons: the car drives by itself, big left and right arrows turn it
function holdKey(el, k) {
  const on = e => { e.stopPropagation(); e.preventDefault(); initAudio(); IN[k] = true; el.classList.add('down'); };
  const off = () => { IN[k] = false; el.classList.remove('down'); };
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointerleave', off); el.addEventListener('pointercancel', off);
}
holdKey($('btnL'), 'eL'); holdKey($('btnR'), 'eR');
function setEasy() { document.body.classList.toggle('easy', ST.steer === 'easy'); }
setEasy();
press($('btnHonk'), () => honk());
press($('btnFix'), () => unstick());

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
function setStars() { // the thin bar under the count fills up towards the next car
  $('starN').textContent = ST.stars;
  const next = PLAYABLE.find(id => MODELS[id].need > ST.stars), prev = Math.max(0, ...PLAYABLE.map(id => MODELS[id].need || 0).filter(n => n <= ST.stars));
  $('stars').classList.toggle('all', !next); if (next) $('stars').style.setProperty('--p', (ST.stars - prev) / (MODELS[next].need - prev));
}
// ================= Sticker book =================
let stickQ = [], stickT = 0;
function sticker(id) {
  if (state !== 'play' || ST.stickers.includes(id)) return;
  ST.stickers.push(id); save(); stickQ.push(STICKERS.find(s => s.id === id));
}
function stickerTick(dt) {
  if (stickT > 0) { stickT -= dt; if (stickT <= 0) $('newSticker').className = ''; return; }
  if (!stickQ.length || toastT > 0) return; // wait for the big words to finish
  const s = stickQ.shift(), all = ST.stickers.length === STICKERS.length && !stickQ.length;
  $('newSticker').innerHTML = stickerSvg(s) + `<span>${all ? 'Sticker book full!' : 'New sticker!'}</span>`; $('newSticker').className = 'on'; stickT = 2.6; S.sticker();
  if (all) { say('You filled the whole sticker book!', true); confettiAt(P.x, P.y + 2, P.z, 220); addStars(50); }
}
function renderBook() {
  $('bookN').textContent = `${ST.stickers.length} of ${STICKERS.length}`; const g = $('bookGrid'); g.innerHTML = '';
  for (const s of STICKERS) {
    const got = ST.stickers.includes(s.id), b = document.createElement('button'); b.className = 'stk' + (got ? ' got' : ''); b.innerHTML = stickerSvg(s) + `<span>${got ? s.name : s.hint}</span>`;
    b.onclick = () => { S.click(); say(got ? s.name + '!' : s.hint, true); }; g.appendChild(b);
  }
}
$('bookBtn').onclick = () => { initAudio(); S.click(); renderBook(); $('book').className = 'on'; };
$('bookClose').onclick = () => { S.click(); $('book').className = ''; };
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
  if (kind === 'rocket') { if (P.boost > 0.2 || R.st === 'count') return; P.boost = 1.1; }
  if (kind === 'roar') shake = 0.3;
  toys.honk();
  S.honk(kind); pop({ jingle: '♪ ♫', roar: 'ROAR!', rocket: 'Blast off!', truck: 'Honk honk!' }[kind] || 'Beep beep!', P.x, P.y + 3.4, P.z, 'honk');
  // traffic hops out of the way a little
  for (const t of traffic) if (Math.hypot(t.x - P.x, t.z - P.z) < 18 && t.grounded) { t.vy = 7; t.grounded = false; }
}
function addStars(n, x, y, z) {
  const had = ST.stars; ST.stars += n; setStars();
  const won = PLAYABLE.find(id => MODELS[id].need > had && MODELS[id].need <= ST.stars);
  if (won) setTimeout(() => { toast('New car!', MODELS[won].name + ' is in your garage', 3200, 'gold'); say('You earned a new car! The ' + MODELS[won].name + '!', true); S.golden(); confettiAt(P.x, P.y + 2, P.z, 160); $('carBtn').classList.add('gift'); save(); }, 500); $('stars').classList.remove('bump'); void $('stars').offsetWidth; $('stars').classList.add('bump');
}
const POWERS = {
  rocket: { name: 'Rocket!', t: 5, col: '#ff6a2b' }, giant: { name: 'Giant car!', t: 9, col: '#9b5cf6' },
  bouncy: { name: 'Bouncy!', t: 9, col: '#ff4f9a' }, rainbow: { name: 'Rainbow!', t: 10, col: '#2fb5ff' }, magnet: { name: 'Star magnet!', t: 10, col: '#ffcc1a' },
};
let lastPower = '';
function givePower() {
  let k; do k = pick(Object.keys(POWERS)); while (k === lastPower); lastPower = k;
  sticker('power'); P.power = k; P.powerT = POWERS[k].t; if (k === 'rocket') { P.boost = 5; S.whoosh(); }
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
  camYaw = Math.PI; resetAssist(); S.beep(false); say('Race time! Ready?', true);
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
  sticker('race'); ST.races++; ST.trophies[place - 1 > 2 ? 2 : place - 1]++; save();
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
        top = (ST.steer === 'easy' ? 17.2 * car.M.speed : 25) * r.skill * clamp(1 - gap / 40, 0.35, 1.12);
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
    if (t.car.bar) { const on = (performance.now() / 250 | 0) % 2; t.car.bar.r.material.emissiveIntensity = on ? 7 : 0.1; t.car.bar.b.material.emissiveIntensity = on ? 0.1 : 7; }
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
// ================= Game controller (Xbox and similar) =================
// Right trigger drives, left trigger reverses, left stick or d-pad steers, A jumps, B honks,
// Y puts the car back on the road, Start or A starts from the menu.
const PAD = { prev: [], on: false };
addEventListener('gamepadconnected', () => { if (!PAD.on) { PAD.on = true; toast('Controller ready!', 'Right trigger to drive, A to jump', 2400); } });
function padState() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const g = [...pads].find(p => p && p.connected); if (!g) return null;
  const b = i => g.buttons[i] ? g.buttons[i].value || (g.buttons[i].pressed ? 1 : 0) : 0;
  const ax = Math.abs(g.axes[0] || 0) > 0.15 ? g.axes[0] : 0;
  const thr = b(7) - b(6) || ((g.axes[1] || 0) < -0.5 ? 1 : (g.axes[1] || 0) > 0.6 ? -1 : 0) || (b(12) - b(13));
  return { thr, steer: clamp(-ax * 1.2 + b(14) - b(15), -1, 1) };
}
function padButtons() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const g = [...pads].find(p => p && p.connected); if (!g) return;
  const now = g.buttons.map(x => x.pressed), was = PAD.prev, hit = i => now[i] && !was[i];
  if (now.some(Boolean)) initAudio();
  if (state === 'play') {
    if (hit(0)) hop(); if (hit(1) || hit(2)) honk(); if (hit(3)) unstick();
    if (hit(9)) $('carBtn').click();
  } else if (state === 'menu') {
    const ax = g.axes[0] || 0, wasAx = PAD.ax || 0;
    if (hit(14) || (ax < -0.6 && wasAx >= -0.6)) $('prevCar').click();
    if (hit(15) || (ax > 0.6 && wasAx <= 0.6)) $('nextCar').click();
    if (hit(0) || hit(9)) $('go').click();
    PAD.ax = ax;
  }
  PAD.prev = now;
}
function updatePlayer(dt) {
  const M = car.M;
  // --- input ---
  let thr = 0, steerTo = null, steer = 0;
  const K = IN.keys, kUp = K.ArrowUp || K.KeyW, kDn = K.ArrowDown || K.KeyS, kL = K.ArrowLeft || K.KeyA, kR = K.ArrowRight || K.KeyD;
  const locked = R.st === 'count';
  const easy = ST.steer === 'easy';
  if (easy && !(kUp || kDn || kL || kR) && state === 'play') {
    thr = 0.8; steer = (IN.eL ? 1 : 0) - (IN.eR ? 1 : 0);
    if (ST.assist && !IN.joy && !locked && !PAD.on) {
      const a = assist(P, car.rad * P.scale, dt, steer, R.st === 'run' || R.st === 'done');
      if (a && a.rescue) { unstick(); return; }
      if (a) { thr = a.thr; steer = a.steer; }
    }
  }
  if (kUp || kDn || kL || kR) { thr = kUp ? 1 : kDn ? -1 : 0; steer = (kL ? 1 : 0) - (kR ? 1 : 0); }
  else if (IN.joy) {
    const mag = Math.min(1, Math.hypot(IN.jx, IN.jy));
    if (mag > 0.18) {
      if (ST.steer !== 'classic') {
        const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
        const wx = fx * IN.jy + rx * IN.jx, wz = fz * IN.jy + rz * IN.jx;
        steerTo = Math.atan2(wx, wz); thr = Math.min(1, (mag - 0.18) / 0.6 + 0.35);
      } else { steer = clamp(-IN.jx * 1.4, -1, 1); thr = clamp(IN.jy * 1.4, -1, 1); }
    }
  }
  // controller
  const gp = padState();
  if (gp && !(kUp || kDn || kL || kR || IN.joy)) { thr = gp.thr; steer = gp.steer; }
  if (locked) { thr = 0; steer = 0; steerTo = null; }
  // if the car is pushing but not moving for a few seconds, the fix-it button wiggles
  if (Math.abs(thr) > 0.3 && Math.abs(P.speed) < 1.2 && P.grounded) stuckT += dt; else stuckT = Math.max(0, stuckT - dt * 2);
  if (P.inWater && Math.abs(P.speed) < 2) stuckT += dt;
  $('btnFix').classList.toggle('hint', stuckT > 3);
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
  let maxS = 24 * M.speed * (P.scale > 1.3 ? 1.1 : 1) * (ST.steer === 'easy' ? 0.72 : 1);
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
    for (const b of WD.bouncePads) if (Math.hypot(P.x - b.x, P.z - b.z) < b.r && P.y < 1) { P.vy = 27; P.grounded = false; P.air = 0.01; S.boing(); b.sq = 1; pop('Boing!', P.x, P.y + 3, P.z, 'big'); say('Boing!'); sticker('boing'); }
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
    if (wasAir > 1.1) { const w = pick(['Super jump!', 'Wow!', 'Awesome!', 'Big air!']); toast(w, '', 1100); say(w); addStars(2); sticker('jump'); burst(P.x, P.y + 1, P.z, 18); }
    if (P.trick) { // landed mid-trick: just finish it smoothly
      P.trick = null;
    }
  }
  if (P.trick) {
    P.trick.t += dt / 0.75;
    if (P.trick.t >= 1) { const w = pick(['Cool trick!', 'Wow!', 'Spin-tastic!', 'Amazing!']); pop(w, P.x, P.y + 3, P.z, 'big'); say(w); addStars(3); sticker('trick'); burst(P.x, P.y + 1, P.z, 16); P.trick = null; }
  }
  // water
  const surf = WD.surfaceAt(P.x, P.z);
  if ((surf === 'water' && P.y < -0.5) || (surf === 'pool' && P.y < 0.6)) {
    if (!P.wet && Math.abs(P.speed) > 4) { S.splash(); for (let k = 0; k < 18; k++) sparks.spawn(P.x, P.y + 0.5, P.z, rnd(-6, 6), rnd(5, 11), rnd(-6, 6), 0.8, 0.3, 0xbfeaff, 18); }
    P.wet = true; if (surf === 'water') sticker('splash');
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
  } else if (P.inWash) { P.inWash = false; let c; do c = Math.random() * PAINTS.length | 0; while (c === ST.paint || (ST.paint < 0 && c === car.M.paint)); // out comes a freshly painted car
    ST.paint = c; save(); setPlayerCar(true); toast('New colour!', 'Squeaky clean', 1400); say('Wow, a new colour!'); S.ring(); burst(P.x, P.y + 1.5, P.z, 26, [PAINTS[c], 0xffffff], 8, 0.35); sticker('wash'); }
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
  car.tilt.rotation.set(P.pitch + tx, ty + (P.slip || 0), P.roll + tz);
  driftFx(dt);
  const sq = P.squash, s = P.scale;
  car.tilt.scale.set(s * (1 + sq * 0.12), s * (1 - sq * 0.22), s * (1 + sq * 0.12));
  car.tilt.position.y = 0.9 * s;
  if (car.bar) { const on = (performance.now() / 220 | 0) % 2; car.bar.r.material.emissiveIntensity = on ? 7 : 0.1; car.bar.b.material.emissiveIntensity = on ? 0.1 : 7; }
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
    if (state === 'menu' && Math.abs(s.x - P.x) < 14 && Math.abs(s.z - P.z) < 14) { _m4.makeScale(0, 0, 0); starMesh.setMatrixAt(i, _m4); continue; } // clear view of the car in the garage
    _e.set(0, t * 2.2 + i, 0); _q.setFromEuler(_e); _p.set(s.x, s.y + Math.sin(t * 2 + i) * 0.18, s.z); _s.setScalar(1);
    _m4.compose(_p, _q, _s); starMesh.setMatrixAt(i, _m4);
  }
  starMesh.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < balloons.length; i++) {
    const b = balloons[i];
    if (!b.on) { b.t -= dt; if (b.t <= 0) b.on = true; else { _m4.makeScale(0, 0, 0); balMesh.setMatrixAt(i, _m4); continue; } }
    const by = b.y + Math.sin(t * 1.3 + i) * 0.4;
    const dx = P.x - b.x, dy = P.y + 1 - by, dz = P.z - b.z, rr = 2.4 * P.scale;
    if (live && dx * dx + dy * dy + dz * dz < rr * rr + 2) { b.on = false; b.t = 30; S.pop(); sticker('balloon'); confettiAt(b.x, by, b.z, 40); addStars(2); pop('Pop!', b.x, by + 1, b.z, 'big'); continue; }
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
      g.found = true; g.grp.visible = false; ST.golden.push(g.i); save(); setGold(); sticker('gold');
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
    if (live && r.cd <= 0 && Math.abs(along) < 2.2 && side < r.r) { r.cd = 3; S.ring(); burst(r.p[0], r.p[1], r.p[2], 30); addStars(5); pop('Through the ring!', P.x, P.y + 3, P.z, 'big'); say('Ring!'); sticker('ring'); }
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
  { const f = WD.farm, k = WD.soccer, l = WD.lane; c.fillStyle = '#d9b77a'; c.fillRect(tx(f.x0), tx(f.z0), (f.x1 - f.x0) * MS, (f.z1 - f.z0) * MS); c.fillStyle = '#3f9e45'; c.fillRect(tx(k.x0), tx(k.z0), (k.x1 - k.x0) * MS, (k.z1 - k.z0) * MS); c.fillStyle = '#eebb78'; c.fillRect(tx(l.x0), tx(l.z - l.w / 2), (l.x1 - l.x0) * MS, l.w * MS); }
  c.strokeStyle = '#7a5236'; c.lineWidth = 1.6; c.beginPath(); WD.railPts.forEach((p, i) => i ? c.lineTo(tx(p[0]), tx(p[1])) : c.moveTo(tx(p[0]), tx(p[1]))); c.closePath(); c.stroke();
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
  for (const c of toys.train.cars) { mctx.fillStyle = '#e8262b'; mctx.beginPath(); mctx.arc((c.x + 280) * MS, (c.z + 280) * MS, 1.7, 0, 7); mctx.fill(); }
  mctx.restore();
  // player arrow in the middle, pointing where the car faces
  mctx.save(); mctx.translate(W2 / 2, W2 / 2); mctx.rotate(Math.PI - P.yaw);
  mctx.fillStyle = '#e8262b'; mctx.strokeStyle = '#fff'; mctx.lineWidth = W2 * 0.02;
  mctx.beginPath(); mctx.moveTo(0, -W2 * 0.09); mctx.lineTo(W2 * 0.06, W2 * 0.06); mctx.lineTo(0, W2 * 0.03); mctx.lineTo(-W2 * 0.06, W2 * 0.06); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
}

// ================= Play time limit =================
// Uses the play-time limit shared by all the kids' games (assets/playtime.js), so time counts across
// games and the same countdown pill shows here. One-time move of this game's old limit into it.
let state = 'menu';
const PT = window.PlayTime;
try {
  if (PT && !localStorage.getItem('kidsPlayTime.v1') && ST.limit > 0) localStorage.setItem('kidsPlayTime.v1', JSON.stringify({ limit: ST.limit, rest: ST.rest === 'tomorrow' ? 'day' : ST.rest, used: 0, last: 0, lock: null }));
} catch (e) { }
function checkRest() { if (PT && PT.locked()) { showRest(); return true; } return false; }
function showRest() {
  state = 'rest'; suspend(true);
  $('rest').className = 'on'; $('menu').className = ''; $('hud').className = '';
  $('restUntil').textContent = PT ? PT.restLine() : '';
  $('restCar').textContent = MODELS[ST.car].name;
}
function tickTime() { }
if (PT) {
  $('ptSlot').appendChild(PT.badge());
  PT.init({
    onWarn() { toast('One more minute!', 'Then your car needs a rest', 2600); say('One more minute, then time to park!', true); },
    onUp() { if (state === 'rest') return; say('Time to rest! Great driving!', true); state = 'resting'; setTimeout(showRest, 600); },
    onUnlock() { location.reload(); },
  });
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
  const lk = locked(id), need = MODELS[id].need; $('go').classList.toggle('locked', lk);
  $('go').innerHTML = lk ? `<i style="width:${Math.round(ST.stars / need * 100)}%"></i><b>${ST.stars} / ${need} stars</b>` : "Let's drive!";
  $('bookC').textContent = ST.stickers.length; $('carBtn').classList.remove('gift');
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
  if (locked(ST.car)) { S.bonk(); $('go').classList.remove('shake'); void $('go').offsetWidth; $('go').classList.add('shake'); say(`Collect ${MODELS[ST.car].need - ST.stars} more stars to drive the ${MODELS[ST.car].name}!`, true); return; }
  $('book').className = ''; resetAssist();
  state = 'play'; $('menu').className = ''; $('hud').className = 'on'; save();
  if (!J.kind) setTimeout(() => { if (state === 'play' && !J.kind) newJob(); }, 1500);
  if (!started) { started = true; say("Let's go!", true); toast("Let's go!", TOUCH && ST.steer === 'easy' ? 'Hold an arrow to turn' : TOUCH ? 'Touch and drag anywhere to drive' : 'Arrow keys to drive, space to jump', 2400); }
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
function openGrown() {
  const open = () => { prevState = state === 'rest' ? 'rest' : state; if (state === 'play') state = 'paused'; renderGrown(); $('grown').className = 'on'; };
  if (PT && state === 'rest') { PT.gate(() => PT.openPanel(() => { if (!checkRest()) { $('rest').className = ''; suspend(false); showMenu(); } })); return; }
  PT ? PT.gate(open) : open();
}
holdButton($('gear'), openGrown); holdButton($('gear2'), openGrown); holdButton($('restHold'), openGrown, 2000);
$('grownClose').onclick = () => {
  $('grown').className = ''; save();
  if (needReload) { location.reload(); return; }
  if (prevState === 'rest') { if (!checkRest()) { $('rest').className = ''; suspend(false); showMenu(); } }
  else if (prevState === 'play' || prevState === 'paused') state = 'play';
};
let needReload = false;
const OPTS = [
  { k: 'jobs', label: 'Car jobs: deliver presents, fires, ice cream, bus (turn off for free driving)', opts: [['On', true], ['Off', false]] },
  { k: 'steer', label: 'Steering', opts: [['Easy buttons (little kids)', 'easy'], ['Point where to go', 'point'], ['Classic stick', 'classic']] },
  { k: 'assist', label: 'Easy buttons: car keeps to the road and gets itself unstuck', opts: [['On', true], ['Off', false]] },
  { k: 'xmas', label: 'Christmas theme', opts: [['All of December', 'december'], ['Always on', 'always'], ['Off', 'off']], reload: true },
  { k: 'sound', label: 'Sounds', opts: [['On', true], ['Off', false]] },
  { k: 'music', label: 'Music', opts: [['On', true], ['Off', false]] },
  { k: 'voice', label: 'Talking voice', opts: [['On', true], ['Off', false]] },
  { k: 'sky', label: 'Time of day', opts: [['Day and night', 'cycle'], ['Always day', 'day'], ['Always night', 'night']] },
  { k: 'gfx', label: 'Graphics', opts: [['Automatic', 'auto'], ['Best', 'best'], ['Fast (older phones)', 'fast']], reload: true },
  { k: 'reset', label: 'Progress', opts: [['Clear stars, stickers and earned cars', 1]], act: true },
];
function renderGrown() {
  const body = $('grownBody'); body.innerHTML = '';
  if (PT) {
    const h = document.createElement('h3'); h.textContent = 'Play time (shared with the other games)'; body.appendChild(h);
    const ms = PT.left(), info = document.createElement('p'); info.className = 'info';
    info.textContent = ms === null ? 'No play-time limit is set.' : `About ${Math.max(1, Math.ceil(ms / 60000))} min of play left.`;
    body.appendChild(info); body.appendChild(PT.controls(() => renderGrown()));
  }
  for (const o of OPTS) {
    const h = document.createElement('h3'); h.textContent = o.label; body.appendChild(h);
    const row = document.createElement('div'); row.className = 'row';
    for (const [lab, v] of o.opts) {
      const b = document.createElement('button'); b.textContent = lab;
      if (!o.act && ST[o.k] === v) b.className = 'sel';
      b.onclick = () => {
        S.click();
        if (o.k === 'reset') { ST.stars = 0; ST.golden = []; ST.stickers = []; if (locked(ST.car)) { ST.car = 'racer'; menuState.i = 0; setPlayerCar(); } golden.forEach(g => { g.found = false; g.grp.visible = true; }); setStars(); setGold(); renderMenu(); }
        else {
          ST[o.k] = v; if (o.k === 'steer') setEasy(); if (o.reload) needReload = true;
          if (o.k === 'sound') setSound(v); if (o.k === 'music') setMusic(v); if (o.k === 'voice') AU.voice = v;
          if (o.k === 'jobs') { if (v) newJob(); else clearJob(); }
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
  renderer.setSize(w, h, false); camera.clearViewOffset(); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); if (bloomPass) bloomPass.resolution.set(w / 2, h / 2); }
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
    if (Q.level === 1) { renderer.setPixelRatio(Math.min(Q.base, 1.25)); dropFx('ao'); }
    if (Q.level === 2) { dropFx('all'); renderer.shadowMap.enabled = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
    if (Q.level === 3) { renderer.setPixelRatio(1); scene.fog.far = 380; }
    resize();
  }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { suspend(true); if (state === 'play') { state = 'paused'; pausedByHide = true; } } else { if (state !== 'rest') suspend(false); if (pausedByHide) { pausedByHide = false; state = 'play'; } } });
let pausedByHide = false;

// ================= Main loop =================
let last = performance.now(), T = 0, menuA = 0, ORB = null;
function frame(now) {
  requestAnimationFrame(frame);
  if (state === 'rest' || document.hidden) { last = now; return; }
  let dt = Math.max(0.001, Math.min(0.05, (now - last) / 1000)); last = now; T += dt;
  const side = state !== 'play' && innerHeight <= 520 && innerWidth > innerHeight; // phones held sideways: the garage panel sits on the right, so slide the view left
  if (side !== !!(camera.view && camera.view.enabled)) { if (side) camera.setViewOffset(innerWidth, innerHeight, innerWidth * 0.23, 0, innerWidth, innerHeight); else camera.clearViewOffset(); }
  if (state === 'play') {
    updatePlayer(dt); bumpCars(dt); updateCollect(dt, T); updateRace(dt); tickTime(dt);
    updateCamera(dt);
    saveT += dt; if (saveT > 5) { saveT = 0; save(); }
  } else {
    if (state === 'menu') {
      menuA += dt * 0.35;
      P.speed = 0; placeCar(car, P, 0); car.tilt.scale.setScalar(1); car.tilt.position.y = 0.9; car.tilt.rotation.set(0, 0, 0);
      const r = (car.len > 5.5 ? 14 : 10) * (innerWidth / innerHeight < 0.9 ? 1.25 : 1);
      if (ORB) camera.position.set(P.x + Math.sin(P.yaw + ORB.a) * ORB.r, P.y + ORB.h, P.z + Math.cos(P.yaw + ORB.a) * ORB.r);
      else camera.position.set(P.x + Math.sin(menuA) * r, P.y + 3.4, P.z + Math.cos(menuA) * r);
      camera.lookAt(P.x, P.y + (ORB ? ORB.ly : -0.4), P.z);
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
  if (snow) {
    const p = snow.geometry.attributes.position, a = p.array;
    for (let i = 0; i < a.length; i += 3) { a[i + 1] -= dt * (2 + (i % 7) * 0.3); a[i] += Math.sin(T + i) * dt * 0.4; if (a[i + 1] < 0) a[i + 1] += 50; }
    p.needsUpdate = true;
    snow.position.set(camera.position.x, camera.position.y - 25, camera.position.z);
  }
  padButtons(); document.body.classList.toggle('playing', state === 'play' || state === 'paused');
  T_U.value = T; skyUpdate(dt); skyFollow();
  updateFriends(dt); updateDucks(T); updateRobber(dt); toys.update(dt, state === 'play');
  if (state === 'play') { updateJob(dt); fireworks(dt); stickerTick(dt); if (NIGHT) sticker('night'); }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.className = ''; }
  if (state === 'play') drawMap(T);
  adapt(dt);
  frame2(); renderer.info.reset();
  SKY_A.value = composer ? 0 : 1;
  if (composer) { gradePass.uniforms.uNight.value = 1 - DAYF; composer.render(dt); } else renderer.render(scene, camera);
}

// ================= Grass =================
(function buildGrass() {
  if (XMAS) return;
  const n = FAST ? 3000 : 8000;
  const B = new Bucket();
  for (let k = 0; k < 3; k++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.09, 0, 0, 0.09, 0, 0, 0.01, 0.6, 0, -0.07, 0, 0.02, 0.05, 0, 0.02, -0.12, 0.45, 0.05], 3));
    g.computeVertexNormals(); const nr = g.attributes.normal; for (let i = 0; i < nr.count; i++) nr.setXYZ(i, 0, 1, 0);
    at(g, 0, 0, 0, k * Math.PI / 3);
    const cols = []; const lo = new THREE.Color(0x2f6e1e), hi = new THREE.Color(0x9edb5f);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const c = lo.clone().lerp(hi, p.getY(i) / 0.6); cols.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    B.list.push(g);
  }
  const geo = merge(B.list);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = T_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17;
  transformed.x += sin(uTime * 2.1 + ph) * 0.12 * position.y; transformed.z += cos(uTime * 1.7 + ph) * 0.06 * position.y;
#endif`);
  };
  const im = new THREE.InstancedMesh(geo, mat, n); im.receiveShadow = true;
  const o = new THREE.Object3D(), c = new THREE.Color(); let k = 0, tries = 0;
  srandG(99);
  while (k < n && tries++ < n * 6) {
    const cx = rg(-250, 250), cz = rg(-250, 250);
    if (WD.surfaceAt(cx, cz) !== 'grass' || WD.onRoad(cx, cz)) continue;
    if (cx > 36 && cx < 210 && cz > 36 && cz < 216) continue;
    if (cx > -216 && cx < 6 && cz > -216 && cz < 6 && !(cx > -140 && cx < -70 && cz > -140 && cz < -70)) continue;
    let nearTrack = false; for (let i = 0; i < TP.length; i += 3) if (Math.abs(TP[i][0] - cx) < 12 && Math.abs(TP[i][1] - cz) < 12) { nearTrack = true; break; }
    if (nearTrack) continue;
    const clump = 3 + (rg(0, 5) | 0);
    for (let j = 0; j < clump && k < n; j++) {
      const x = cx + rg(-1.2, 1.2), z = cz + rg(-1.2, 1.2);
      o.position.set(x, WD.terrainH(x, z) - 0.02, z); o.rotation.set(0, rg(0, 6.28), 0); o.scale.setScalar(rg(0.7, 1.5));
      o.updateMatrix(); im.setMatrixAt(k, o.matrix); c.setHSL(0.24 + rg(-0.03, 0.04), 0.5, rg(0.75, 1.0)); im.setColorAt(k, c); k++;
    }
  }
  im.count = k; scene.add(im);
})();
function srandG(s) { gseed = s; } var gseed = 1; function rg(a, b) { gseed = (gseed * 16807) % 2147483647; return a + (gseed / 2147483647) * (b - a); }

// ================= Day and night =================
let tod = ST.sky === 'night' ? 0.97 : 0.34, DAYF = 1, lastBake = -9, NIGHT = false;
const DAY_LEN = 420;
const _sd = new THREE.Vector3(), cDay = new THREE.Color(0xbfdcf5), cDusk = new THREE.Color(0xf0b38a), cNight = new THREE.Color(0x0d1730), cFog = new THREE.Color();
const halos = (() => {
  const pts = WD.spots.lamps, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.25, 'rgba(255,210,140,.5)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 7, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  scene.add(m); return m;
})();
const headL = new THREE.SpotLight(0xfff2d0, 0, 70, 0.55, 0.5, 1.2); headL.position.set(0, 1.0, 1.8); const headT = new THREE.Object3D(); headT.position.set(0, 0, 18); headL.target = headT;
function attachHeadlights() { car.root.add(headL, headT); }
function skyUpdate(dt) {
  if (ST.sky === 'cycle') tod = (tod + dt / DAY_LEN) % 1; else tod = ST.sky === 'night' ? 0.97 : 0.38;
  // keep nights short: speed through the dark half
  if (ST.sky === 'cycle' && (tod > 0.8 || tod < 0.18)) tod = (tod + dt / DAY_LEN * 1.6) % 1;
  const ang = (tod - 0.25) * Math.PI * 2;
  _sd.set(Math.cos(ang) * 0.75, Math.sin(ang), 0.42).normalize();
  SU.sunPosition.value.copy(_sd);
  const s = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const day = s(-0.12, 0.22, _sd.y); DAYF = day; NIGHT = day < 0.3;
  const low = 1 - s(0.05, 0.45, _sd.y);
  sun.intensity = 2.5 * s(-0.03, 0.18, _sd.y); sun.color.setRGB(1, 0.95 - low * 0.25, 0.86 - low * 0.45);
  moon.intensity = 0.55 * (1 - day);
  hemi.intensity = 0.12 + 0.5 * day; hemi.color.setRGB(0.55 + 0.4 * day, 0.62 + 0.33 * day, 0.85 + 0.15 * day);
  renderer.toneMappingExposure = 0.5 + (1 - day) * 0.4;
  cFog.copy(cNight).lerp(cDusk, s(-0.15, 0.05, _sd.y)).lerp(cDay, s(0.08, 0.35, _sd.y));
  if (XMAS) cFog.lerp(new THREE.Color(0xe6eefa), 0.25 * day);
  scene.fog.color.copy(cFog); renderer.setClearColor(cFog);
  starPts.material.opacity = (1 - day) * 0.95;
  moonMesh.material.opacity = 1 - day;
  cloudMat.emissive.setRGB(0.6 * day + 0.06, 0.62 * day + 0.07, 0.68 * day + 0.1); cloudMat.color.setRGB(0.4 + 0.6 * day, 0.4 + 0.55 * day, 0.45 + 0.55 * day);
  mats.win.emissiveIntensity = (1 - day) * 1.4;
  mats.lamp.color.setScalar(1.2 + (1 - day) * 1.3);
  halos.material.opacity = 1 - day;
  headL.intensity = (1 - day) * 60;
  mats.glow.color.setScalar(1.2 + (1 - day) * 3.5);
  if (Math.abs(_sd.y - lastBake) > 0.05) { lastBake = _sd.y; bakeEnv(); scene.environmentIntensity = 0.3 + 0.4 * day; }
}
function skyFollow() {
  const ld = _sd.clone().multiplyScalar(-1); ld.y = Math.abs(ld.y) * 0.8 + 0.3; ld.normalize();
  moonMesh.position.copy(camera.position).addScaledVector(ld, 1400);
  moon.position.copy(P).addScaledVector(ld, 100); moon.target.position.set(P.x, P.y, P.z);
  const sd = _sd.y > 0.05 ? _sd : new THREE.Vector3(0.3, 1, 0.2).normalize();
  sun.position.set(P.x + sd.x * 150, P.y + sd.y * 150, P.z + sd.z * 150); sun.target.position.set(P.x, P.y, P.z);
  starPts.position.copy(camera.position);
}

// ================= Skid marks =================
const skidMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 1.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), 600);
skidMesh.frustumCulled = false; { const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < 600; i++) skidMesh.setMatrixAt(i, z); } scene.add(skidMesh);
let skidI = 0; const _so = new THREE.Object3D();
function skid(x, z, yaw) { _so.position.set(x, WD.groundAt(x, z) + 0.06, z); _so.rotation.set(0, yaw, 0); _so.scale.set(1, 1, 1); _so.updateMatrix(); skidMesh.setMatrixAt(skidI, _so.matrix); skidI = (skidI + 1) % 600; skidMesh.instanceMatrix.needsUpdate = true; }
let skidSnd = 0;
function driftFx(dt) {
  const fast = Math.abs(P.speed) > 11 && P.grounded;
  const tgt = fast ? clamp(-P.yawRate * Math.abs(P.speed) * 0.011, -0.42, 0.42) : 0;
  P.slip = damp(P.slip || 0, tgt, 5, dt);
  if (Math.abs(P.slip) > 0.14 && fast) {
    const M = car.M.p, c = Math.cos(P.yaw), s = Math.sin(P.yaw);
    for (const sx of [-1, 1]) {
      const lx = sx * car.M.tw * P.scale, lz = M.axR * P.scale;
      const wx = P.x + lx * c + lz * s, wz = P.z - lx * s + lz * c;
      skid(wx, wz, P.yaw + P.slip);
      if (Math.random() < 0.35) puffs.spawn(wx, P.y + 0.3, wz, rnd(-1, 1), rnd(0.5, 1.5), rnd(-1, 1), 1.0, 0.55, 0xd9dde3, -0.6, 2.2);
    }
    skidSnd -= dt; if (skidSnd <= 0) { skidSnd = 0.28; S.skid(); }
  }
}

// ================= Friends (little animal people) =================
const KINDS = ['puppy', 'kitten', 'dino', 'bunny', 'panda'];
const friendGeo = {};
function friendMesh(kind, shirt) {
  const key = kind + shirt;
  if (!friendGeo[key]) {
    const B = new Bucket();
    addDriver(B, kind, 0, 1.25, 0, XMAS, shirt);
    for (const sx of [-1, 1]) { B.cyl(0.08, 0.09, 0.55, 0x30343c, sx * 0.11, 0.28, 0, 8); B.sph(0.1, 0x30343c, sx * 0.11, 0.04, 0.05, 1, 0.6, 1.4); B.sph(0.08, shirt, sx * 0.3, 0.85, 0.05); }
    friendGeo[key] = merge(B.list);
  }
  const m = new THREE.Mesh(friendGeo[key], mats.car); m.castShadow = true; m.scale.setScalar(1.25); return m;
}
const crowd = [];
function addFriend(x, z, face, kind = pick(KINDS)) {
  const m = friendMesh(kind, pick(SHIRTS)); m.position.set(x, WD.groundAt(x, z), z); m.rotation.y = face; scene.add(m);
  const f = { m, x, z, base: m.position.y, ph: Math.random() * 6, hop: 0, wave: true }; crowd.push(f); return f;
}
function removeFriend(f) { scene.remove(f.m); const i = crowd.indexOf(f); if (i >= 0) crowd.splice(i, 1); }
function updateFriends(dt) {
  for (const f of crowd) {
    f.ph += dt * (f.hop > 0 ? 12 : 3);
    if (f.hop > 0) f.hop -= dt;
    f.m.position.y = f.base + (f.hop > 0 ? Math.abs(Math.sin(f.ph)) * 0.9 : Math.max(0, Math.sin(f.ph)) * 0.12);
    if (f.look) { const want = Math.atan2(P.x - f.m.position.x, P.z - f.m.position.z); f.m.rotation.y += wrapA(want - f.m.rotation.y) * Math.min(1, dt * 3); }
  }
}
// people around the plaza and beach, just for life
[[-118, -92], [-92, -118], [-121, -112], [-89, -95], [-40, 246], [8, 236], [-20, 240], [160, 230]].forEach(([x, z]) => { const f = addFriend(x, z, 0); f.look = true; });

// ducks on the pond
const ducks = [];
{
  const B = new Bucket(); B.sph(0.45, 0xffe14d, 0, 0.25, 0, 1.2, 0.7, 1.5); B.sph(0.28, 0xffe14d, 0, 0.7, 0.45); B.add(at(new THREE.ConeGeometry(0.1, 0.28, 6), 0, 0.66, 0.78, 0, Math.PI / 2), 0xff8c1a);
  B.sph(0.05, 0x111111, -0.15, 0.78, 0.6); B.sph(0.05, 0x111111, 0.15, 0.78, 0.6); B.add(at(new THREE.ConeGeometry(0.18, 0.4, 6), 0, 0.45, -0.6, 0, -Math.PI / 2.6), 0xffe14d);
  const g = merge(B.list);
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(g, mats.car); m.scale.setScalar(i ? 0.6 : 1); scene.add(m); ducks.push({ m, a: i * 0.5, r: 9 - (i ? 0 : 0), lag: i * 0.35 }); }
}
function updateDucks(t) {
  for (const d of ducks) {
    let a = t * 0.12 - d.lag; const px = WD.pond.x + Math.cos(a) * 11, pz = WD.pond.z + Math.sin(a) * 11;
    const dx = P.x - px, dz = P.z - pz, dd = Math.hypot(dx, dz);
    d.m.position.set(px - (dd < 8 ? dx / dd * (8 - dd) : 0), -1.05 + Math.sin(t * 3 + d.lag) * 0.05, pz - (dd < 8 ? dz / dd * (8 - dd) : 0));
    d.m.rotation.y = -a;
  }
}

// ================= Fireworks at night =================
let fwT = 6;
function fireworks(dt) {
  if (!NIGHT || state !== 'play') return;
  fwT -= dt; if (fwT > 0) return; fwT = rnd(2.5, 6);
  const ox = P.x + rnd(-60, 60) + Math.sin(P.yaw) * 80, oz = P.z + rnd(-60, 60) + Math.cos(P.yaw) * 80, h = rnd(45, 70), col = pick(RAINBOW), col2 = pick(RAINBOW);
  for (let k = 0; k < 10; k++) sparks.spawn(ox, h - k * 2.5, oz, 0, 1, 0, 0.25 + k * 0.03, 0.4, 0xffe0a0, 0);
  setTimeout(() => { for (let k = 0; k < 70; k++) { const a = Math.random() * 6.28, b = Math.acos(rnd(-1, 1)), v = rnd(14, 18); sparks.spawn(ox, h, oz, Math.sin(b) * Math.cos(a) * v, Math.cos(b) * v, Math.sin(b) * Math.sin(a) * v, rnd(1.2, 1.8), 0.7, k % 2 ? col : col2, 6); } S.firework(); }, 350);
}

// ================= Robber raccoon =================
const robber = (() => {
  const c = buildCar('bubble', { color: 0x5b616e, driver: 'raccoon', xmas: XMAS, shirt: 0x222222 }, mats); scene.add(c.root);
  return { car: c, loop: LOOPS[0], s: LOOPS[0].total * 0.12, v: 0, x: 0, z: 0, y: 0, vy: 0, yaw: 0, grounded: true, air: 0, pitch: 0, roll: 0, yawRate: 0, speed: 0, away: 0, flee: 0, gone: 0 };
})();
function updateRobber(dt) {
  const r = robber;
  if (r.gone > 0) { r.gone -= dt; r.car.root.visible = false; if (r.gone <= 0) { r.loop = pick(LOOPS); r.s = rnd(0, r.loop.total); r.car.root.visible = true; } return; }
  const d = Math.hypot(P.x - r.x, P.z - r.z);
  r.flee = damp(r.flee, d < 30 ? 1 : 0, 2, dt);
  r.v = damp(r.v, 10 + r.flee * (car.id === 'police' ? 9 : 6), 1.5, dt);
  r.s += r.v * dt;
  const [x, z, yaw] = loopSample(r.loop, r.s); r.x = x; r.z = z; r.yaw = yaw; r.speed = r.v;
  vertical(r, dt); attitude(r, dt, r.car.len);
  r.car.root.position.set(r.x, r.y, r.z); r.car.root.rotation.y = r.yaw; r.car.tilt.rotation.set(r.pitch, 0, r.roll + Math.sin(T * 12) * 0.03 * r.flee);
  for (const w of r.car.wheels) w.w.rotation.x += r.v / w.r * dt;
  if (state === 'play' && d < car.rad * P.scale + r.car.rad + 0.4 && Math.abs(P.y - r.y) < 2.5) {
    r.gone = 7; S.cheer(); confettiAt(r.x, r.y + 1, r.z, 90); puff(r.x, r.y + 1, r.z, 0xffffff, 10, 4, 0.8);
    addStars(car.id === 'police' ? 8 : 5); toast('Got you, silly raccoon!', car.id === 'police' ? 'Great police work!' : 'He will be back for more tricks', 1800);
    say('Got you, silly raccoon!', true); sticker('raccoon');
    if (J.kind === 'police') jobDone(0);
  }
}

// ================= Farm, train, bowling, soccer =================
const toys = createToys({ scene, mats, P, XMAS, car: () => car, pop, toast, say, puff, burst, confettiAt, addStars, sticker });

// ================= Car jobs =================
const J = { kind: null, phase: '', t: 0, target: null, items: [], n: 0, hp: 1, cool: 0 };
const jobEl = $('job'), jobTxt = $('jobText');
const JOB_TXT = { fire: ['Put out the fire!', '#ff6a2b'], icecream: ['Bring an ice cream!', '#ff7ab8'], bus: ['Pick up friends!', '#ffc21a'], school: ['Drive to school!', '#ffc21a'], police: ['Catch the silly raccoon!', '#3756e8'], deliver: [XMAS ? 'Deliver the present!' : 'Deliver the pizza!', '#22b14c'] };
const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 60, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
beam.position.y = 30; const beamG = new THREE.Group(); beamG.add(beam);
const ringM = new THREE.Mesh(new THREE.TorusGeometry(4, 0.25, 6, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff })); ringM.position.y = 0.3; beamG.add(ringM);
beamG.visible = false; scene.add(beamG);
let carried = null;
function jobKindFor(id) { return { fire: 'fire', icecream: 'icecream', bus: 'bus', police: 'police' }[id] || 'deliver'; }
function setJobHud() {
  if (!J.kind || !ST.jobs) { jobEl.className = ''; return; }
  const k = J.kind === 'bus' && J.phase === 'school' ? 'school' : J.kind;
  jobTxt.textContent = JOB_TXT[k][0]; jobEl.style.setProperty('--c', JOB_TXT[k][1]); jobEl.dataset.k = k; jobEl.className = 'on';
  beam.material.color.set(JOB_TXT[k][1]); ringM.material.color.set(JOB_TXT[k][1]);
}
function clearJob() {
  for (const f of J.items) removeFriend(f); J.items = [];
  if (carried) { carried.parent && carried.parent.remove(carried); carried = null; }
  J.kind = null; beamG.visible = false; setJobHud();
}
function farPick(list, fn) { // something not too close and not too far away
  const c = list.filter(h => { const [x, z] = fn(h), d = Math.hypot(x - P.x, z - P.z); return d > 35 && d < 170; });
  return pick(c.length ? c : list);
}
function newJob() {
  clearJob(); if (!ST.jobs) return;
  J.kind = jobKindFor(car.id); J.phase = ''; J.hp = 1; J.t = 0;
  const H = WD.spots.houses.filter(h => !h.shop), A = WD.spots.houses;
  if (J.kind === 'fire') { const h = farPick(H, h => [h.x, h.z]); J.target = { x: h.x, z: h.z, y: h.top, h }; }
  if (J.kind === 'icecream') { const h = farPick(A, h => h.out); const f = addFriend(h.out[0], h.out[1], 0); f.look = true; J.items.push(f); J.target = { x: h.out[0], z: h.out[1], y: 0 }; }
  if (J.kind === 'bus') {
    const b = farPick(WD.spots.busStops, b => b.stop); J.phase = 'pickup'; J.stop = b;
    for (let i = 0; i < 3; i++) { const f = addFriend(b.wait[0] + Math.cos(b.ry) * (i - 1) * 1.1, b.wait[1] - Math.sin(b.ry) * (i - 1) * 1.1, b.ry); f.look = true; J.items.push(f); }
    J.target = { x: b.stop[0], z: b.stop[1], y: 0 };
  }
  if (J.kind === 'police') J.target = { x: robber.x, z: robber.z, y: 0, live: true };
  if (J.kind === 'deliver') {
    const h = farPick(H, h => h.door); J.target = { x: h.out[0], z: h.out[1], y: 0, door: h.door };
    carried = makeParcel(); placeParcel();
  }
  setJobHud(); beamG.visible = true;
}
function makeParcel() {
  const B = new Bucket();
  if (XMAS) { B.box(1.1, 0.9, 1.1, 0xe03131, 0, 0.45, 0); B.box(1.14, 0.94, 0.22, 0xffd21a, 0, 0.45, 0); B.box(0.22, 0.94, 1.14, 0xffd21a, 0, 0.45, 0); B.sph(0.2, 0xffd21a, 0, 0.98, 0, 1.4, 0.7, 0.7); }
  else { B.box(1.3, 0.22, 1.3, 0xf2e6cf, 0, 0.11, 0); B.box(0.6, 0.02, 0.5, 0xd94030, 0, 0.23, 0); B.box(1.3, 0.04, 0.04, 0xc8b89a, 0, 0.12, 0.66); }
  const m = new THREE.Mesh(merge(B.list), mats.car); m.castShadow = true; return m;
}
function placeParcel() {
  if (!carried) return; const bb = car.body.geometry.boundingBox; car.inner.add(carried);
  if (car.M.carry) carried.position.set(0, ...car.M.carry); else carried.position.set(0, bb.max.y + 0.02, car.M.drv[0] - (car.len > 5.5 ? 1.5 : 0.9));
}
function jobDone(stars, msg, sub) {
  sticker('job'); S.golden(); addStars(stars); if (msg) { toast(msg, sub || '', 1800); say(msg, true); }
  J.cool = 2.2; beamG.visible = false; J.kind = null; setJobHud();
  setTimeout(() => { if (!J.kind && state !== 'menu') newJob(); }, 2200);
}
function flyTo(mesh, from, to, dur, done) { // a little arc, used for ice creams and parcels
  scene.add(mesh); let t = 0;
  const tick = () => { t += 1 / 60 / dur; const k = Math.min(1, t); mesh.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k) + Math.sin(k * Math.PI) * 4, lerp(from.z, to.z, k)); mesh.rotation.y += 0.2; if (k < 1) requestAnimationFrame(tick); else { scene.remove(mesh); done && done(); } };
  tick();
}
const coneGeo = (() => { const B = new Bucket(); B.add(at(new THREE.ConeGeometry(0.28, 0.8, 10), 0, 0, 0, 0, Math.PI), 0xe0a458); B.sph(0.32, 0xffb3d1, 0, 0.45, 0); B.sph(0.25, 0xfff3c4, 0, 0.75, 0); return merge(B.list); })();
function updateJob(dt) {
  jobEl.style.visibility = R.st === 'idle' ? '' : 'hidden';
  if (!ST.jobs || R.st !== 'idle') { beamG.visible = false; return; }
  if (!J.kind) return;
  J.t += dt;
  if (J.target.live) { J.target.x = robber.x; J.target.z = robber.z; beamG.visible = robber.gone <= 0; }
  beamG.position.set(J.target.x, WD.groundAt(J.target.x, J.target.z), J.target.z);
  ringM.scale.setScalar(1 + Math.sin(T * 4) * 0.08);
  const d = Math.hypot(P.x - J.target.x, P.z - J.target.z);
  if (J.kind === 'fire') {
    const tg = J.target;
    for (let k = 0; k < 2; k++) sparks.spawn(tg.x + rnd(-2.5, 2.5), tg.y + rnd(-1.5, 0.5), tg.z + rnd(-2.5, 2.5), rnd(-0.5, 0.5), rnd(3, 6) * J.hp, rnd(-0.5, 0.5), rnd(0.4, 0.8), rnd(0.4, 0.9) * (0.4 + J.hp), pick([0xff4a1a, 0xff8c1a, 0xffd21a]), -2);
    if (Math.random() < 0.3 * J.hp) puffs.spawn(tg.x + rnd(-2, 2), tg.y + 1.5, tg.z + rnd(-2, 2), rnd(-0.5, 0.5), rnd(2, 4), rnd(-0.5, 0.5), 2.2, 1.0, 0x4a4a52, -0.4, 2.5);
    if (d < 22) {
      J.hp -= dt / 2.6;
      const fx = P.x + Math.sin(P.yaw) * 2, fz = P.z + Math.cos(P.yaw) * 2, fy = P.y + 2.6;
      for (let k = 0; k < 3; k++) { const tt = 0.9, vx = (tg.x - fx) / tt + rnd(-1, 1), vz = (tg.z - fz) / tt + rnd(-1, 1), vy = (tg.y - fy) / tt + 0.5 * 14 * tt; sparks.spawn(fx, fy, fz, vx, vy, vz, tt, 0.28, pick([0x9fe2ff, 0xd6f4ff, 0x5cc8ff]), 14); }
      if (!J.spraying) { J.spraying = true; pop('Spray!', P.x, P.y + 3.5, P.z, 'big'); }
      if ((J.t * 4 | 0) % 2 === 0 && Math.random() < 0.1) S.wash();
      if (J.hp <= 0) { for (let k = 0; k < 20; k++) puffs.spawn(tg.x + rnd(-2, 2), tg.y, tg.z + rnd(-2, 2), rnd(-1, 1), rnd(2, 5), rnd(-1, 1), 1.8, 1.0, 0xffffff, -0.4, 2); jobDone(8, 'Fire is out! Hooray!', 'You saved the house'); J.spraying = false; }
    } else J.spraying = false;
  }
  if (J.kind === 'icecream' && d < 7.5 && !J.phase) {
    J.phase = 'given'; const f = J.items[0];
    flyTo(new THREE.Mesh(coneGeo, mats.car), { x: P.x, y: P.y + 3.2, z: P.z }, { x: f.m.position.x, y: f.m.position.y + 2.4, z: f.m.position.z }, 0.7, () => {
      f.hop = 2; burst(f.m.position.x, f.m.position.y + 2.5, f.m.position.z, 16, [0xff7ab8, 0xffffff, 0xffd21a], 5, 0.3);
      jobDone(6, 'Yum! Thank you!', 'Another friend wants one too'); setTimeout(() => removeFriend(f), 2000); J.items = [];
    });
  }
  if (J.kind === 'bus') {
    if (J.phase === 'pickup' && d < 9 && Math.abs(P.speed) < 12) {
      J.phase = 'boarding';
      J.items.forEach((f, i) => setTimeout(() => { f.hop = 0.6; setTimeout(() => { puff(f.m.position.x, f.m.position.y + 1, f.m.position.z, 0xffffff, 6, 2, 0.5); removeFriend(f); S.star(i * 2); }, 500); }, i * 450));
      setTimeout(() => { J.items = []; J.phase = 'school'; const s = WD.spots.school.stop; J.target = { x: s[0], z: s[1], y: 0 }; setJobHud(); say('Next stop, school!'); toast('All aboard!', 'Now drive to school', 1500); }, 1600);
    }
    if (J.phase === 'school' && d < 10) {
      J.phase = 'done'; const door = WD.spots.school.door;
      for (let i = 0; i < 3; i++) { const f = addFriend(door[0] + (i - 1) * 1.4, door[1] + 2, Math.PI); f.hop = 2.5; setTimeout(() => removeFriend(f), 2600); }
      jobDone(10, 'Hooray, school time!', 'Thank you, bus driver');
    }
  }
  if (J.kind === 'deliver' && d < 7.5 && !J.phase) {
    J.phase = 'given'; const door = J.target.door;
    if (carried) { car.inner.remove(carried); const from = { x: P.x, y: P.y + 2.5, z: P.z }, m = carried; carried = null;
      flyTo(m, from, { x: door[0], y: WD.groundAt(door[0], door[1]) + 0.2, z: door[1] }, 0.7, () => {
        const f = addFriend(door[0], door[1], 0); f.look = true; f.hop = 2.4; setTimeout(() => removeFriend(f), 2600);
        burst(door[0], 2, door[1], 18, RAINBOW, 6, 0.3); jobDone(6, XMAS ? 'Present delivered!' : 'Pizza delivered!', 'Thank you!');
      }); }
  }
}

// guide arrow (race and jobs)
const arrow = (() => {
  const s = new THREE.Shape(); s.moveTo(0, 1.2); s.lineTo(0.9, 0); s.lineTo(0.35, 0); s.lineTo(0.35, -1); s.lineTo(-0.35, -1); s.lineTo(-0.35, 0); s.lineTo(-0.9, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.center();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffd21a })); m.rotation.order = 'YXZ'; m.rotation.x = 0.6; m.scale.setScalar(0.95); m.visible = false; scene.add(m); return m;
})();
// breadcrumb trail of glowing dots along the roads to the job, so little kids can follow it
const ROADNET = (() => {
  const L = WD.LINES, segs = [], key = (x, z) => x + ',' + z, adj = new Map();
  const link = (a, b) => { segs.push([a, b]); for (const [p, q] of [[a, b], [b, a]]) { const k = key(...p); if (!adj.has(k)) adj.set(k, { p, n: [] }); adj.get(k).n.push(q); } };
  for (const l of L) for (let i = 0; i < L.length - 1; i++) { link([L[i], l], [L[i + 1], l]); link([l, L[i]], [l, L[i + 1]]); }
  link([0, 0], [120, 0]); link([120, 0], [240, 0]); link([0, 0], [0, 120]); link([0, 120], [0, 240]);
  return { segs, adj, key };
})();
function projRoad(x, z) {
  let best = null, bd = 1e18;
  for (const [a, b] of ROADNET.segs) {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
    const qx = a[0] + dx * t, qz = a[1] + dz * t, d = (qx - x) ** 2 + (qz - z) ** 2;
    if (d < bd) { bd = d; best = { q: [qx, qz], a, b, d: Math.sqrt(d) }; }
  }
  return best;
}
function roadPath(x0, z0, x1, z1) {
  const A = projRoad(x0, z0), B = projRoad(x1, z1), pts = [[x0, z0]];
  const direct = Math.hypot(x1 - x0, z1 - z0);
  if (A.d + B.d > direct * 0.9 || (A.a === B.a && A.b === B.b)) { if (A.d < direct * 0.5 && A.a === B.a) pts.push(A.q, B.q); pts.push([x1, z1]); return pts; }
  // Dijkstra over intersections, starting from both ends of the car's road piece
  const { adj, key } = ROADNET, dist = new Map(), prev = new Map(), open = [];
  const d0 = (p) => Math.hypot(p[0] - A.q[0], p[1] - A.q[1]);
  for (const p of [A.a, A.b]) { dist.set(key(...p), d0(p)); open.push(p); }
  const goal = new Set([key(...B.a), key(...B.b)]);
  while (open.length) {
    open.sort((p, q) => dist.get(key(...p)) - dist.get(key(...q)));
    const p = open.shift(), kp = key(...p), dp = dist.get(kp);
    for (const q of adj.get(kp).n) { const kq = key(...q), nd = dp + Math.hypot(q[0] - p[0], q[1] - p[1]); if (nd < (dist.get(kq) ?? 1e18)) { dist.set(kq, nd); prev.set(kq, p); open.push(q); } }
  }
  let end = null, ed = 1e18;
  for (const p of [B.a, B.b]) { const d = (dist.get(key(...p)) ?? 1e18) + Math.hypot(p[0] - B.q[0], p[1] - B.q[1]); if (d < ed) { ed = d; end = p; } }
  const chain = []; for (let p = end; p; p = prev.get(key(...p))) chain.unshift(p);
  pts.push(A.q, ...chain, B.q, [x1, z1]); return pts;
}
const TRAIL_N = 40, TRAIL_GAP = 4.5;
const trail = (() => {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3ff2ff).multiplyScalar(2.4) }); glowMark(mat, '1.8');
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.6, 14, 10), mat, TRAIL_N); m.frustumCulled = false; m.count = 0; scene.add(m); return { m, pts: null, t: 0 };
})();
const _tm = new THREE.Matrix4(), _tv = new THREE.Vector3(), _tq = new THREE.Quaternion(), _ts = new THREE.Vector3();
function updateTrail(tg) {
  if (!tg) { trail.m.count = 0; trail.pts = null; return; }
  const now = performance.now(), moved = !trail.pts || Math.hypot(trail.tg[0] - tg[0], trail.tg[1] - tg[1]) > 2;
  if (moved || now > trail.t) { trail.t = now + 300; trail.tg = [tg[0], tg[1]]; trail.pts = roadPath(P.x, P.z, tg[0], tg[1]); }
  const pts = trail.pts; let n = 0, carry = 5; // first dot a little ahead of the car
  for (let i = 0; i < pts.length - 1 && n < TRAIL_N; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let s = carry;
    for (; s < len && n < TRAIL_N; s += TRAIL_GAP) {
      const x = a[0] + (b[0] - a[0]) * s / len, z = a[1] + (b[1] - a[1]) * s / len;
      if (Math.hypot(x - tg[0], z - tg[1]) < 6) { s = len; break; }
      const wave = 1 + 0.45 * Math.max(0, Math.sin(T * 7 - n * 0.55)), fade = clamp(n / 3, 0.45, 1);
      _ts.setScalar(wave * fade); _tv.set(x, WD.groundAt(x, z) + 0.75 + Math.sin(T * 4 + n) * 0.08, z);
      trail.m.setMatrixAt(n++, _tm.compose(_tv, _tq, _ts));
    }
    carry = s - len;
  }
  trail.m.count = n; trail.m.instanceMatrix.needsUpdate = true;
}
const _af = frame;
function frame2(now) { // wrap to place the arrow before rendering
  let tg = null;
  if (R.st === 'run') tg = TP[(P.idx + 8) % TN];
  else if (state === 'play' && J.kind && ST.jobs && R.st === 'idle' && Math.hypot(J.target.x - P.x, J.target.z - P.z) > 14 && !(J.target.live && robber.gone > 0)) tg = [J.target.x, J.target.z];
  if (tg) { arrow.visible = true; arrow.position.set(P.x, P.y + 3.6 * P.scale + Math.sin(T * 4) * 0.15, P.z); arrow.rotation.y = Math.atan2(tg[0] - P.x, tg[1] - P.z) + Math.PI; }
  else arrow.visible = false;
  updateTrail(R.st !== 'run' && tg ? tg : null);
  car.blob.position.y = WD.groundAt(P.x, P.z) - P.y + 0.04; car.blob.material.opacity = clamp(1 - (P.y - WD.groundAt(P.x, P.z)) / 8, 0.2, 1);
}

// ================= Boot =================
P.y = WD.groundAt(P.x, P.z);
for (const t of traffic) { const [x, z] = loopSample(t.loop, t.s); t.x = x; t.z = z; t.y = 0; }
for (const r of RACERS) { r.y = 0; }
$('loading').remove();
booted = true; attachHeadlights(); skyUpdate(0); bakeEnv();
if (!checkRest()) showMenu();
requestAnimationFrame(frame);
window.__game = { toys, sticker, addStars, info: () => JSON.stringify({ ...renderer.info.render, q: Q.level, fx: FX }), fx: (ao, bl) => { if (aoPass) aoPass.enabled = ao; if (bloomPass) bloomPass.enabled = bl; }, bloomPass: () => bloomPass, P, ST, R, startRace, state: () => state, golden, setPlayer: (x, z, yaw) => { Object.assign(P, { x, z, yaw, y: WD.groundAt(x, z), speed: 0 }); camYaw = yaw; resetAssist(); }, IN, hop, unstick, stuck: () => stuckT, roadPath, trailPts: () => trail.pts, arrow: () => arrow.visible + " " + arrow.position.y.toFixed(1) + " P " + P.y.toFixed(1) + " st " + state, J: () => J, newJob: () => newJob(), setCar: (id) => { ST.car = id; setPlayerCar(); }, orbit: (a, r, h, ly = 0.6) => { ORB = { a, r, h, ly }; } };
