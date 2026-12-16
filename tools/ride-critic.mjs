// Everything a critic needs to judge riding the whale, in one folder, all at the quality a visitor gets:
//   clip-*.jpg     the scripted ride, full size        behind-*.jpg  the same moments from behind
//   live.mp4       the live page steered with keys and mouse, with its sound; live-*.jpg: four frames a second of it
//   bank.jpg, stroke.jpg   close steps through one turn and one beat of the tail
//   node tools/ride-critic.mjs 1        -> .shots/ride-critic1/
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build } from 'vite';
import { serve, launch, assertGPU, watchPage, bye } from './lib/browser.mjs';

const out = path.resolve('.shots', `ride-critic${process.argv[2] || 1}`);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
await build({ logLevel: 'error' });
let film = null;
const base = await serve(path.resolve('dist'), {
  '/film': (req, res) => { const b = []; req.on('data', (c) => b.push(c)); req.on('end', () => { film = Buffer.concat(b); res.writeHead(200); res.end('ok'); }); },
});
const browser = await launch();
const at = (name) => path.join(out, name);
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const sheet = (glob, cols, rows, w, file) => ff('-framerate', '1', '-i', glob, '-vf', `scale=${w}:-2,tile=${cols}x${rows}:padding=4`, '-q:v', '2', file);

// the scripted ride
{
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }), errors = watchPage(page);
  await page.goto(`${base}/?hud=0&q=high&clip=ride&t=0`);
  await assertGPU(page);
  await page.waitForFunction(() => window.__sw?.ready || window.__swError, null, { timeout: 180000 });
  for (const f of fs.readdirSync('.shots')) if (/^ridden-.*-\d-.*\.png$/.test(f)) fs.copyFileSync(path.join('.shots', f), at(f)); // the buttons and hints, from ride-check
  const take = async (t, name, o = {}) => { await page.evaluate(([t, o]) => window.__sw.frame(t, o), [t, o]); await page.screenshot({ path: at(name), ...(name.endsWith('jpg') ? { type: 'jpeg', quality: 95 } : {}) }); };
  for (const t of [0.6, 2.4, 3.6, 6.2, 8.5, 11, 14, 16.6, 19, 21.5, 24, 26.5, 28.2, 29.6]) await take(t, `clip-${t.toFixed(1).padStart(4, '0')}s.jpg`);
  for (const t of [3.6, 9, 16.5, 23]) await take(t, `behind-${t.toFixed(1).padStart(4, '0')}s.jpg`, { mix: 1 });
  for (let i = 0; i < 12; i++) await take(7 + i * 0.35, `tmp-bank-${String(i).padStart(2, '0')}.png`);
  sheet(at('tmp-bank-%02d.png'), 4, 3, 860, at('bank.jpg'));
  for (let i = 0; i < 12; i++) await take(21 + i * 0.2, `tmp-stroke-${String(i).padStart(2, '0')}.png`, { mix: 1 });
  sheet(at('tmp-stroke-%02d.png'), 4, 3, 860, at('stroke-from-behind.jpg'));
  if (errors.length) await bye(1, errors[0]);
  await page.close();
}

// the live page, steered
{
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }), errors = watchPage(page);
  // the page's own sound, tapped on its way to the speakers
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to === this.context.destination && this.context instanceof AudioContext) { const d = (window.__tap ??= this.context.createMediaStreamDestination()); connect.call(this, d); }
      return connect.call(this, to, ...rest);
    };
  });
  await page.goto(`${base}/?nostar`);
  await assertGPU(page);
  await page.waitForSelector('#start:not([hidden])', { timeout: 180000 });
  await page.waitForTimeout(1500);
  await page.click('#mount');
  await page.evaluate(() => {
    const s = document.getElementById('view').captureStream(60);
    for (const a of window.__tap?.stream.getAudioTracks() ?? []) s.addTrack(a);
    const type = ['video/mp4;codecs=avc3.640033,mp4a.40.2', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm'].find((x) => MediaRecorder.isTypeSupported(x));
    const bits = [], r = new MediaRecorder(s, { mimeType: type, videoBitsPerSecond: 40e6, audioBitsPerSecond: 192e3 });
    r.ondataavailable = (e) => bits.push(e.data);
    window.__stop = () => new Promise((done) => { r.onstop = async () => { await fetch('/film', { method: 'POST', body: new Blob(bits) }); done(type); }; r.stop(); });
    r.start(500);
  });
  const key = async (k, ms) => { const ks = k.split('+'); for (const q of ks) await page.keyboard.down(q); await page.waitForTimeout(ms); for (const q of ks) await page.keyboard.up(q); };
  const rest = (ms) => page.waitForTimeout(ms);
  await rest(3500); // out of the cloud
  await key('w', 1800); await key('d', 2200); await rest(800);
  await key('a', 4200); await key('Shift', 2500); await key('Shift+a', 2600);
  await key('c', 60); await rest(3000); await key('a', 2500); await key('c', 60); await rest(1500);
  await key('s+Shift', 3500); await key('a+s', 4500); await key('Shift', 3500); await key('Space', 3500);
  const type = await page.evaluate(() => window.__stop());
  if (errors.length) await bye(1, errors[0]);
  const raw = at(type.includes('mp4') ? 'tmp-live-raw.mp4' : 'tmp-live-raw.webm');
  fs.writeFileSync(raw, film);
  ff('-i', raw, '-r', '60', '-vf', 'scale=1920:1080', '-c:v', 'h264_nvenc', '-preset', 'p6', '-rc', 'vbr', '-b:v', '24M', '-maxrate', '40M', '-bufsize', '60M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', at('live.mp4'));
  ff('-i', at('live.mp4'), '-vf', 'fps=4,scale=640:-2,tile=4x6:padding=4', '-q:v', '2', at('live-%02d.jpg'));
  console.log('live', type, execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,avg_frame_rate,duration', '-of', 'csv=p=0', at('live.mp4')], { encoding: 'utf8' }).trim().replaceAll(/\s+/g, ' | '));
}
for (const f of fs.readdirSync(out)) if (f.startsWith('tmp-')) fs.rmSync(at(f));
console.log(fs.readdirSync(out).join('  '));
await bye(0);
