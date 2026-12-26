import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// =====================================================================
// Track
// =====================================================================
const CONTROL = [
  [0, 0], [70, -12], [135, 4], [165, 52], [128, 104], [62, 118], [22, 86],
  [-12, 126], [-78, 136], [-128, 94], [-112, 28], [-64, 2], [-82, -62], [-34, -86], [-22, -34]
];
const HALF_WIDTH = 7.5;
const KERB_WIDTH = 1.0;
const BARRIER_OFFSET = HALF_WIDTH + KERB_WIDTH + 0.6;
const SAMPLES = 900;

const curve = new THREE.CatmullRomCurve3(
  CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', 0.5
);
const samples = curve.getSpacedPoints(SAMPLES).slice(0, SAMPLES);
const frames = [];
let distAcc = 0;
for (let i = 0; i < SAMPLES; i++) {
  const t = curve.getTangentAt(i / SAMPLES);
  const f = new THREE.Vector2(t.x, t.z).normalize();
  const r = new THREE.Vector2(f.y, -f.x);       // right of travel, in XZ
  const p = new THREE.Vector2(samples[i].x, samples[i].z);
  if (i > 0) distAcc += p.distanceTo(frames[i - 1].p);
  frames.push({ p, f, r, s: distAcc });
}
const TRACK_LENGTH = distAcc + frames[SAMPLES - 1].p.distanceTo(frames[0].p);

// =====================================================================
// Renderer, scene, camera, post
// =====================================================================
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const skyCanvas = document.createElement('canvas');
skyCanvas.width = 4; skyCanvas.height = 256;
{
  const g = skyCanvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#4f8fc7');
  grad.addColorStop(0.55, '#b9d8ec');
  grad.addColorStop(0.62, '#dfe9ef');
  grad.addColorStop(1.0, '#dfe9ef');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
}
const skyTex = new THREE.CanvasTexture(skyCanvas);
skyTex.colorSpace = THREE.SRGBColorSpace;
scene.background = skyTex;
scene.fog = new THREE.Fog(0xc4dbe9, 220, 1000);

const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromScene(new RoomEnvironment(), 0.03);
scene.environment = envRT.texture;
scene.environmentIntensity = 0.38;

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 3000);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(
  window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
  { type: THREE.HalfFloatType, samples: 4 }
));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.12, 0.3, 1.25);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// Lights: warm low sun with soft shadows, sky fill, ground bounce
const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x4a5a33, 0.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffecd2, 2.1);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
const sc = sun.shadow.camera;
sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 10; sc.far = 400;
sun.shadow.bias = -0.00025;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 3;
scene.add(sun, sun.target);
const rimLight = new THREE.DirectionalLight(0x9fc8ff, 0.5);
rimLight.position.set(-40, 30, -60);
scene.add(rimLight);

// =====================================================================
// Procedural textures
// =====================================================================
function noiseCanvas(size, base, speckles, blotches) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < blotches; i++) {
    const x = rnd() * size, y = rnd() * size, r = 6 + rnd() * 26;
    const v = rnd() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${0.03 + rnd() * 0.05})`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < speckles; i++) {
    const x = rnd() * size, y = rnd() * size, s = 0.6 + rnd() * 1.6;
    const v = rnd() < 0.5 ? 25 : 130;
    g.fillStyle = `rgba(${v},${v},${v},${0.25 + rnd() * 0.45})`;
    g.fillRect(x, y, s, s);
  }
  return c;
}
const asphaltTex = new THREE.CanvasTexture(noiseCanvas(512, '#33363c', 5200, 220));
asphaltTex.wrapS = asphaltTex.wrapT = THREE.RepeatWrapping;
asphaltTex.colorSpace = THREE.SRGBColorSpace;
asphaltTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

const grassTex = new THREE.CanvasTexture(noiseCanvas(512, '#56803e', 30000, 320));
grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
grassTex.repeat.set(160, 160);
grassTex.colorSpace = THREE.SRGBColorSpace;
grassTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

// Fine asphalt normal-like detail via roughness variation is kept simple: one map, roughness 0.9

// =====================================================================
// Ground
// =====================================================================
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1600, 1600),
  new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.96, metalness: 0 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// =====================================================================
// Track meshes
// =====================================================================
// Builds a strip between two lateral offsets along the track.
function ribbon({ offA, offB, yA, yB, material, colorFn, tile = 4 }) {
  const uWidth = Math.abs(offB(0) - offA(0)) / tile;
  const pos = [], col = [], uv = [], idx = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const k = i % SAMPLES;
    const { p, r, s } = frames[k];
    const a = offA(k), b = offB(k);
    pos.push(p.x + r.x * a, yA, p.y + r.y * a);
    pos.push(p.x + r.x * b, yB, p.y + r.y * b);
    const v = s / tile;
    uv.push(0, v, uWidth, v);
    const c = colorFn ? colorFn(k) : [1, 1, 1];
    col.push(c[0], c[1], c[2], c[0], c[1], c[2]);
    if (i < SAMPLES) {
      const q = i * 2;
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}

const asphaltMat = new THREE.MeshStandardMaterial({
  map: asphaltTex, color: 0xffffff, roughness: 0.82, metalness: 0.0, side: THREE.DoubleSide
});
scene.add(ribbon({ offA: () => -HALF_WIDTH, offB: () => HALF_WIDTH, yA: 0.015, yB: 0.015, material: asphaltMat }));

// Racing line: slightly darker, smoother tarmac where cars have run
const lineMat = new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.6, metalness: 0.05, transparent: true, opacity: 0.35, depthWrite: false });
scene.add(ribbon({ offA: () => -2.6, offB: () => 2.6, yA: 0.02, yB: 0.02, material: lineMat }));

const kerbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
const kerbColor = (k) => ((Math.floor(k / 7) % 2) ? [0.7, 0.06, 0.07] : [0.8, 0.8, 0.78]);
scene.add(ribbon({ offA: () => -HALF_WIDTH - KERB_WIDTH, offB: () => -HALF_WIDTH, yA: 0.04, yB: 0.04, material: kerbMat, colorFn: kerbColor, tile: 4 }));
scene.add(ribbon({ offA: () => HALF_WIDTH, offB: () => HALF_WIDTH + KERB_WIDTH, yA: 0.04, yB: 0.04, material: kerbMat, colorFn: kerbColor, tile: 4 }));

// Run-off gravel strip beyond the kerb
const gravelTex = new THREE.CanvasTexture(noiseCanvas(256, '#8a8478', 9000, 120));
gravelTex.wrapS = gravelTex.wrapT = THREE.RepeatWrapping;
gravelTex.colorSpace = THREE.SRGBColorSpace;
const gravelMat = new THREE.MeshStandardMaterial({ map: gravelTex, roughness: 1, side: THREE.DoubleSide });
scene.add(ribbon({ offA: () => -BARRIER_OFFSET - 0.2, offB: () => -HALF_WIDTH - KERB_WIDTH, yA: 0.03, yB: 0.03, material: gravelMat, tile: 6 }));
scene.add(ribbon({ offA: () => HALF_WIDTH + KERB_WIDTH, offB: () => BARRIER_OFFSET + 0.2, yA: 0.03, yB: 0.03, material: gravelMat, tile: 6 }));

// Concrete barriers: a sloped face, a light cap and a dark base
const concreteMat = new THREE.MeshStandardMaterial({ color: 0xbfc4ca, roughness: 0.75, metalness: 0.0, side: THREE.DoubleSide });
const capMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5, side: THREE.DoubleSide });
for (const sign of [-1, 1]) {
  const off = sign * BARRIER_OFFSET;
  const face = ribbon({ offA: () => off, offB: () => off, yA: 0.0, yB: 1.05, material: concreteMat, tile: 8 });
  face.castShadow = true;
  scene.add(face);
  const cap = ribbon({ offA: () => off - sign * 0.3, offB: () => off + sign * 0.02, yA: 1.05, yB: 1.12, material: capMat });
  cap.castShadow = true;
  scene.add(cap);
}

// Start / finish line, a painted chequer band
const startGroup = new THREE.Group();
{
  const c = document.createElement('canvas');
  c.width = 256; c.height = 32;
  const g = c.getContext('2d');
  const n = 16;
  for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
    g.fillStyle = (i + j) % 2 ? '#ffffff' : '#111111';
    g.fillRect((i * 256) / n, (j * 32) / 2, 256 / n, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const line = new THREE.Mesh(new THREE.PlaneGeometry(HALF_WIDTH * 2, 2.0), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  line.rotation.x = -Math.PI / 2;
  line.receiveShadow = true;
  startGroup.add(line);
}
startGroup.position.set(frames[0].p.x, 0.03, frames[0].p.y);
startGroup.rotation.y = Math.atan2(frames[0].f.x, frames[0].f.y);
scene.add(startGroup);

// =====================================================================
// Scenery: trees, grandstand-free, with varied shapes
// =====================================================================
function nearestTrackDistance(x, z) {
  let best = Infinity;
  for (let i = 0; i < SAMPLES; i += 2) {
    const dx = x - frames[i].p.x, dz = z - frames[i].p.y;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
let seed = 1337;
const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 3.2, 7);
trunkGeo.translate(0, 1.6, 0);
const crownGeoA = new THREE.IcosahedronGeometry(2.6, 1);
crownGeoA.scale(1, 1.5, 1);
crownGeoA.translate(0, 5.2, 0);
const crownGeoB = new THREE.IcosahedronGeometry(1.9, 1);
crownGeoB.translate(0.6, 3.9, 0.3);
const crownGeo = mergeGeometries([crownGeoA, crownGeoB]);
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b3d25, roughness: 1 });
const crownMat = new THREE.MeshStandardMaterial({ color: 0x2c5a2c, roughness: 0.9, flatShading: false });
const TREES = 340;
const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TREES);
const crowns = new THREE.InstancedMesh(crownGeo, crownMat, TREES);
const tmp = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc3 = new THREE.Vector3();
const tint = new THREE.Color();
let placed = 0, tries = 0;
while (placed < TREES && tries < 60000) {
  tries++;
  const x = (rng() - 0.5) * 460, z = (rng() - 0.5) * 460;
  if (nearestTrackDistance(x, z) < BARRIER_OFFSET + 12) continue;
  const s = 0.75 + rng() * 0.7;
  q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
  sc3.set(s, s * (0.9 + rng() * 0.3), s);
  v.set(x, 0, z);
  tmp.compose(v, q, sc3);
  trunks.setMatrixAt(placed, tmp);
  crowns.setMatrixAt(placed, tmp);
  tint.setHSL(0.27 + rng() * 0.05, 0.42 + rng() * 0.12, 0.2 + rng() * 0.12);
  crowns.setColorAt(placed, tint);
  placed++;
}
trunks.count = crowns.count = placed;
trunks.castShadow = crowns.castShadow = true;
trunks.receiveShadow = crowns.receiveShadow = true;
scene.add(trunks, crowns);

// Simple merge helper for two non-indexed or indexed geometries with the same attributes
function mergeGeometries(list) {
  const pos = [], nor = [];
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

// =====================================================================
// Car
// =====================================================================
const car = new THREE.Group();
const paintMat = new THREE.MeshPhysicalMaterial({
  color: 0xb50f1c, metalness: 0.35, roughness: 0.24, clearcoat: 1.0, clearcoatRoughness: 0.04,
  envMapIntensity: 1.2
});
const carbonMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.45, metalness: 0.25 });
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0b1014, metalness: 0.0, roughness: 0.05, transmission: 0, clearcoat: 1, envMapIntensity: 1.6 });
const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.9 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 1.0, roughness: 0.25 });
const discMat = new THREE.MeshStandardMaterial({ color: 0x4a4d52, metalness: 0.9, roughness: 0.45 });
const caliperMat = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.4, metalness: 0.2 });
const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 3.5 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1010, emissiveIntensity: 1.2 });

function part(geo, mat, x, y, z, parent = car) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
// Body and cabin
part(new RoundedBoxGeometry(1.92, 0.62, 4.4, 4, 0.2), paintMat, 0, 0.6, 0);
part(new RoundedBoxGeometry(1.55, 0.52, 2.05, 4, 0.2), glassMat, 0, 1.12, -0.25);
part(new RoundedBoxGeometry(1.6, 0.12, 1.1, 3, 0.05), paintMat, 0, 1.2, 0.7);   // bonnet top
part(new THREE.BoxGeometry(0.7, 0.05, 0.4), carbonMat, 0, 0.93, 0.95);          // bonnet vent
// Splitter, diffuser, wing
part(new THREE.BoxGeometry(2.1, 0.06, 0.35), carbonMat, 0, 0.26, 2.42);
part(new THREE.BoxGeometry(1.7, 0.18, 0.5), carbonMat, 0, 0.3, -2.3);
part(new THREE.BoxGeometry(2.2, 0.07, 0.55), carbonMat, 0, 1.3, -2.25);
part(new THREE.BoxGeometry(0.06, 0.55, 0.6), carbonMat, -1.05, 1.0, -2.25);
part(new THREE.BoxGeometry(0.06, 0.55, 0.6), carbonMat, 1.05, 1.0, -2.25);
part(new THREE.BoxGeometry(0.1, 0.5, 0.1), carbonMat, -0.55, 0.95, -2.2);
part(new THREE.BoxGeometry(0.1, 0.5, 0.1), carbonMat, 0.55, 0.95, -2.2);
// Mirrors
part(new RoundedBoxGeometry(0.18, 0.14, 0.26, 2, 0.04), paintMat, -1.02, 1.03, 0.35);
part(new RoundedBoxGeometry(0.18, 0.14, 0.26, 2, 0.04), paintMat, 1.02, 1.03, 0.35);
// Lights
part(new THREE.BoxGeometry(0.48, 0.12, 0.05), headMat, -0.6, 0.76, 2.2);
part(new THREE.BoxGeometry(0.48, 0.12, 0.05), headMat, 0.6, 0.76, 2.2);
const tailL = part(new THREE.BoxGeometry(0.44, 0.1, 0.05), tailMat, -0.6, 0.78, -2.22);
const tailR = part(new THREE.BoxGeometry(0.44, 0.1, 0.05), tailMat, 0.6, 0.78, -2.22);
// Race number on each door, drawn on a canvas
{
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f5f5f5'; g.beginPath(); g.arc(128, 128, 110, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#111'; g.font = 'bold 150px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('27', 128, 138);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const decal = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), decal);
    p.position.set(sx * 0.97, 0.7, -0.2);
    p.rotation.y = sx * Math.PI / 2;
    car.add(p);
  }
}

// Wheels: tyre, rim with spokes, brake disc and caliper
const tyreGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 36); tyreGeo.rotateZ(Math.PI / 2);
const rimGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.31, 24); rimGeo.rotateZ(Math.PI / 2);
const discGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.04, 32); discGeo.rotateZ(Math.PI / 2);
const spokeGeo = new THREE.BoxGeometry(0.31, 0.04, 0.36);
const wheels = [];
for (const [x, z, front] of [[-0.98, 1.45, true], [0.98, 1.45, true], [-0.98, -1.4, false], [0.98, -1.4, false]]) {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  const tyre = new THREE.Mesh(tyreGeo, rubberMat); tyre.castShadow = true;
  const rim = new THREE.Mesh(rimGeo, rimMat);
  const disc = new THREE.Mesh(discGeo, discMat);
  spin.add(tyre, rim, disc);
  for (let k = 0; k < 5; k++) {
    const sp = new THREE.Mesh(spokeGeo, rimMat);
    sp.rotation.x = (k / 5) * Math.PI * 2;
    spin.add(sp);
  }
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.2), caliperMat);
  caliper.position.set(0, 0.1, 0.1);
  pivot.add(spin);
  pivot.position.set(x, 0.36, z);
  car.add(pivot);
  if (front) pivot.add(caliper);
  wheels.push({ pivot, spin, front, caliper });
}
scene.add(car);

// =====================================================================
// Vehicle model: single-track dynamics with Pacejka-style tyre forces,
// load transfer, rear-wheel drive, handbrake and surface grip.
// Convention: x forward, y right (positive turns right), yaw psi grows to the right.
// =====================================================================
const P = {
  m: 1400, Iz: 2400, a: 1.22, b: 1.48, h: 0.46, g: 9.81,
  B: 9.0, C: 1.35, E: -0.25,        // magic-formula shape
  muAsphalt: 1.05, muGrass: 0.55,
  Fmax: 8200, Pmax: 230000,         // N and W
  brakeMax: 14500, handbrakeRear: 4200,
  dragCoef: 0.5 * 1.225 * 0.31 * 2.2, rollCoef: 0.013,
  maxSteer: 0.55, steerRate: 4.2,
  vmaxReverse: 12
};
const L = P.a + P.b;

const veh = {
  x: frames[0].p.x, z: frames[0].p.y,
  psi: Math.atan2(frames[0].f.x, frames[0].f.y),
  vx: 0, vy: 0, r: 0,
  delta: 0, ax: 0, ay: 0,
  throttle: 0, brake: 0, handbrake: 0,
  index: 0, onGrass: false, lat: 0,
  slipFront: 0, slipRear: 0,
};

const state = {
  t: 0,            // simulated time in seconds, drives lap timing
  lap: 1, lapStart: 0, started: false, lapTimes: [], prevProgress: 0
};
let inputOverride = null;   // set by the automated test harness: {steer, throttle, brake, handbrake}

function magic(alpha) {
  // Pacejka magic formula, normalised: returns force factor in [-1, 1] around the peak
  const x = P.B * alpha;
  return Math.sin(P.C * Math.atan(x - P.E * (x - Math.atan(x))));
}

const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyR') reset();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

function reset() {
  veh.x = frames[0].p.x; veh.z = frames[0].p.y;
  veh.psi = Math.atan2(frames[0].f.x, frames[0].f.y);
  veh.vx = veh.vy = veh.r = veh.delta = veh.ax = veh.ay = 0;
  veh.index = 0; veh.onGrass = false;
  state.lap = 1; state.lapStart = state.t; state.started = false; state.prevProgress = 0;
  state.lapTimes = [];
  updateBest();
  flash('Ready');
}

function nearestIndex(hint) {
  let best = hint, bestD = Infinity;
  for (let o = -60; o <= 60; o++) {
    const i = (hint + o + SAMPLES) % SAMPLES;
    const dx = veh.x - frames[i].p.x, dz = veh.z - frames[i].p.y;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function physicsStep(dt) {
  // Inputs
  const ov = inputOverride;
  const steerIn = ov ? ov.steer : (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
  const throttle = ov ? (ov.throttle ? 1 : 0) : (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0);
  const brake = ov ? (ov.brake ? 1 : 0) : (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
  const handbrake = ov ? (ov.handbrake ? 1 : 0) : (keys['Space'] ? 1 : 0);
  veh.throttle = throttle; veh.brake = brake; veh.handbrake = handbrake;

  // Steering: speed-sensitive lock, rate limited
  const speedAbs = Math.hypot(veh.vx, veh.vy);
  const lock = P.maxSteer / (1 + speedAbs / 28);
  const deltaTarget = steerIn * lock;
  const maxDelta = P.steerRate * dt;
  veh.delta += Math.max(-maxDelta, Math.min(maxDelta, deltaTarget - veh.delta));

  // Surface
  veh.lat = signedLateral();
  const absLat = Math.abs(veh.lat);
  veh.onGrass = absLat > HALF_WIDTH + KERB_WIDTH * 0.5;
  const mu = veh.onGrass ? P.muGrass : P.muAsphalt;

  // Longitudinal drive and brakes
  const speedFwd = Math.max(veh.vx, 6);
  const engine = throttle * Math.min(P.Fmax, P.Pmax / speedFwd) * (veh.vx < -1 ? 0 : 1);
  let brakeForce = 0;
  if (brake) {
    if (veh.vx > 0.8) brakeForce = -P.brakeMax;                                     // brake while rolling forward
    else brakeForce = veh.vx > -P.vmaxReverse ? -P.Fmax * 0.4 : 0;                  // reverse gear
  }
  const drag = -P.dragCoef * veh.vx * Math.abs(veh.vx);
  const roll = -P.rollCoef * P.m * P.g * Math.sign(veh.vx) * (Math.abs(veh.vx) > 0.2 ? 1 : 0);

  // Static and dynamic axle loads
  const axFwd = veh.ax;
  const FzF = Math.max(900, P.m * P.g * P.b / L - P.m * axFwd * P.h / L);
  const FzR = Math.max(900, P.m * P.g * P.a / L + P.m * axFwd * P.h / L);

  // Slip angles
  const vxSafe = Math.abs(veh.vx) < 0.5 ? (veh.vx < 0 ? -0.5 : 0.5) : veh.vx;
  const alphaF = Math.atan2(veh.vy + P.a * veh.r, vxSafe) - veh.delta;
  const alphaR = Math.atan2(veh.vy - P.b * veh.r, vxSafe);
  veh.slipFront = alphaF; veh.slipRear = alphaR;

  // Rear grip drops under handbrake to induce a slide
  const muRear = mu * (veh.handbrake ? 0.42 : 1.0);
  const Fyf = -mu * FzF * magic(alphaF);
  const Fyr = -muRear * FzR * magic(alphaR);

  // Handbrake adds a rear braking force that also scrubs longitudinal speed
  const rearBrake = veh.handbrake ? -P.handbrakeRear * Math.sign(veh.vx) * (Math.abs(veh.vx) > 0.5 ? 1 : 0) : 0;

  const cd = Math.cos(veh.delta), sd = Math.sin(veh.delta);
  const Fx = engine + brakeForce + drag + roll + rearBrake - Fyf * sd;
  const Fy = Fyf * cd + Fyr;
  const Mz = P.a * Fyf * cd - P.b * Fyr;

  veh.ax = Fx / P.m + veh.vy * veh.r;
  veh.ay = Fy / P.m - veh.vx * veh.r;
  const rDot = Mz / P.Iz;

  veh.vx += veh.ax * dt;
  veh.vy += veh.ay * dt;
  veh.r += rDot * dt;

  // Heading and position
  veh.psi += veh.r * dt;
  const fx = Math.sin(veh.psi), fz = Math.cos(veh.psi);
  const rx = fz, rz = -fx;
  veh.x += (veh.vx * fx + veh.vy * rx) * dt;
  veh.z += (veh.vx * fz + veh.vy * rz) * dt;

  // Barriers: push back onto the track and bleed lateral speed
  const idx = nearestIndex(veh.index);
  veh.index = idx;
  const f = frames[idx];
  const lat = (veh.x - f.p.x) * f.r.x + (veh.z - f.p.y) * f.r.y;
  if (Math.abs(lat) > BARRIER_OFFSET) {
    const sign = Math.sign(lat);
    const over = Math.abs(lat) - BARRIER_OFFSET;
    veh.x -= f.r.x * sign * over;
    veh.z -= f.r.y * sign * over;
    // Remove the velocity component heading into the wall, with a little rebound
    const vIntoWall = (veh.vx * fx + veh.vy * rx) * f.r.x + (veh.vx * fz + veh.vy * rz) * f.r.y;
    if (vIntoWall * sign > 0) {
      // Remove the inward component and rebound at 25 percent of it
      const dvx = -(1.25 * vIntoWall) * f.r.x, dvz = -(1.25 * vIntoWall) * f.r.y;
      // convert world delta back into body frame
      veh.vx += dvx * fx + dvz * fz;
      veh.vy += dvx * rx + dvz * rz;
      veh.vx *= 0.97;
      veh.r *= 0.85;
    }
  }
}

function signedLateral() {
  const f = frames[veh.index];
  return (veh.x - f.p.x) * f.r.x + (veh.z - f.p.y) * f.r.y;
}

// Lap timing from track progress
function updateLap() {
  const progress = veh.index / SAMPLES;
  if (state.prevProgress > 0.92 && progress < 0.08) {
    if (!state.started) {
      state.started = true; state.lapStart = state.t;
      flash('Go');
    } else {
      const t = (state.t - state.lapStart) * 1000;
      state.lapTimes.push(t);
      flash(`Lap ${state.lap}  ${formatTime(t)}`);
      state.lap += 1;
      state.lapStart = state.t;
      updateBest();
    }
  }
  state.prevProgress = progress;
}

// Deterministic stepping for automated tests: advances simulated time with fixed steps
function simulate(seconds, input) {
  inputOverride = input || { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
  const steps = Math.round(seconds / FIXED);
  let maxOff = 0;
  for (let i = 0; i < steps; i++) {
    physicsStep(FIXED);
    state.t += FIXED;
    updateLap();
    maxOff = Math.max(maxOff, Math.abs(veh.lat));
  }
  inputOverride = null;
  return maxOff;
}

// =====================================================================
// HUD helpers
// =====================================================================
let flashTimer = 0;
function flash(text) {
  const el = document.getElementById('flash');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('show'), 1700);
}
function formatTime(ms) {
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), r = Math.floor(ms % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}
function updateBest() {
  const el = document.getElementById('best');
  if (!state.lapTimes.length) { el.textContent = 'Best: none'; return; }
  el.textContent = `Best: ${formatTime(Math.min(...state.lapTimes))}`;
}

// =====================================================================
// Car presentation: pose, wheels, lights
// =====================================================================
function updateCar(dt, realDt) {
  car.position.set(veh.x, 0, veh.z);
  car.rotation.set(0, veh.psi, 0);
  // Body roll from lateral acceleration, pitch from longitudinal acceleration
  const roll = THREE.MathUtils.clamp(-veh.ay * 0.0016, -0.05, 0.05);
  const pitch = THREE.MathUtils.clamp(-veh.ax * 0.0022, -0.035, 0.035);
  car.rotateZ(roll);
  car.rotateX(pitch);
  // Brake lights brighten under braking
  const bLevel = veh.brake ? 3.2 : 1.2;
  tailMat.emissiveIntensity += (bLevel - tailMat.emissiveIntensity) * Math.min(1, realDt * 12);
  // Wheels: spin from forward speed, front pivot from steer
  const roll_ = (veh.vx * realDt) / 0.36;
  for (const w of wheels) {
    w.spin.rotation.x += roll_;
    if (w.front) w.pivot.rotation.y = veh.delta * 0.9;
    w.caliper.visible = !!veh.brake;
  }
}

// =====================================================================
// Camera: chase with lag, speed-driven FOV, shake from load and speed
// =====================================================================
const camPos = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
let fovCur = 58;
let shakeT = 0;
function updateCamera(dt) {
  const fx = Math.sin(veh.psi), fz = Math.cos(veh.psi);
  const speed = Math.hypot(veh.vx, veh.vy);
  const back = 6.6 + Math.min(speed / 40, 1) * 1.4;
  const height = 2.5 + Math.min(speed / 70, 1) * 0.4;
  const desired = new THREE.Vector3(veh.x - fx * back, height, veh.z - fz * back);
  const k = 1 - Math.exp(-dt * 5.5);
  camPos.lerp(desired, k);

  // Shake: low-frequency sway with speed and lateral load, plus a little high-frequency buzz
  shakeT += dt;
  const sh = Math.min(speed / 60, 1) * 0.04 + Math.min(Math.abs(veh.ay) / 25, 1) * 0.06;
  const jitter = new THREE.Vector3(
    Math.sin(shakeT * 7.3) * sh, Math.sin(shakeT * 9.1) * sh * 0.6, Math.cos(shakeT * 6.1) * sh
  );
  camera.position.copy(camPos).add(jitter);

  // Look a little ahead, and tilt slightly into the corner
  lookTarget.set(veh.x + fx * 6, 1.0, veh.z + fz * 6);
  camera.up.set(0, 1, 0);
  camera.lookAt(lookTarget);
  camera.rotateZ(THREE.MathUtils.clamp(veh.ay * 0.0009, -0.03, 0.03));

  const fovTarget = 58 + Math.min(speed / 80, 1) * 12;
  fovCur += (fovTarget - fovCur) * Math.min(1, dt * 3);
  camera.fov = fovCur;
  camera.updateProjectionMatrix();

  // Sun follows the car so shadows stay sharp
  sun.position.set(veh.x + 55, 95, veh.z + 35);
  sun.target.position.set(veh.x, 0, veh.z);
  sun.target.updateMatrixWorld();
}

// =====================================================================
// HUD and loop
// =====================================================================
const kmhEl = document.getElementById('kmh');
const clockEl = document.getElementById('clock');
const lapEl = document.getElementById('lap');
function updateHud() {
  const speed = Math.hypot(veh.vx, veh.vy);
  kmhEl.textContent = Math.round(speed * 3.6);
  lapEl.textContent = state.lap;
  clockEl.textContent = state.started ? formatTime((state.t - state.lapStart) * 1000) : '0:00.000';
}

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloom.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

const FIXED = 1 / 480;
let acc = 0;
let paused = false;   // the automated harness drives time itself while paused
let last = performance.now();
function frame(now) {
  const realDt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  acc += realDt;
  while (!paused && acc >= FIXED) {
    physicsStep(FIXED);
    state.t += FIXED;
    acc -= FIXED;
  }
  updateLap();
  updateCar(realDt, realDt);
  updateCamera(realDt);
  updateHud();
  composer.render();
  requestAnimationFrame(frame);
}

reset();
camPos.set(veh.x - 7, 2.5, veh.z);
requestAnimationFrame((t) => { last = t; frame(t); });

// Read-only snapshot for automated playtests
window.__racing = {
  get state() {
    return {
      x: +veh.x.toFixed(2), z: +veh.z.toFixed(2),
      speed: +Math.hypot(veh.vx, veh.vy).toFixed(2),
      vx: +veh.vx.toFixed(2), vy: +veh.vy.toFixed(2), r: +veh.r.toFixed(3),
      psi: +veh.psi.toFixed(3), delta: +veh.delta.toFixed(3),
      slipF: +veh.slipFront.toFixed(3), slipR: +veh.slipRear.toFixed(3),
      index: veh.index, lap: state.lap, lat: +veh.lat.toFixed(2),
      onGrass: veh.onGrass, started: state.started, lapTimes: state.lapTimes.slice()
    };
  },
  reset,
  simulate,
  setPaused: (v) => { paused = v; },
  trackLength: TRACK_LENGTH,
  // Centre line, one point every 3 metres of track, for autopilots in tests
  track: frames.filter((_, i) => i % 3 === 0).map((f) => [f.p.x, f.p.y, f.s]),
  curvatureAt: (i) => {
    const a = frames[(i - 6 + SAMPLES) % SAMPLES].f, b = frames[(i + 6) % SAMPLES].f;
    const ang = Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y));
    return ang / 12;
  }
};
