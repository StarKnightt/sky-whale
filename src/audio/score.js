// What is heard and when: the film's soundtrack, laid out against the same clock, camera and whale as the picture,
// and the same ears for free flight.
import * as THREE from 'three/webgpu';
import { Soundscape } from './soundscape.js';
import { cameraAt, FILM_LENGTH } from '../film/camera.js';
import { pathAt, travel } from '../whale/swim.js';
import { LENGTH } from '../whale/anatomy.js';
import { TOWER } from '../world/town.js';
import { shoreZ, groundHeight, BREAKWATER } from '../world/land.js';
import { clamp, smoothstep, noise2, rng } from '../core/math.js';

const BELL = new THREE.Vector3(TOWER.x, TOWER.y + 22, TOWER.z);
const right = new THREE.Vector3(), to = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

/** Loudness (by distance) and left-right position of a sound at p heard from a camera pose. */
export function hear(pose, p, reach) {
  right.subVectors(pose.look, pose.pos).cross(up).normalize();
  to.copy(p).sub(pose.pos);
  const d = to.length();
  return { near: Math.pow(clamp(1 - d / reach), 2), pan: d > 0.1 ? right.dot(to) / d : 0 };
}

const heart = new THREE.Vector3();
/** The whale's chest, where its voice comes from. */
const chest = (t) => pathAt(travel(t) - 0.25 * LENGTH, heart);

/** What surrounds a listener at `pose` moving at `speed` m/s, at film time t. */
export function listen(pose, speed, t) {
  const p = pose.pos;
  const over = p.y - Math.max(0, groundHeight(p.x, p.z));
  // how much town there is around, and how near its streets
  const town = smoothstep(150, 60, Math.abs(p.x + 25)) * smoothstep(75, 20, p.z) * smoothstep(-160, -60, p.z);
  const shore = clamp(1 - Math.max(0, shoreZ(p.x) - p.z) / 120);
  const w = hear(pose, chest(t), 95);
  return {
    speed: clamp(speed / 26),
    gust: noise2(t * 0.7, 4.2),
    sea: (0.22 + 0.78 * clamp(1 - p.y / 110)) * (0.3 + 0.7 * shore),
    town: town * clamp(1.15 - over / 95),
    whale: w.near,
    whalePan: w.pan,
  };
}

// when it sings in the film, how long, how loud, and which phrase: 0 low call, 1 rising moan, 2 falling moan
const SONG = [
  [0.5, 4.6, 0.85, 0], [6.3, 3.4, 0.7, 1], [11.4, 5.4, 1, 0], [17.8, 3.2, 0.6, 2], [22.6, 4.2, 0.7, 1], [28.2, 5.4, 0.85, 0],
  [34.8, 3.6, 0.65, 2], [39.6, 4.4, 0.8, 1], [45.6, 6.2, 1, 0], [53.2, 4.2, 0.45, 2],
];

function schedule(s) {
  const rand = rng(4711);
  const at = (t) => cameraAt(t);

  // the continuous bed, steered ten times a second
  for (let t = 0; t < FILM_LENGTH; t += 0.1) {
    const speed = at(t + 0.15).pos.distanceTo(at(Math.max(0, t - 0.15)).pos) / 0.3;
    const st = listen(at(t), speed, t);
    // the town draws breath when it passes over
    st.town *= 0.75 + 0.7 * smoothstep(3, 5, t) - 0.5 * smoothstep(10, 12.5, t) * smoothstep(17, 14.5, t);
    s.set(st, t);
  }

  for (const [t, long, loud, kind] of SONG) {
    const h = hear(at(t + long * 0.4), chest(t + long * 0.4), 320);
    s.song(t, long, loud * (0.35 + 0.65 * h.near), h.pan * 0.6, kind);
  }

  // the bell strikes as it comes out of the cloud, and the pigeons go up
  for (let i = 0; i < 7; i++) {
    const t = 1.15 + i * 2.15, h = hear(at(t), BELL, 210);
    s.bell(t, 0.03 + h.near * 0.2, h.pan * 0.7);
  }
  for (const t of [33.2, 35.4, 37.6, 54.2, 56.4]) { const h = hear(at(t), BELL, 420); s.bell(t, 0.02 + h.near * 0.07, h.pan * 0.6); }
  s.wings(2.5, 2.6, 0.22, 0.5);

  // waves on the beach and on the breakwater
  for (const [x, period, first, power] of [[150, 6.1, 1.1, 1], [210, 5.3, 3.2, 1], [280, 6.7, 0.4, 0.8]]) {
    for (let t = first; t < FILM_LENGTH; t += period * (0.9 + rand() * 0.2)) {
      const h = hear(at(t), new THREE.Vector3(x, 1, shoreZ(x)), 190);
      s.crash(t, h.near * power * 0.95, h.pan, 1.5);
    }
  }
  for (let t = 0.8; t < FILM_LENGTH; t += 1.3 + rand() * 1.8) {
    const q = BREAKWATER[(rand() * BREAKWATER.length) | 0], h = hear(at(t), new THREE.Vector3(q[0], 2, q[1]), 130);
    s.crash(t, h.near * 0.8, h.pan, 1);
  }
  // gulls, near and far
  for (let t = 0.7; t < FILM_LENGTH - 1; t += 0.9 + rand() * 2.4) s.gull(t, 0.024 + rand() * rand() * 0.1, rand() * 1.8 - 0.9, 0.82 + rand() * 0.45);
  // a fishing boat coming in under us
  s.engine(21.5, 8, 0.13, 0.4);
  // that much animal pushes air: a slow rush with each near pass and each stroke close by
  for (const [t, loud, pan, long, bright] of [[4.2, 0.16, -0.3, 2.6, 500], [8.2, 0.2, -0.4, 3, 520], [11.2, 0.34, 0, 3.6, 620], [18.2, 0.26, 0.1, 2.6, 560], [33.6, 0.26, 0, 2.8, 520], [49.8, 0.3, -0.1, 3.4, 460]]) s.whoosh(t, loud, pan, long, bright);

  s.master.gain.setValueAtTime(0, 0);
  s.master.gain.linearRampToValueAtTime(0.9, 0.25);
  s.master.gain.setValueAtTime(0.9, FILM_LENGTH - 1.2);
  s.master.gain.linearRampToValueAtTime(0, FILM_LENGTH - 0.02);
}

let track = null;

/** The whole soundtrack as one buffer. The same call serves the page and the recorder. */
export function renderSoundtrack(sampleRate = 44100) {
  track ??= (async () => {
    const ctx = new OfflineAudioContext(2, Math.ceil(FILM_LENGTH * sampleRate), sampleRate);
    schedule(new Soundscape(ctx));
    const buf = await ctx.startRendering();
    // levelled a little at a time: the film may already be playing, and one long pass would hold up a frame
    const sides = [buf.getChannelData(0), buf.getChannelData(1)], STRIDE = 1 << 18;
    const inSteps = async (fn) => {
      for (const d of sides) for (let a = 0; a < d.length; a += STRIDE) {
        fn(d, a, Math.min(d.length, a + STRIDE));
        await new Promise((r) => setTimeout(r));
      }
    };
    let peak = 0;
    await inSteps((d, a, b) => { for (let i = a; i < b; i++) peak = Math.max(peak, Math.abs(d[i])); });
    const k = 0.89 / Math.max(peak, 0.2);
    await inSteps((d, a, b) => { for (let i = a; i < b; i++) d[i] *= k; });
    console.log(`[audio] soundtrack ${buf.duration.toFixed(1)} s, peak before level ${peak.toFixed(2)}`);
    return buf;
  })();
  return track;
}

/** 16-bit WAV bytes of an AudioBuffer, for the recorder. */
export function toWav(buf) {
  const n = buf.length, ch = buf.numberOfChannels;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const text = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  out.setUint32(4, 36 + n * ch * 2, true);
  text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, ch, true);
  out.setUint32(24, buf.sampleRate, true);
  out.setUint32(28, buf.sampleRate * ch * 2, true);
  out.setUint16(32, ch * 2, true);
  out.setUint16(34, 16, true);
  text(36, 'data');
  out.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++, o += 2) out.setInt16(o, clamp(data[c][i], -1, 1) * 32767, true);
  }
  return new Uint8Array(out.buffer);
}

/** Free flight: call `update` every frame with the pose you are flying and the world's time. */
export function liveEars(ctx, output) {
  const s = new Soundscape(ctx, output);
  const last = new THREE.Vector3(), surf = new THREE.Vector3();
  let primed = false, speed = 0;
  const next = { set: 0, gull: 0, crash: 0, song: ctx.currentTime + 2.5, bell: ctx.currentTime + 14 };
  return {
    sound: s,
    update(pose, t, dt) {
      const now = ctx.currentTime;
      if (primed && dt > 0) speed += (Math.min(60, pose.pos.distanceTo(last) / dt) - speed) * Math.min(1, dt * 4);
      last.copy(pose.pos);
      primed = true;
      const st = listen(pose, speed + 2, t);
      if (now >= next.set) { s.set(st, now, 0.2); next.set = now + 0.08; }
      if (now >= next.gull) {
        s.gull(now + 0.05, 0.024 + Math.random() * 0.07, Math.random() * 1.8 - 0.9, 0.85 + Math.random() * 0.35);
        next.gull = now + 1.3 + Math.random() * 3.6;
      }
      if (now >= next.crash) {
        const x = clamp(pose.pos.x, 120, 300);
        const h = hear(pose, surf.set(x, 1, shoreZ(x)), 170);
        s.crash(now + 0.05, 0.02 * st.sea + h.near * 0.6, h.pan, 1.5);
        next.crash = now + 2.6 + Math.random() * 2.8;
      }
      if (now >= next.song) {
        const long = 3.4 + Math.random() * 2.6, h = hear(pose, chest(t), 420);
        s.song(now + 0.05, long, 0.3 + 0.7 * h.near, h.pan * 0.6, (Math.random() * 3) | 0);
        next.song = now + long + 3 + Math.random() * 7;
      }
      if (now >= next.bell) {
        const h = hear(pose, BELL, 320), n = 2 + ((Math.random() * 4) | 0);
        for (let i = 0; i < n; i++) s.bell(now + 0.1 + i * 2.15, 0.02 + h.near * 0.17, h.pan * 0.7);
        next.bell = now + 45 + Math.random() * 30;
      }
    },
  };
}
