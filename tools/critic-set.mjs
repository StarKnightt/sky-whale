// Everything a critic needs to judge a build, in one folder: each planned camera next to the closest reference
// photos, zoomed cloud crops, the whale from all sides, and one whole swimming stroke.
//   node tools/critic-set.mjs 1        -> .shots/critic1/
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build } from 'vite';
import { serve, launch, assertGPU, watchPage, bye } from './lib/browser.mjs';
import { SHOTS } from '../src/film/shots.js';

const out = path.resolve('.shots', `critic${process.argv[2] || 1}`);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
await build({ logLevel: 'error' });
const base = await serve(path.resolve('dist'));
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const errors = watchPage(page);
await page.goto(`${base}/?hud=0&q=high&t=0`);
await assertGPU(page);
await page.waitForFunction(() => window.__sw?.ready || window.__swError, null, { timeout: 180000 });

const save = async (name) => { await page.screenshot({ path: path.join(out, `${name}.png`) }); return path.join(out, `${name}.png`); };
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const stack = (files, cols, w, h, file) => {
  const inputs = files.flatMap((f) => ['-i', f]);
  const cells = files.map((_, i) => `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[v${i}]`).join(';');
  const layout = files.map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`).join('|');
  ff(...inputs, '-filter_complex', `${cells};${files.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${files.length}:layout=${layout}:fill=black`, '-frames:v', '1', '-q:v', '2', file);
};
const ref = (dir) => fs.readdirSync(path.join('refs', dir)).map((f) => path.join('refs', dir, f));
const PAIRS = {
  opening: ['beams', 'clouds'], emerging: ['clouds', 'whalebelly'], alongside: ['whaleside', 'hero'], eye: ['whaleskin', 'town'],
  under: ['whalebelly', 'street'], street: ['street', 'whalebelly'], beach: ['beach', 'fluke'], harbour: ['harbour', 'whaleskin'],
  back: ['harbour', 'sea'], sunpath: ['sea', 'whaleskin'], fluke: ['fluke', 'whaleside'], climb: ['fluke', 'clouds'], dive: ['clouds', 'beams'], ending: ['hero', 'clouds'],
};

let n = 0;
const made = {};
for (const [name, t] of Object.entries(SHOTS)) {
  await page.evaluate((t) => window.__sw.frame(t), t);
  const file = made[name] = await save(`${String(++n).padStart(2, '0')}-${name}`);
  const photos = PAIRS[name].flatMap((d) => ref(d).slice(0, 2)).slice(0, 3);
  stack([file, ...photos], 2, 960, 540, path.join(out, `pair-${name}.jpg`));
}
for (const [name, x, y] of [['opening', 300, 60], ['opening', 1050, 0], ['climb', 1250, 250], ['dive', 900, 250], ['ending', 250, 20], ['ending', 1150, 120]]) {
  ff('-i', made[name], '-vf', `crop=640:360:${x}:${y},scale=1920:1080:flags=neighbor`, path.join(out, `zoom-${name}-${x}.png`));
}
// the whale from a camera carried along: [along (ahead +), up, right, look ahead], metres from its middle
const ride = (t, o, fov) => page.evaluate(([t, o, fov]) => {
  const p = window.__sw.poseAt(t).nodes, m = p[18].pos, a = p[4].pos, b = p[34].pos;
  const l = Math.hypot(a.x - b.x, a.z - b.z), fx = (a.x - b.x) / l, fz = (a.z - b.z) / l;
  const at = (f, u, r) => [m.x + fx * f - fz * r, m.y + u, m.z + fz * f + fx * r];
  return window.__sw.frame(t, { cam: [...at(o[0], o[1], o[2]), ...at(o[3], o[4] ?? 0, 0), fov], shutter: 0 });
}, [t, o, fov]);
const VIEWS = { 'sunny-side': [2, 1, 46, 0], 'front': [38, 1, 17, 6], 'above': [-4, 44, 12, 0], 'behind': [-42, 7, 14, -4], 'below': [12, -26, 14, 4], 'head': [24, 0, 15, 12], 'flipper': [12, -3, 23, 6, -4], 'flukes': [-34, 8, 9, -17, 1] };
for (const [name, v] of Object.entries(VIEWS)) { await ride(24, v, 48); await save(`whale-${name}`); }
for (const [name, v] of [['side', [0, 0, 50, 0]], ['behind', [-46, 8, 16, -6]]]) {
  const strip = [];
  for (let i = 0; i < 9; i++) { await ride(29 + i * 0.8, v, 46); strip.push(await save(`stroke-${name}-${i}`)); }
  stack(strip, 3, 960, 540, path.join(out, `stroke-${name}.jpg`));
  for (const f of strip) fs.rmSync(f);
}
console.log(fs.readdirSync(out).join('\n'));
if (errors.length) await bye(1, errors.slice(0, 3).join('\n'));
await bye(0);
