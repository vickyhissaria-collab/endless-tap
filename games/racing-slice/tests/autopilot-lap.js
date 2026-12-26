const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const result = await page.evaluate(() => {
    const T = window.__racing;
    T.setPaused(true);
    T.reset();
    const tr = T.track; // [x, z, s] every 3 m
    const n = tr.length;
    const heading = (a, b) => Math.atan2(tr[b][0] - tr[a][0], tr[b][1] - tr[a][1]);
    const curv = new Array(n).fill(0);
    for (let k = 0; k < n; k++) {
      const h1 = heading(k, (k + 2) % n), h2 = heading((k - 2 + n) % n, k);
      let d = Math.atan2(Math.sin(h1 - h2), Math.cos(h1 - h2));
      curv[k] = Math.abs(d) / 6;     // 1/m
    }
    // smooth curvature over a window so speed targets are not jumpy
    const cs = curv.map((_, k) => { let m = 0; for (let o = -6; o <= 6; o++) m = Math.max(m, curv[(k + o + n) % n]); return m; });
    const L = T.trackLength;
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const nearestK = (x, z) => { let best = 0, bd = Infinity; for (let k = 0; k < n; k++) { const dx = tr[k][0] - x, dz = tr[k][1] - z; const d = dx*dx + dz*dz; if (d < bd) { bd = d; best = k; } } return best; };
    let k0 = 0;
    const laps = []; let maxLat = 0; let grassSeen = false; let maxSpeed = 0; let simT = 0;
    const seen = []; const hist = [];
    const startNow = T.state;
    while (T.state.lapTimes.length < 2 && simT < 400) {
      const s = T.state;
      k0 = nearestK(s.x, s.z);
      // lookahead point ~ 16 m plus speed term
      const look = Math.round((10 + s.speed * 0.45) / 3);
      const kt = (k0 + look) % n;
      if (!tr[kt]) return { diag: true, hist, k0, look, kt, speed: s.speed, x: s.x, z: s.z, n, simT };
      const ang = Math.atan2(tr[kt][0] - s.x, tr[kt][1] - s.z);
      const err = wrap(ang - s.psi);
      const steer = Math.max(-1, Math.min(1, err * 1.5));
      // speed target from curvature (lateral limit about 10 m/s^2)
      const kap = cs[(k0 + Math.round(20 / 3)) % n];
      const vTarget = Math.min(82, Math.sqrt(8.0 / Math.max(kap, 1e-3)));
      const throttle = s.speed < vTarget - 1.5;
      const brake = s.speed > vTarget + 2.5;
      hist.push([+simT.toFixed(2), +s.speed.toFixed(2), +s.lat, +s.r, +s.delta.toFixed(3), +s.slipF, +s.slipR, +steer.toFixed(2), vTarget|0]); if (hist.length > 12) hist.shift();
      const maxOff = T.simulate(0.05, { steer, throttle, brake, handbrake: false });
      simT += 0.05;
      const after = T.state;
      maxLat = Math.max(maxLat, maxOff);
      if (after.onGrass) grassSeen = true;
      maxSpeed = Math.max(maxSpeed, after.speed);
      if (simT % 5 < 0.05) seen.push({ t: +simT.toFixed(0), v: +(after.speed*3.6).toFixed(0), lat: +after.lat.toFixed(2) });
    }
    return { laps: T.state.lapTimes, simSeconds: +simT.toFixed(1), maxLatM: +maxLat.toFixed(2), grassSeen, topKmh: +(maxSpeed*3.6).toFixed(0), trackLength: +L.toFixed(0), samples: seen.slice(0, 40), start: startNow.lapTimes };
  });
  console.log(JSON.stringify(result, null, 0));
  await page.evaluate(() => window.__racing.setPaused(false));
  console.log('errors', JSON.stringify(errors.slice(0, 5)));
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
