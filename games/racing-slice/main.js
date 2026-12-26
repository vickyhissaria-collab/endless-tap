import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------- Track ----------
const CONTROL = [
  [0, 0], [70, -12], [135, 4], [165, 52], [128, 104], [62, 118], [22, 86],
  [-12, 126], [-78, 136], [-128, 94], [-112, 28], [-64, 2], [-82, -62], [-34, -86], [-22, -34]
];
const HALF_WIDTH = 7.5;          // road half width in metres
const BARRIER_OFFSET = HALF_WIDTH + 1.6;
const SAMPLES = 720;

const curve = new THREE.CatmullRomCurve3(
  CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', 0.5
);
const samples = curve.getSpacedPoints(SAMPLES).slice(0, SAMPLES);
const frames = samples.map((p, i) => {
  const t = curve.getTangentAt(i / SAMPLES);
  const f = new THREE.Vector2(t.x, t.z).normalize();          // forward in XZ
  const r = new THREE.Vector2(f.y, -f.x);                      // right in XZ
  return { p: new THREE.Vector2(p.x, p.z), f, r };
});
const TRACK_LENGTH = curve.getLength();

// ---------- Renderer, scene, camera ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9cbe0);
scene.fog = new THREE.Fog(0xb8d3e3, 180, 900);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 2000);

// ---------- Lights ----------
const hemi = new THREE.HemisphereLight(0xdfeeff, 0x3b4a2a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 1; sc.far = 400;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);

// ---------- Ground ----------
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1400, 1400),
  new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 0.95, metalness: 0 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// ---------- Strip builder ----------
// Builds a ribbon between two offset curves along the track. side(i) returns the offset distance.
function ribbon(getOffsetA, getOffsetB, yA, yB, color, vertexColorFn) {
  const pos = [];
  const col = [];
  const idx = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const k = i % SAMPLES;
    const { p, r } = frames[k];
    const a = getOffsetA(k);
    const b = getOffsetB(k);
    pos.push(p.x + r.x * a, yA, p.y + r.y * a);
    pos.push(p.x + r.x * b, yB, p.y + r.y * b);
    const c = vertexColorFn ? vertexColorFn(k) : [1, 1, 1];
    col.push(...c, ...c);
    if (i < SAMPLES) {
      const v = i * 2;
      idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    color, vertexColors: !!vertexColorFn, roughness: 0.85, metalness: 0, side: THREE.DoubleSide
  }));
}

// Asphalt with a slightly lighter centre band
const asphalt = ribbon(() => -HALF_WIDTH, () => HALF_WIDTH, 0.02, 0.02, 0x3a3d42);
asphalt.receiveShadow = true;
scene.add(asphalt);

// Kerbs: alternating red and white
const kerbColor = (k) => ((Math.floor(k / 6) % 2) ? [0.9, 0.12, 0.12] : [0.95, 0.95, 0.95]);
const kerbL = ribbon(() => -HALF_WIDTH - 1.0, () => -HALF_WIDTH, 0.05, 0.05, 0xffffff, kerbColor);
const kerbR = ribbon(() => HALF_WIDTH, () => HALF_WIDTH + 1.0, 0.05, 0.05, 0xffffff, kerbColor);
kerbL.receiveShadow = kerbR.receiveShadow = true;
scene.add(kerbL, kerbR);

// Barriers on both sides: a low wall with a cap
const wallMat = new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide });
const wallL = ribbon(() => -BARRIER_OFFSET, () => -BARRIER_OFFSET, 0.0, 1.1, 0xd9dde2);
const wallR = ribbon(() => BARRIER_OFFSET, () => BARRIER_OFFSET, 0.0, 1.1, 0xd9dde2);
wallL.material = wallMat; wallR.material = wallMat;
wallL.castShadow = wallR.castShadow = true;
wallL.receiveShadow = wallR.receiveShadow = true;
scene.add(wallL, wallR);

// Start/finish line
const startGroup = new THREE.Group();
const startLine = new THREE.Mesh(
  new THREE.PlaneGeometry(HALF_WIDTH * 2, 1.2),
  new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 })
);
startLine.rotation.x = -Math.PI / 2;           // lies flat, width runs along local x
startGroup.add(startLine);
startGroup.position.set(frames[0].p.x, 0.06, frames[0].p.y);
startGroup.rotation.y = Math.atan2(frames[0].f.x, frames[0].f.y);
scene.add(startGroup);

// ---------- Scenery: cones and trees scattered off track ----------
function distanceToTrack(x, z) {
  let best = Infinity;
  for (let i = 0; i < SAMPLES; i += 3) {
    const dx = x - frames[i].p.x, dz = z - frames[i].p.y;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
const rng = (() => { let s = 1337; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const trunk = new THREE.CylinderGeometry(0.35, 0.45, 2.2, 8);
const crown = new THREE.ConeGeometry(2.2, 5.5, 10);
const treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 1 });
const treeCrownMat = new THREE.MeshStandardMaterial({ color: 0x2f5d2a, roughness: 0.9 });
const TREES = 260;
const trunks = new THREE.InstancedMesh(trunk, treeTrunkMat, TREES);
const crowns = new THREE.InstancedMesh(crown, treeCrownMat, TREES);
const m4 = new THREE.Matrix4();
let placed = 0;
let attempts = 0;
while (placed < TREES && attempts < 20000) {
  attempts++;
  const x = (rng() - 0.5) * 380;
  const z = (rng() - 0.5) * 380;
  if (distanceToTrack(x, z) < BARRIER_OFFSET + 9) continue;
  const s = 0.8 + rng() * 0.6;
  m4.compose(new THREE.Vector3(x, 1.1 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
  trunks.setMatrixAt(placed, m4);
  m4.compose(new THREE.Vector3(x, 4.6 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
  crowns.setMatrixAt(placed, m4);
  placed++;
}
trunks.count = placed; crowns.count = placed;
trunks.castShadow = crowns.castShadow = true;
trunks.receiveShadow = crowns.receiveShadow = true;
scene.add(trunks, crowns);

// ---------- Car ----------
const car = new THREE.Group();
const paint = new THREE.MeshPhysicalMaterial({ color: 0xc1121f, metalness: 0.6, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 });
const glass = new THREE.MeshStandardMaterial({ color: 0x0c1116, metalness: 0.9, roughness: 0.08 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.85 });
const rim = new THREE.MeshStandardMaterial({ color: 0xbfc5cc, metalness: 1, roughness: 0.3 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1a1a, emissiveIntensity: 0.4 });

function addBox(w, h, d, x, y, z, mat, parent = car) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
addBox(1.9, 0.5, 4.3, 0, 0.55, 0, paint);            // lower body
addBox(1.75, 0.2, 2.2, 0, 0.9, 0.9, paint);          // bonnet step
addBox(1.5, 0.5, 2.1, 0, 1.12, -0.15, glass);        // cabin glass
addBox(1.6, 0.12, 0.6, 0, 1.4, -0.45, paint);        // roof spoiler base
addBox(2.1, 0.1, 0.5, 0, 0.92, -2.25, paint);        // rear wing top
addBox(0.12, 0.45, 0.2, -0.95, 0.9, -2.2, paint);    // rear wing left post
addBox(0.12, 0.45, 0.2, 0.95, 0.9, -2.2, paint);     // rear wing right post
addBox(0.3, 0.14, 0.12, -0.6, 0.7, 2.16, tailMat);   // tail lights
addBox(0.3, 0.14, 0.12, 0.6, 0.7, 2.16, tailMat);
const wheels = [];
// Geometry is rotated once so each mesh's own rotation.x can spin the wheel about its axle
const tyreGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.34, 28); tyreGeo.rotateZ(Math.PI / 2);
const hubGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.36, 16); hubGeo.rotateZ(Math.PI / 2);
for (const [x, z] of [[-0.98, 1.45], [0.98, 1.45], [-0.98, -1.4], [0.98, -1.4]]) {
  const g = new THREE.Group();            // steering pivot (front wheels only)
  const spin = new THREE.Group();         // rolling wheel
  const tyre = new THREE.Mesh(tyreGeo, rubber);
  tyre.castShadow = true;
  const hub = new THREE.Mesh(hubGeo, rim);
  spin.add(tyre, hub);
  g.add(spin);
  g.position.set(x, 0.38, z);
  car.add(g);
  wheels.push({ pivot: g, spin });
}
scene.add(car);

// ---------- Physics (arcade bicycle model with lateral grip) ----------
const WHEELBASE = 2.7;
const MAX_SPEED = 80;          // m/s, about 288 km/h
const state = {
  x: frames[0].p.x, z: frames[0].p.y,
  vx: 0, vz: 0,
  heading: Math.atan2(frames[0].f.x, frames[0].f.y),
  steer: 0,
  speed: 0,
  index: 0,
  lap: 1,
  lapStart: 0,
  lapTimes: [],
  onGrass: false,
  started: false,
  prevLapProgress: 0,
};
const keys = {};
window.addEventListener('keydown', (e) => { keys[e.code] = true; if (e.code === 'KeyR') reset(); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

function reset() {
  state.x = frames[0].p.x; state.z = frames[0].p.y;
  state.vx = 0; state.vz = 0;
  state.heading = Math.atan2(frames[0].f.x, frames[0].f.y);
  state.steer = 0; state.index = 0; state.lap = 1; state.lapStart = performance.now();
  state.lapTimes = []; state.started = false; state.prevLapProgress = 0;
  updateBest();
  flash('Ready');
}

function nearestIndex(hint) {
  // Local search around the hint for speed; wraps around the lap.
  let best = hint, bestD = Infinity;
  for (let o = -40; o <= 40; o++) {
    const i = (hint + o + SAMPLES) % SAMPLES;
    const dx = state.x - frames[i].p.x, dz = state.z - frames[i].p.y;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

let flashTimer = 0;
function flash(text) {
  const el = document.getElementById('flash');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('show'), 1600);
}

function updateBest() {
  const el = document.getElementById('best');
  if (!state.lapTimes.length) { el.textContent = 'Best: none'; return; }
  const best = Math.min(...state.lapTimes);
  el.textContent = `Best: ${formatTime(best)}`;
}

function formatTime(ms) {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = Math.floor(ms % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

function stepPhysics(dt) {
  const throttle = keys['KeyW'] || keys['ArrowUp'] ? 1 : 0;
  const brake = keys['KeyS'] || keys['ArrowDown'] ? 1 : 0;
  const left = keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0;
  const right = keys['KeyD'] || keys['ArrowRight'] ? 1 : 0;
  const handbrake = keys['Space'] ? 1 : 0;

  // Steering input with smoothing, so the wheel does not snap
  const target = right - left;
  state.steer += (target - state.steer) * Math.min(1, dt * 9);

  // Heading from steering: steer angle shrinks with speed
  const fwdSpeedNow = Math.hypot(state.vx, state.vz);
  const maxSteer = 0.58 / (1 + fwdSpeedNow / 32);
  const steerAngle = state.steer * maxSteer;
  const yawRate = (fwdSpeedNow * Math.tan(steerAngle)) / WHEELBASE;
  state.heading += yawRate * dt;

  // Decompose velocity in the new forward and right axes
  const fx = Math.sin(state.heading), fz = Math.cos(state.heading);
  const rx = fz, rz = -fx;
  let vF = state.vx * fx + state.vz * fz;
  let vL = state.vx * rx + state.vz * rz;

  // Longitudinal forces
  if (throttle) vF += 24 * (1 - Math.min(vF / MAX_SPEED, 1)) * dt;
  if (brake) {
    if (vF > 0.5) vF -= 38 * dt;
    else vF = Math.max(vF - 11 * dt, -18);
  }
  if (handbrake) vF *= 1 - 0.55 * dt;
  vF *= 1 - 0.12 * dt;                         // rolling and air drag

  // Lateral grip: strong normally, weak under handbrake, which allows a slide
  const grip = handbrake ? 1.4 : 9.5;
  vL *= Math.exp(-grip * dt);

  state.vx = fx * vF + rx * vL;
  state.vz = fz * vF + rz * vL;

  // Integrate position
  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // Track position and off-track handling
  state.index = nearestIndex(state.index);
  const f = frames[state.index];
  const dxs = state.x - f.p.x, dzs = state.z - f.p.y;
  const lateral = dxs * f.r.x + dzs * f.r.y;   // signed offset from centre line
  const absLat = Math.abs(lateral);
  state.onGrass = absLat > HALF_WIDTH;

  if (state.onGrass) {
    // Grass drag: slows the car quickly, the further out it is
    const drag = 1 - Math.min(0.9, (absLat - HALF_WIDTH) * 0.6 + 0.5) * dt * 1.4;
    state.vx *= drag; state.vz *= drag;
  }
  if (absLat > BARRIER_OFFSET) {
    // Barrier: push back onto the inside and bleed lateral speed
    const sign = Math.sign(lateral);
    const overshoot = absLat - BARRIER_OFFSET;
    state.x -= f.r.x * sign * overshoot;
    state.z -= f.r.y * sign * overshoot;
    const vLnow = state.vx * f.r.x + state.vz * f.r.y;
    const bounce = -sign * Math.min(Math.abs(vLnow), 0.25 * Math.abs(vLnow) + 2);
    state.vx += f.r.x * (bounce - vLnow) * 0.6;
    state.vz += f.r.y * (bounce - vLnow) * 0.6;
  }

  state.speed = Math.hypot(state.vx, state.vz);

  // Lap logic: crossing from the last tenth of the lap back to the first
  const progress = state.index / SAMPLES;
  if (state.prevLapProgress > 0.9 && progress < 0.1) {
    if (!state.started) {
      state.started = true;
      state.lapStart = performance.now();
      flash('Go');
    } else {
      const t = performance.now() - state.lapStart;
      state.lapTimes.push(t);
      flash(`Lap ${state.lap} ${formatTime(t)}`);
      state.lap += 1;
      state.lapStart = performance.now();
      updateBest();
    }
  }
  state.prevLapProgress = progress;
}

// ---------- Car presentation ----------
function updateCar(dt) {
  car.position.set(state.x, 0, state.z);
  car.rotation.y = state.heading;
  // Body roll on steering, pitch under braking and throttle
  const lean = -state.steer * Math.min(state.speed / 50, 1) * 0.04;
  car.rotation.z = lean;
  const braking = keys['KeyS'] || keys['ArrowDown'];
  car.rotation.x = braking ? 0.02 : (keys['KeyW'] || keys['ArrowUp'] ? -0.008 : 0);
  tailMat.emissiveIntensity = braking ? 2.4 : 0.4;
  // Wheel spin and front steer
  const roll = (state.speed * dt) / 0.38;
  for (let i = 0; i < wheels.length; i++) {
    const { pivot, spin } = wheels[i];
    spin.rotation.x += roll;
    if (i < 2) pivot.rotation.y = state.steer * 0.35;   // front wheels steer
  }
}

// ---------- Camera ----------
const camPos = new THREE.Vector3();
const lookAt = new THREE.Vector3();
let fovCurrent = 58;
function updateCamera(dt) {
  const fx = Math.sin(state.heading), fz = Math.cos(state.heading);
  const back = 9.2 + Math.min(state.speed / 30, 1) * 1.6;
  const desired = new THREE.Vector3(state.x - fx * back, 3.6 + Math.min(state.speed / 60, 1) * 0.6, state.z - fz * back);
  const k = 1 - Math.exp(-dt * 6.5);
  camPos.lerp(desired, k);
  camera.position.copy(camPos);
  lookAt.set(state.x + fx * 7, 1.1, state.z + fz * 7);
  camera.lookAt(lookAt);
  const fovTarget = 58 + Math.min(state.speed / MAX_SPEED, 1) * 14;
  fovCurrent += (fovTarget - fovCurrent) * Math.min(1, dt * 3);
  camera.fov = fovCurrent;
  camera.updateProjectionMatrix();
  // Sun follows the car so shadows stay sharp around it
  sun.position.set(state.x + 60, 110, state.z + 40);
  sun.target.position.set(state.x, 0, state.z);
  sun.target.updateMatrixWorld();
}

// ---------- HUD ----------
const kmhEl = document.getElementById('kmh');
const clockEl = document.getElementById('clock');
const lapEl = document.getElementById('lap');
function updateHud() {
  kmhEl.textContent = Math.round(state.speed * 3.6);
  lapEl.textContent = state.lap;
  if (state.started) clockEl.textContent = formatTime(performance.now() - state.lapStart);
  else clockEl.textContent = '0:00.000';
}

// ---------- Loop ----------
function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  stepPhysics(dt);
  updateCar(dt);
  updateCamera(dt);
  updateHud();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

reset();
camPos.set(state.x - 9, 4, state.z);
requestAnimationFrame((t) => { last = t; frame(t); });

// Expose a read-only snapshot for automated playtests
window.__racing = {
  get state() {
    return {
      x: +state.x.toFixed(2), z: +state.z.toFixed(2), speed: +state.speed.toFixed(2),
      heading: +state.heading.toFixed(3), index: state.index, lap: state.lap,
      onGrass: state.onGrass, started: state.started, lapTimes: state.lapTimes.slice()
    };
  },
  reset,
  trackLength: TRACK_LENGTH
};
