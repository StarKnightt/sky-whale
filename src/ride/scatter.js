// Gulls and a ridden whale. Every bird in the sky keeps to its own path until forty metres of animal come at it; then
// it beats off to the side and drifts back once the whale has gone by. A few flocks are put in its way on purpose.
import * as THREE from 'three/webgpu';
import { Memory } from './memory.js';
import { TOWER } from '../world/town.js';
import { LAP } from '../whale/swim.js';
import { clamp, lerp, smoothstep, rng } from '../core/math.js';

const FLOCKS = 3, EACH = 11;
export const EXTRA = FLOCKS * EACH;
const DT = 1 / 30, ease = (tau) => 1 - Math.exp(-DT / tau);
const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const snout = V(), fwd = V(), side = V(), top = V(), rel = V(), axis = V(), away = V(), want = V();

// per bird: offset or place (3), speed (3), fright, extra wing beats
const F = 8;

export class Scatter {
  constructor(birds, up) {
    this.birds = birds;
    this.up = up;
    this.startled = -1e6;
    this.alarm = { loud: 0, at: V() };
    this.memory = new Memory(DT, (ride) => this.start(ride), (ride, t) => this.step(ride, t));
    this.out = { off: V(), vel: V(), fright: 0, flaps: 0, size: 1, bank: 0 };
  }

  to(ride, t) { return this.memory.to(ride, t); }

  start(ride) {
    const n = this.birds.length + EXTRA;
    this.now = new Float32Array(n * F);
    this.was = new Float32Array(n * F);
    this.rand = rng(4242);
    // pigeons that are already in the air stay up until they have been round
    const lap = ((ride.began % LAP) + LAP) % LAP;
    this.startled = lap > this.up && lap < 76 && ride.from === 'film' ? ride.began - lap + this.up : -1e6;
    this.alarm.loud = 0;
    this.flocks = Array.from({ length: FLOCKS }, (_, i) => ({ i, next: ride.began + 5 + i * 9, born: -1e6, on: false, at: V(), drift: V(), seeds: [] }));
  }

  /** How a point is in the whale's way: 0 not at all, 1 badly. Sets `away`, the way out. */
  danger(p, bias) {
    rel.copy(p).sub(snout);
    const along = rel.dot(fwd);
    if (along > 40 || along < -50) return 0;
    if (along > 0) axis.copy(snout).addScaledVector(fwd, along).addScaledVector(side, 0.5 * this.bend * along * along);
    else this.ride.path(this.d + along, axis);
    rel.copy(p).sub(axis);
    const l = rel.length();
    if (l > 21) return 0;
    const a = rel.dot(side), b = rel.dot(top);
    // out to the sides, not straight up into the rider's face
    away.copy(side).multiplyScalar(a + bias * 5 * smoothstep(6, 1, Math.abs(a))).addScaledVector(top, b * 0.45 + 1.2);
    away.normalize();
    return smoothstep(21, 9, l) * smoothstep(40, 20, along) * smoothstep(-50, -38, along);
  }

  step(ride, t) {
    this.ride = ride;
    this.was.set(this.now);
    this.d = ride.travel(t);
    ride.path(this.d, snout);
    ride.tangent(this.d, fwd);
    side.crossVectors(fwd, UP).normalize();
    top.crossVectors(side, fwd);
    this.bend = ride.turning(t) / Math.max(6, ride.speed(t));
    const S = this.now;
    let loud = 0;
    if (snout.distanceTo(want.set(TOWER.x, TOWER.y + 18, TOWER.z)) < 46 && t - this.startled > 78) this.startled = t;

    const p = V(), v = V();
    for (let i = 0; i < this.birds.length; i++) {
      const o = i * F, b = this.birds[i];
      if (b.name === 'pigeon' && t - this.startled > 78) { S.fill(0, o, o + F); continue; }
      b.path(t, p);
      p.x += S[o]; p.y += S[o + 1]; p.z += S[o + 2];
      const k = this.danger(p, i % 2 ? 1 : -1);
      v.set(S[o + 3], S[o + 4], S[o + 5]);
      if (k > 0.01) v.lerp(want.copy(away).multiplyScalar(17 * k), ease(0.16));
      else {
        want.set(-S[o], -S[o + 1], -S[o + 2]);
        v.lerp(want.multiplyScalar(Math.min(0.35, 5 / Math.max(1, want.length()))), ease(0.8));
      }
      S[o] += v.x * DT; S[o + 1] += v.y * DT; S[o + 2] += v.z * DT;
      S[o + 3] = v.x; S[o + 4] = v.y; S[o + 5] = v.z;
      if (k > 0.3 && S[o + 6] < 0.3) { loud += 0.35; this.alarm.at.copy(p); }
      S[o + 6] += (k > 0.05 ? (1 - S[o + 6]) * ease(0.1) : -S[o + 6] * ease(1.6));
      S[o + 7] += S[o + 6] * 7 * DT;
    }

    for (const f of this.flocks) this.flock(f, ride, t, p, v);
    this.alarm.loud = Math.min(1, this.alarm.loud * Math.exp(-DT / 0.5) + loud);
  }

  /** Where the next flock waits: right in front, where the whale is going to be. */
  place(f, ride, t) {
    const r = this.rand;
    if (ride.meet) {
      const m = ride.meet[f.i];
      if (!m || t < m[0] - 8 || f.met) return false;
      f.met = true;
      const d = ride.travel(m[0]);
      ride.path(d, f.at);
      ride.tangent(d, axis);
      rel.crossVectors(axis, UP).normalize();
      f.at.addScaledVector(rel, m[1]);
      f.at.y += m[2];
    } else {
      if (!ride.ridden || t < f.next) return false;
      const far = 115 + r() * 50, speed = Math.max(10, ride.speed(t)), a = clamp(ride.turning(t) * (far / speed) * 0.5, -0.6, 0.6);
      f.at.copy(snout).addScaledVector(fwd, Math.cos(a) * far).addScaledVector(side, Math.sin(a) * far + (r() - 0.5) * 16);
      f.at.y = clamp(snout.y + fwd.y * far * 0.5 + (r() - 0.3) * 8, ride.air.floor(f.at.x, f.at.z, t) + 2, 230);
      if (ride.air.edge(f.at.x, f.at.z) > 1) { f.next = t + 3; return false; }
    }
    f.on = true;
    f.born = t;
    f.drift.set(r() - 0.5, 0, r() - 0.5).multiplyScalar(5);
    f.seeds = Array.from({ length: EACH }, () => [r() * 6.28, 3 + r() * 9, (r() - 0.5) * 7, (0.5 + r() * 0.35) * (r() < 0.75 ? 1 : -1), r() * 20, 0.95 + r() * 0.25]);
    f.fresh = true;
    return true;
  }

  flock(f, ride, t, p, v) {
    const S = this.now, base = (this.birds.length + f.i * EACH) * F;
    if (!f.on && !this.place(f, ride, t)) return;
    f.at.addScaledVector(f.drift, DT);
    let near = 1e9, scared = 0;
    for (let k = 0; k < EACH; k++) {
      const o = base + k * F, [a0, rr, h, spin, ph] = f.seeds[k], a = a0 + (t - f.born) * spin;
      want.set(f.at.x + Math.cos(a) * rr, f.at.y + h + Math.sin(t * 0.7 + a0), f.at.z + Math.sin(a) * rr);
      if (f.fresh) {
        S[o] = want.x; S[o + 1] = want.y; S[o + 2] = want.z;
        S[o + 3] = -Math.sin(a) * rr * spin; S[o + 4] = 0; S[o + 5] = Math.cos(a) * rr * spin;
        S[o + 6] = 0; S[o + 7] = ph;
        this.was.set(S.subarray(o, o + F), o);
      }
      p.set(S[o], S[o + 1], S[o + 2]);
      v.set(S[o + 3], S[o + 4], S[o + 5]);
      const bad = this.danger(p, k % 2 ? 1 : -1);
      if (bad > 0.01) v.lerp(away.multiplyScalar(19 * Math.max(0.35, bad)).addScaledVector(fwd, 4 * bad), ease(0.17));
      else if (S[o + 6] > 0.35) v.lerp(rel.copy(v).setY(v.y * 0.5 + 1).setLength(9), ease(0.8)); // still going
      else v.lerp(want.sub(p).multiplyScalar(0.9).add(rel.set(-Math.sin(a) * rr * spin, 0, Math.cos(a) * rr * spin)).clampLength(0, 11), ease(0.5));
      p.addScaledVector(v, DT);
      if (bad > 0.25 && S[o + 6] < 0.3) scared++;
      S[o] = p.x; S[o + 1] = p.y; S[o + 2] = p.z;
      S[o + 3] = v.x; S[o + 4] = v.y; S[o + 5] = v.z;
      S[o + 6] += bad > 0.02 ? (1 - S[o + 6]) * ease(0.09) : -S[o + 6] * ease(2.4);
      S[o + 7] += S[o + 6] * 8 * DT;
      near = Math.min(near, p.distanceTo(snout));
    }
    f.fresh = false;
    if (scared) { this.alarm.loud = Math.min(1, this.alarm.loud + scared * 0.22); this.alarm.at.copy(f.at); }
    if (near > 210 || (near > 120 && t - f.born > 16)) { f.on = false; f.next = t + 5 + this.rand() * 11; }
  }

  read(o, mix) {
    const a = this.was, b = this.now, out = this.out;
    out.off.set(lerp(a[o], b[o], mix), lerp(a[o + 1], b[o + 1], mix), lerp(a[o + 2], b[o + 2], mix));
    out.vel.set(lerp(a[o + 3], b[o + 3], mix), lerp(a[o + 4], b[o + 4], mix), lerp(a[o + 5], b[o + 5], mix));
    out.fright = lerp(a[o + 6], b[o + 6], mix);
    out.flaps = lerp(a[o + 7], b[o + 7], mix);
    return out;
  }

  /** How far bird i has been pushed off its path. */
  bird(i, mix) { return this.read(i * F, mix); }

  /** Gull k of the flocks in the way, or null while it is not there. */
  gull(k, mix) {
    const f = this.flocks[(k / EACH) | 0], j = k % EACH;
    if (!f.on) return null;
    const s = this.read((this.birds.length + k) * F, mix), t = this.memory.time;
    s.size = f.seeds[j][5] * smoothstep(0, 1.2, t - f.born);
    s.bank = clamp(f.seeds[j][3] * 0.6 * (1 - s.fright), -0.6, 0.6) + s.fright * 0.5 * Math.sin(f.seeds[j][4] + t * 3);
    return s;
  }
}
