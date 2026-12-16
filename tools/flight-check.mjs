// Flies the film path through a height map of the finished world: does the camera ever touch anything, how close
// does it come to the whale, how fast does it move and turn, and does anything that flies come near the lens.
//   node tools/flight-check.mjs [--nobuild] [--map]   --map writes .shots/map.png with the path drawn on it
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { serve, launch, assertGPU, watchPage, bye } from './lib/browser.mjs';

if (!process.argv.includes('--nobuild')) await build({ logLevel: 'error' });
const base = await serve(path.resolve('dist'));
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = watchPage(page);
await page.goto(`${base}/?hud=0&t=0`);
await assertGPU(page);
await page.waitForFunction(() => window.__sw?.ready || window.__swError, null, { timeout: 180000 });
const r = await page.evaluate(async (wantMap) => {
  const s = window.__sw, h = s.world.heights;
  const W = h.size, H = Math.round((h.size * 560) / 720);
  const px = await s.renderer.readRenderTargetPixelsAsync(h.rt, 0, 0, W, H);
  const row = px.length / H; // rows come back padded
  const f = (v) => s.THREE.DataUtils.fromHalfFloat(v);
  const at = (x, z) => {
    const i = Math.round(((x + 360) / 720) * W - 0.5), j = Math.round(((z + 300) / 560) * H - 0.5);
    return i < 0 || j < 0 || i >= W || j >= H ? 0 : f(px[j * row + i * 4]);
  };
  const out = [];
  let last = null;
  for (let t = 0; t <= s.length; t += 0.1) {
    const c = s.cameraAt(t), dir = c.look.clone().sub(c.pos).normalize();
    // highest thing within 1.6 m sideways, and the nearest solid column in any direction at this height
    let side = 99;
    for (let a = 0; a < 16; a++) for (let d = 0.5; d < 12; d += 0.5) {
      const x = c.pos.x + Math.cos((a / 16) * 6.283) * d, z = c.pos.z + Math.sin((a / 16) * 6.283) * d;
      if (at(x, z) > c.pos.y && d < side) side = d;
    }
    const pose = s.poseAt(t);
    let whale = 1e9;
    for (let i = 0; i < pose.nodes.length; i++) whale = Math.min(whale, pose.nodes[i].pos.distanceTo(c.pos));
    for (let k = 0; k < 2; k++) for (let a = 0; a <= 1; a += 0.2) whale = Math.min(whale, s.finPointWorld(pose, k, a).distanceTo(c.pos));
    // and the whale itself over the roofs
    let under = 99;
    for (const n of pose.nodes) for (let k = -3; k <= 3; k += 3) under = Math.min(under, n.pos.y - at(n.pos.x, n.pos.z + k));
    for (let k = 0; k < 2; k++) for (let a = 0.2; a <= 1; a += 0.2) { const p = s.finPointWorld(pose, k, a); under = Math.min(under, p.y - at(p.x, p.z) + 3); }
    const e = { t: +t.toFixed(1), under, x: c.pos.x, y: c.pos.y, z: c.pos.z, ground: at(c.pos.x, c.pos.z), side, whale,
      speed: last ? c.pos.distanceTo(last.pos) / 0.1 : 0, turn: last ? (Math.acos(Math.min(1, dir.dot(last.dir))) * 180) / Math.PI / 0.1 : 0 };
    e.flyer = s.world.nearestFlyer ? s.world.nearestFlyer(t, c.pos) : null;
    out.push(e);
    last = { pos: c.pos, dir };
  }
  let map = null;
  if (wantMap) { map = []; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) map.push(Math.max(0, Math.min(255, Math.round(f(px[j * row + i * 4]) * 2.4)))); }
  return { out, map, W, H };
}, process.argv.includes('--map'));
const o = r.out;
const worst = (k, best) => o.slice(1).reduce((a, b) => (best(b[k], a[k]) ? b : a));
const say = (label, e, v) => console.log(`${label}: ${v} at t=${e.t} (${e.x.toFixed(0)}, ${e.y.toFixed(0)}, ${e.z.toFixed(0)})`);
for (const e of o) e.clear = e.y - e.ground;
const low = worst('clear', (a, b) => a < b), side = worst('side', (a, b) => a < b), wh = worst('whale', (a, b) => a < b);
say('lowest over anything', low, low.clear.toFixed(1) + ' m');
say('nearest wall at camera height', side, side.side + ' m');
say('nearest to the whale', wh, wh.whale.toFixed(1) + ' m');
const un = worst('under', (a, b) => a < b);
console.log(`whale lowest over the roofs: ${un.under.toFixed(1)} m at t=${un.t}`);
const sp = worst('speed', (a, b) => a > b), tu = worst('turn', (a, b) => a > b);
say('fastest', sp, sp.speed.toFixed(1) + ' m/s');
say('fastest turn', tu, tu.turn.toFixed(1) + ' deg/s');
const fly = o.filter((e) => e.flyer);
if (fly.length) { const n = fly.reduce((a, b) => (b.flyer.dist < a.flyer.dist ? b : a)); say('nearest flyer', n, `${n.flyer.dist.toFixed(1)} m (${n.flyer.kind})`); }
fs.mkdirSync('.shots', { recursive: true });
fs.writeFileSync('.shots/flight.json', JSON.stringify(o));
if (r.map) {
  fs.writeFileSync('.shots/map.gray', Buffer.from(r.map));
  console.log('map', r.W, r.H);
}
const bad = errors.length > 0 || low.clear < 1.2 || side.side < 1.2 || wh.whale < 5 || (fly.length && fly.some((e) => e.flyer.dist < 6));
console.log(bad ? 'FAIL' : 'PASS');
await bye(bad ? 1 : 0);
