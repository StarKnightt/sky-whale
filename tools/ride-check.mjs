// Riding the whale, checked two ways.
//   node tools/ride-check.mjs [--nobuild] [--safety] [--visit]     both unless one is named
// safety: hours of bad riding at full speed of the simulation (always down, straight out to sea, into the hill, random
//   hands) against the height map of the finished world: how near do the body, the flippers and the rider's eye come to
//   anything solid, does the whale ever leave the bay, does the eye ever get inside the animal, is any turn a snap.
// visit: the page as a visitor uses it, desktop then phone: R, steering, surge, the view from behind, getting off.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { serve, launch, assertGPU, watchPage, bye } from './lib/browser.mjs';

const has = (n) => process.argv.includes(`--${n}`);
const both = !has('safety') && !has('visit');
if (!has('nobuild')) await build({ logLevel: 'error' });
fs.mkdirSync('.shots', { recursive: true });
const base = await serve(path.resolve('dist'));
const browser = await launch();
let failed = 0;
const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (!ok) failed++; };

if (both || has('safety')) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = watchPage(page);
  await page.goto(`${base}/?hud=0&clip=ride&t=0`);
  await assertGPU(page);
  await page.waitForFunction(() => window.__sw?.ready || window.__swError, null, { timeout: 180000 });
  for (const name of ['clip', 'down', 'out', 'hill', 'lighthouse', 'up', 'random 1', 'random 2', 'random 3', 'random 4']) {
    const r = await page.evaluate(async (name) => {
      const s = window.__sw, at = s.world.heights.at, air = s.world.air, SECONDS = name === 'clip' ? s.length : 240;
      const ride = name === 'clip' ? s.rideClip() : s.launch(air, 0, { keep: SECONDS + 2 });
      const c = s.command(), L = 40;
      let seed = [...name].reduce((a, b) => a * 31 + b.charCodeAt(0), 7);
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      let next = 0;
      while (name !== 'clip' && ride.end < SECONDS) {
        const t = ride.end, p = ride.now;
        if (name === 'down') { c.rise = -1; c.surge = (t % 20) < 10 ? 1 : 0; c.side = Math.sin(t * 0.13) > 0.4 ? 1 : 0; }
        else if (name === 'up') { c.rise = 1; c.surge = 1; c.side = Math.sin(t * 0.1) > 0.8 ? 1 : 0; }
        else if (name === 'out') { c.goal = null; c.surge = 1; c.rise = Math.sin(t * 0.2) > 0 ? -1 : 0; c.yaw = 0.02 * Math.sin(Math.atan2(p[2] - 118, p[0] + 55) - p[4]); }
        else if (name === 'hill') { c.surge = 1; c.rise = -1; c.yaw = 0.02 * Math.sin(Math.atan2(-160 - p[2], Math.sin(t * 0.05) * 120 - p[0]) - p[4]); }
        else if (name === 'lighthouse') { c.surge = (t % 30) < 12 ? 1 : 0; c.rise = -1; c.yaw = 0.02 * Math.sin(Math.atan2(152 - p[2], 31 - p[0]) - p[4]); }
        else if (t >= next) { next = t + 0.4 + rnd() * 5; c.side = [-1, 0, 1, rnd() * 2 - 1][(rnd() * 4) | 0]; c.rise = [-1, -1, 0, 1, rnd() * 2 - 1][(rnd() * 5) | 0]; c.surge = rnd() < 0.5 ? 1 : 0; c.glide = !c.surge && rnd() < 0.3 ? 1 : 0; if (rnd() < 0.3) c.yaw = rnd() * 3 - 1.5; }
        ride.step(c);
        if (!['out', 'hill', 'lighthouse'].includes(name)) c.yaw = 0;
      }
      const out = { body: 99, fin: 99, eye: 99, edge: 0, top: 0, seat: 99, seatFar: 0, swing: 0, spin: 0, chase: 99, low: 1e9 };
      const note = {};
      const least = (k, v, t, p) => { if (v < out[k]) { out[k] = v; note[k] = `t=${t.toFixed(1)} (${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)})`; } };
      const sail = (p, t) => { let h = 0; for (const b of s.world.boats.sails) { const q = b(t); if (Math.hypot(q.x - p.x, q.z - p.z) < 4) h = 14.6; } return h; };
      let pose = null, last = null;
      for (let t = 0; t < SECONDS; t += 0.15) {
        pose = s.poseAt(t, pose, ride);
        for (let i = 0; i < pose.nodes.length; i += 2) {
          const p = pose.nodes[i].pos, thick = 4.2 * Math.sin(Math.PI * Math.min(1, (i / pose.nodes.length) * 1.6 + 0.12)) + 0.8;
          least('body', p.y - thick - Math.max(at(p.x, p.z), sail(p, t), 0), t, p);
        }
        for (let k = 0; k < 2; k++) for (let a = 0.3; a <= 1; a += 0.35) { const p = s.finPointWorld(pose, k, a); least('fin', p.y - Math.max(at(p.x, p.z), sail(p, t), 0), t, p); }
        const v = s.viewAt(ride, t, 0), dir = v.look.clone().sub(v.pos).normalize();
        least('eye', v.pos.y - Math.max(at(v.pos.x, v.pos.z), 0), t, v.pos);
        // the eye against the body's own back, seen in the body's frame
        let near = 99;
        for (const n of pose.nodes) near = Math.min(near, n.pos.distanceTo(v.pos));
        least('seat', near, t, v.pos);
        out.seatFar = Math.max(out.seatFar, near);
        const w = s.viewAt(ride, t, 1);
        least('chase', w.pos.y - Math.max(at(w.pos.x, w.pos.z), 0), t, w.pos);
        const q = ride.path(ride.travel(t));
        out.edge = Math.max(out.edge, air.edge(q.x, q.z));
        out.top = Math.max(out.top, q.y);
        out.low = Math.min(out.low, q.y);
        if (last) { out.swing = Math.max(out.swing, (Math.acos(Math.min(1, dir.dot(last.dir))) * 57.3) / 0.15); out.spin = Math.max(out.spin, Math.abs(v.roll - last.roll) / 0.15); }
        last = { dir, roll: v.roll };
      }
      return { out, note };
    }, name);
    const o = r.out, f = (v) => v.toFixed(1);
    check(o.body > 0.5 && o.fin > 0.3 && o.eye > 5 && o.chase > 2 && o.edge < 1.08 && o.top < 275 && o.seat > 3.6 && o.seatFar < 5.6,
      `${name}: belly ${f(o.body)} m clear ${r.note.body}, flippers ${f(o.fin)} m ${r.note.fin}, eye ${f(o.eye)} m, view from behind ${f(o.chase)} m, reaches ${(o.edge * 100).toFixed(0)}% of the way out, ${f(o.low)} to ${f(o.top)} m up, eye ${f(o.seat)}-${f(o.seatFar)} m from the spine, view swings ${f(o.swing)} deg/s at most, rolls ${f(o.spin)} deg/s`);
  }
  check(errors.length === 0, `no page or GPU errors (${errors.length})`);
  await page.close();
}

async function visit(label, context) {
  const page = await context.newPage(), errors = watchPage(page), touch = label === 'phone';
  const wait = (ms) => page.waitForTimeout(ms);
  let n = 0;
  const shot = (name) => page.screenshot({ path: `.shots/ridden-${label}-${++n}-${name}.png` });
  const state = () => page.evaluate(() => {
    const s = window.__sw, r = s.swim.by, t = s.U.time.value, film = !r.now;
    return { film, t, ridden: !!r.ridden, speed: film ? 0 : r.speed(t), yaw: film ? 0 : r.heading(t).yaw, pitch: film ? 0 : r.heading(t).pitch, roll: r.roll(t), eye: s.camera.position.distanceTo(s.world.whale.centre), fov: s.camera.fov, at: s.camera.position.toArray(), screen: ['start', 'film', 'free', 'ride'].find((q) => !document.getElementById(q).hidden), lock: !!document.pointerLockElement };
  });
  const rate = (frames = 120) => page.evaluate((frames) => new Promise((done) => {
    let k = 0, worst = 0, last = performance.now();
    const start = last;
    const tick = (now) => { worst = Math.max(worst, now - last); last = now; if (++k < frames) requestAnimationFrame(tick); else done({ ms: (performance.now() - start) / k, worst, size: `${document.getElementById('view').width}x${document.getElementById('view').height}` }); };
    requestAnimationFrame(tick);
  }), frames);
  await page.goto(`${base}/?nostar`);
  await assertGPU(page);
  await page.waitForSelector('#start:not([hidden])', { timeout: 180000 });
  await wait(1500);
  await shot('title');
  if (touch) await page.tap('#mount'); else await page.keyboard.press('r');
  await wait(1100);
  let s = await state();
  check(s.screen === 'ride' && s.ridden && s.eye < 16, `${label}: on its back from the title screen, eye ${s.eye.toFixed(1)} m from the middle of the whale`);
  await shot('cloud');
  await wait(2200);
  await shot('town');
  const cdp = touch ? await context.newCDPSession(page) : null;
  const finger = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  if (!touch) {
    await page.keyboard.down('d');
    await wait(4000);
    let v = await state();
    check(v.yaw - s.yaw > 0.35 && v.roll > 0.2, `desk: D banks and turns right: ${((v.yaw - s.yaw) * 57.3).toFixed(0)} deg, rolled ${(v.roll * 57.3).toFixed(0)} deg`);
    await shot('bank');
    await page.keyboard.up('d');
    await page.keyboard.down('s');
    await page.keyboard.down('Shift');
    await wait(3500);
    v = await state();
    check(v.speed > 20 && v.pitch > 0.2 && v.fov > 84, `desk: S and shift: climbing ${(v.pitch * 57.3).toFixed(0)} deg at ${v.speed.toFixed(0)} m/s, field of view ${v.fov.toFixed(0)}`);
    await shot('surge');
    await page.keyboard.up('s');
    await page.keyboard.up('Shift');
    const f = await rate();
    console.log(`[desk] riding: ${f.ms.toFixed(1)} ms per frame, worst ${f.worst.toFixed(0)} ms, canvas ${f.size}`);
    await page.keyboard.down('Space');
    await wait(5500);
    v = await state();
    check(v.speed < 13, `desk: space glides: ${v.speed.toFixed(0)} m/s`);
    await page.keyboard.up('Space');
    await page.mouse.click(640, 300);
    await wait(600);
    s = await state();
    check(s.lock, 'desk: a click locks the mouse');
    await page.mouse.move(340, 300, { steps: 12 });
    await wait(3500);
    v = await state();
    check(v.yaw - s.yaw < -0.2, `desk: mouse left turns left: ${((v.yaw - s.yaw) * 57.3).toFixed(0)} deg`);
    await page.keyboard.press('Escape');
    await wait(500);
  } else {
    await finger('touchStart', [{ x: 150, y: 420 }]);
    for (let i = 1; i <= 8; i++) await finger('touchMove', [{ x: 150 + i * 9, y: 420 }]);
    await wait(4000);
    const v = await state();
    check(v.yaw - s.yaw > 0.3, `phone: dragging right turns right: ${((v.yaw - s.yaw) * 57.3).toFixed(0)} deg`);
    await shot('bank');
    await finger('touchEnd', []);
    const b = await page.locator('#surge').boundingBox();
    await finger('touchStart', [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }]);
    await wait(3500);
    const w = await state();
    check(w.speed > 19, `phone: holding the button surges: ${w.speed.toFixed(0)} m/s`);
    await shot('surge');
    await finger('touchEnd', []);
  }
  if (touch) await page.tap('#chase'); else await page.keyboard.press('c');
  await wait(2400);
  s = await state();
  check(s.eye > 30, `${label}: view from behind, ${s.eye.toFixed(0)} m from the middle of the whale`);
  await shot('behind');
  if (touch) await page.tap('#chase'); else await page.keyboard.press('c');
  await wait(2200);
  s = await state();
  check(s.eye < 16, `${label}: and back in the saddle, ${s.eye.toFixed(0)} m`);
  if (touch) await page.tap('#off'); else await page.keyboard.press('r');
  // the camera must not jump, nor the whale run into it
  const track = await page.evaluate(() => new Promise((done) => {
    const out = [], c = window.__sw.camera.position;
    let last = c.clone(), k = 0, before = performance.now();
    const tick = (now) => { out.push([c.distanceTo(last) / Math.max(0.001, (now - before) / 1000), Math.min(...window.__sw.world.whale.pose.nodes.map((q) => q.pos.distanceTo(c)))]); last = c.clone(); before = now; if (++k < 240) requestAnimationFrame(tick); else done(out.slice(2)); };
    requestAnimationFrame(tick);
  }));
  s = await state();
  check(s.screen === 'free' && !s.ridden && !s.film, `${label}: off its back and flying, ${s.eye.toFixed(0)} m from it`);
  check(Math.max(...track.map((q) => q[0])) < 60 && Math.min(...track.map((q) => q[1])) > 3.2, `${label}: getting off is smooth: fastest ${Math.max(...track.map((q) => q[0])).toFixed(0)} m/s, nearest to the spine ${Math.min(...track.map((q) => q[1])).toFixed(1)} m`);
  await shot('off');
  if (touch) await page.tap('#whale'); else await page.click('#whale');
  await wait(5000);
  s = await state();
  check(s.eye < 62, `${label}: fly next to it after the ride, ${s.eye.toFixed(0)} m`);
  await shot('beside');
  if (touch) await page.tap('#toback'); else await page.keyboard.press('r');
  await wait(2200);
  s = await state();
  check(s.ridden && s.eye < 16, `${label}: back on it from free flight, ${s.eye.toFixed(1)} m`);
  if (touch) await page.tap('#ridefilm'); else { await page.mouse.move(300, 300); await page.click('#ridefilm'); }
  await wait(1500);
  s = await state();
  check(s.film && s.screen === 'film' && s.t < 3, `${label}: the film starts over with the whale on its own path, t=${s.t.toFixed(1)}`);
  if (!touch) {
    await page.keyboard.press('r');
    await wait(2000);
    s = await state();
    check(s.ridden && s.eye < 16 && s.t > 2, `desk: R in the film gets on where the whale is, t=${s.t.toFixed(1)}`);
    await shot('from-film');
    await page.keyboard.press('f');
    await wait(5200);
    s = await state();
    check(s.screen === 'free' && s.eye > 14 && s.eye < 62, `desk: F gets off and flies beside it, ${s.eye.toFixed(0)} m`);
  }
  check(errors.length === 0, `${label}: no page or GPU errors (${errors.length})${errors.length ? `\n${[...new Set(errors)].slice(0, 3).join('\n').slice(0, 2000)}` : ''}`);
  await context.close();
}

if (both || has('visit')) {
  await visit('desk', await browser.newContext({ viewport: { width: 1280, height: 720 } }));
  await visit('phone', await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  }));
}
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
await bye(failed ? 1 : 0);
