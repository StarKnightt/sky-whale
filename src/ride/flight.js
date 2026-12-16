// Forty metres of animal, steered. The rider only says where they would like to go; the whale rolls into it, the turn
// builds behind the roll, and the body follows its own head round. It is worked out in small fixed steps that are all
// remembered, so a ride is a function of time like the film's whale is: the body, the trails, the gulls, the sound and
// the recorder can ask where it was at any moment, and the same commands always give the same ride.
import * as THREE from 'three/webgpu';
import { FILM } from '../whale/swim.js';
import { clamp, lerp, smoothstep, noise2 } from '../core/math.js';
import { RING, CEILING } from './airspace.js';

export const H = 1 / 120;
/** Metres per second: gliding, swimming, going all out. */
export const PACE = { glide: 8.5, swim: 16, surge: 28 };
const BANK = 0.56, TURN = 0.29, TIGHT = 1 / 47; // steepest bank, fastest turn (rad/s), tightest curve (1/m)
const STEEP = 0.6; // steepest climb or dive, radians
const F = { x: 0, y: 1, z: 2, d: 3, yaw: 4, pitch: 5, roll: 6, beat: 7, effort: 8, speed: 9, turn: 10, lookYaw: 11, lookPitch: 12, wet: 13, surge: 14, low: 15, kick: 16, haul: 17, side: 18 };
const WIDTH = 19, BEFORE = 12;

const ease = (tau) => 1 - Math.exp(-H / tau);
const turnTo = (a) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/** What the rider is asking for. side: -1 left, 1 right. rise: -1 down, 1 up. yaw, pitch: turns of the mouse since the last step. */
export const command = () => ({ side: 0, rise: 0, surge: 0, glide: 0, yaw: 0, pitch: 0, goal: null, pace: 0 });

export class Ride {
  /**
   * Takes the whale over at time t, exactly as `from` has it at time `at`. `keep`: how many seconds to remember.
   */
  constructor(air, t, { from = FILM, at = t, keep = 40 } = {}) {
    this.air = air;
    this.cap = Math.ceil((keep + BEFORE) / H);
    this.log = new Float64Array(this.cap * WIDTH);
    this.t0 = t - BEFORE;
    this.began = t;
    this.from = from === FILM ? 'film' : 'cloud';
    /** Somebody is on its back right now. */
    this.ridden = false;
    this.n = 0;
    // the seconds before it, so the body and its trails have a past
    const row = new Float64Array(WIDTH), p = new THREE.Vector3(), q = new THREE.Vector3();
    const look = (k) => {
      const u = at - BEFORE + k * H * 4, d = from.travel(u);
      from.path(d, p);
      from.tangent(d, q);
      return [p.x, p.y, p.z, d, Math.atan2(q.z, q.x), Math.asin(clamp(q.y, -1, 1)), from.roll(u), from.beat(u), from.effort(u), (from.travel(u + 0.05) - from.travel(u - 0.05)) / 0.1, 0, 0, 0, from.wet(u), 0, 0, 0, 0, 0];
    };
    const total = Math.round(BEFORE / H);
    let a = look(0), b = a;
    for (let k = 0; k <= total; k++) {
      if (k % 4 === 0) { a = b; b = look(k / 4 + 1); if (k === 0) a = look(0); b[F.yaw] = a[F.yaw] + turnTo(b[F.yaw] - a[F.yaw]); }
      for (let i = 0; i < WIDTH; i++) row[i] = lerp(a[i], b[i], (k % 4) / 4);
      this.push(row);
    }
    const s = this.now = Float64Array.from(row);
    this.rollV = (this.get(this.n - 1, F.roll) - this.get(this.n - 3, F.roll)) / (2 * H);
    this.pitchV = 0;
    s[F.turn] = (this.get(this.n - 1, F.yaw) - this.get(this.n - 13, F.yaw)) / (12 * H);
    this.pulse = (this.get(this.n - 1, F.beat) - this.get(this.n - 13, F.beat)) / (12 * H);
    this.aimYaw = s[F.yaw] + s[F.turn] * 0.8;
    this.aimPitch = s[F.pitch];
    this.keysYaw = this.keysPitch = true;
    this.gazeYaw = this.gazePitch = 0; // where the rider means to look
    this.reach = 0; // how far the flippers mean to come forward
    this.shy = 0; // which way round it goes when it meets the edge
    this.floorNow = 0;
  }

  push(row) {
    const o = (this.n % this.cap) * WIDTH;
    for (let i = 0; i < WIDTH; i++) this.log[o + i] = row[i];
    this.n++;
  }

  get(i, f) { return this.log[(((i % this.cap) + this.cap) % this.cap) * WIDTH + f]; }
  get first() { return Math.max(0, this.n - this.cap); }
  /** The last moment that has been worked out. */
  get end() { return this.t0 + (this.n - 1) * H; }

  // ---------------------------------------------------------------- one step
  step(c) {
    const s = this.now, t = this.end, air = this.air;
    const dirX = Math.cos(s[F.yaw]), dirZ = Math.sin(s[F.yaw]);

    // where the rider points
    if (c.goal) {
      const dx = c.goal.x - s[F.x], dy = c.goal.y - s[F.y], dz = c.goal.z - s[F.z];
      this.aimYaw = s[F.yaw] + turnTo(Math.atan2(dz, dx) - s[F.yaw]);
      this.aimPitch = Math.atan2(dy, Math.hypot(dx, dz));
    } else {
      if (c.yaw || c.pitch) {
        this.aimYaw += c.yaw;
        this.aimPitch += c.pitch;
        if (c.yaw) this.keysYaw = false;
        if (c.pitch) this.keysPitch = false;
      }
      if (c.side) {
        this.keysYaw = true;
        this.aimYaw += (s[F.yaw] + c.side * 1.15 - this.aimYaw) * ease(0.25);
      } else if (this.keysYaw) this.aimYaw += (s[F.yaw] + s[F.turn] * 0.7 - this.aimYaw) * ease(0.3);
      if (c.rise) {
        this.keysPitch = true;
        this.aimPitch += (c.rise * STEEP - this.aimPitch) * ease(0.55);
      } else if (this.keysPitch) this.aimPitch += (0 - this.aimPitch) * ease(1.4); // hands off, it levels out
    }
    this.aimYaw = clamp(this.aimYaw, s[F.yaw] - 1.35, s[F.yaw] + 1.35);
    this.aimPitch = clamp(this.aimPitch, -STEEP, STEEP);

    // the edge of the bay: the closer it comes, the more the whale follows its own mind and comes round
    const speed = s[F.speed];
    const out = Math.max(air.edge(s[F.x], s[F.z]), air.edge(s[F.x] + dirX * speed * 2.5, s[F.z] + dirZ * speed * 2.5), air.edge(s[F.x] + dirX * speed * 5, s[F.z] + dirZ * speed * 5));
    const home = turnTo(Math.atan2(RING.z - s[F.z], RING.x - s[F.x]) - s[F.yaw]);
    const away = smoothstep(0.35, 1.1, Math.abs(home)), mind = smoothstep(0.8, 1, out) * away;
    if (mind > 0.001) this.shy ||= Math.abs(home) > 2.6 && Math.abs(s[F.turn]) > 0.04 ? Math.sign(s[F.turn]) : Math.sign(home) || 1;
    else this.shy = 0;
    let wish = this.aimYaw - s[F.yaw];
    wish = lerp(wish, this.shy * 1.3, mind);
    // and it forgets being told to go out there
    this.aimYaw = lerp(this.aimYaw, s[F.yaw] + wish, mind * ease(0.5));

    // the bank comes first, the turn builds behind it
    const most = Math.min(TURN, speed * TIGHT);
    const want = clamp((wish - s[F.turn] * 0.75) * 0.8, -most, most);
    const sway = 0.035 * Math.sin(t * 0.43 + 1) + 0.02 * Math.sin(t * 0.97);
    const bank = (want / TURN) * BANK * lerp(0.75, 1, smoothstep(PACE.glide, PACE.swim, speed)) + sway;
    this.rollV += (3.4 * (bank - s[F.roll]) - 3.5 * this.rollV) * H;
    s[F.roll] += this.rollV * H;
    const turn = clamp(((s[F.roll] - sway) / BANK) * TURN, -most, most);
    s[F.turn] += (turn - s[F.turn]) * ease(0.4);
    s[F.yaw] += s[F.turn] * H;

    // up and down, never lower than there is room for: the less air is left underneath, the flatter it goes
    let low = -9, high = 9;
    const bend = s[F.turn];
    for (const ahead of [0.9, 1.8, 3, 4.6]) {
      const l = Math.max(8, speed * ahead), a = s[F.yaw] + bend * ahead * 0.5;
      const x = s[F.x] + Math.cos(a) * l, z = s[F.z] + Math.sin(a) * l;
      low = Math.max(low, Math.atan((air.floor(x, z, t + ahead) - s[F.y]) / l));
      high = Math.min(high, Math.atan((CEILING - s[F.y]) / l));
    }
    const under = air.floor(s[F.x], s[F.z], t);
    low = Math.max(low, Math.atan((under - s[F.y]) / Math.max(8, speed * 0.9)));
    this.floorNow = under;
    const aim = clamp(Math.max(Math.min(this.aimPitch, high), low), -STEEP, 0.75);
    const urgent = smoothstep(0, 0.35, low - s[F.pitch]);
    const rate = lerp(0.23, 0.6, urgent);
    const nod = clamp((aim - s[F.pitch] - this.pitchV * 0.5) * lerp(1.1, 2.2, urgent), -rate, rate);
    this.pitchV += (nod - this.pitchV) * ease(lerp(0.42, 0.22, urgent));
    s[F.pitch] += this.pitchV * H;
    // it does not keep pushing at the floor it has been eased off
    if (!c.goal && low > this.aimPitch) this.aimPitch += (Math.min(low, 0) - this.aimPitch) * ease(0.8);

    // speed comes slowly and goes more slowly; a dive helps, a climb costs
    const cruise = Math.min(c.pace || (c.surge ? PACE.surge : c.glide ? PACE.glide : PACE.swim), lerp(99, 17, mind)); // no charging at the edge
    const goalSpeed = clamp(cruise - Math.sin(s[F.pitch]) * 6.5, 7, 32);
    this.steady = this.steady ?? speed;
    this.steady += (goalSpeed - this.steady) * ease(goalSpeed > this.steady ? 1.7 : 2.8);
    const drive = c.pace ? smoothstep(17.5, 25, c.pace) : c.surge ? 1 : 0, rest = c.pace ? 0 : c.glide ? 1 : 0;
    s[F.surge] += (drive - s[F.surge]) * ease(0.55);
    const strength = lerp(0.86, 0.2, rest) + 0.5 * s[F.surge] + 0.08 * Math.sin(t * 0.31);
    s[F.effort] += (strength - s[F.effort]) * ease(0.9);
    const beats = (2 * Math.PI) / lerp(lerp(4.7, 8.5, rest), 2.7, s[F.surge]);
    this.pulse += (beats - this.pulse) * ease(0.8);
    s[F.beat] += this.pulse * H;
    // each stroke of the tail is a push you feel
    s[F.speed] = this.steady * (1 - 0.055 * s[F.effort] * Math.cos(2 * s[F.beat] + 0.6));

    const step = s[F.speed] * H, c2 = Math.cos(s[F.pitch]);
    s[F.x] += Math.cos(s[F.yaw]) * c2 * step;
    s[F.z] += Math.sin(s[F.yaw]) * c2 * step;
    s[F.y] += Math.sin(s[F.pitch]) * step;
    // the last resort, hardly ever needed: the air itself holds it up
    if (s[F.y] < under - 0.5) s[F.y] += (under - 0.5 - s[F.y]) * ease(0.9);
    s[F.d] += step;

    // what the rider's own head does: it looks where they want to go long before the whale gets there
    // and comes back to the middle once the turn is there
    this.gazeYaw += (0.28 * Math.tanh((wish * 0.36 - s[F.turn] * 1.15) / 0.28) - this.gazeYaw) * ease(0.28);
    this.gazePitch += (0.22 * Math.tanh((this.aimPitch - s[F.pitch]) * 0.42 / 0.22) - this.gazePitch) * ease(0.24);
    s[F.lookYaw] += (this.gazeYaw - s[F.lookYaw]) * ease(0.28);
    s[F.lookPitch] += (this.gazePitch - s[F.lookPitch]) * ease(0.24);
    s[F.kick] += (0.55 * s[F.surge] + 0.45 * smoothstep(PACE.swim + 2, PACE.surge - 1, s[F.speed]) - s[F.kick]) * ease(0.35);
    s[F.wet] += (smoothstep(-14, 2, air.cloud(s[F.x], s[F.y], s[F.z])) - s[F.wet]) * ease(0.25);
    s[F.low] = smoothstep(26, 4, s[F.y] - under);
    // ten metres of flipper: they come forward slowly, stay there as long as it leans, and take longer still to go back
    const lean = clamp((s[F.roll] - sway) / BANK, -1, 1), reach = smoothstep(0.2, 0.75, Math.abs(lean));
    this.reach += (reach - this.reach) * ease(reach > this.reach ? 0.8 : 3);
    s[F.haul] += (this.reach - s[F.haul]) * ease(0.9);
    s[F.side] += (lean - s[F.side]) * ease(1.3);
    this.push(s);
  }

  // ---------------------------------------------------------------- asking about it
  /** One number at time t; just past the last step it carries on in a straight line. */
  at(t, f) {
    const u = Math.max(this.first, (t - this.t0) / H), i = Math.min(this.n - 2, Math.floor(u)), a = this.get(i, f);
    return a + (this.get(i + 1, f) - a) * (u - i);
  }

  /** Where along the log the snout had come d metres, as a fractional index. */
  find(d) {
    let a = this.first, b = this.n - 1;
    if (d >= this.get(b, F.d) || d <= this.get(a, F.d)) return d <= this.get(a, F.d) ? a : b;
    while (b - a > 1) { const m = (a + b) >> 1; if (this.get(m, F.d) <= d) a = m; else b = m; }
    const p = this.get(a, F.d), q = this.get(b, F.d);
    return a + (q > p ? (d - p) / (q - p) : 0);
  }

  between(u, f) {
    const i = Math.min(this.n - 2, Math.floor(u)), a = this.get(i, f);
    return a + (this.get(i + 1, f) - a) * (u - i);
  }

  path = (d, out = new THREE.Vector3()) => {
    const u = this.find(d);
    out.set(this.between(u, F.x), this.between(u, F.y), this.between(u, F.z));
    const over = d - this.between(u, F.d);
    return Math.abs(over) > 1e-6 ? out.addScaledVector(this.along(u, ahead), over) : out;
  };

  tangent = (d, out = new THREE.Vector3()) => this.along(this.find(d), out);

  along(u, out) {
    const yaw = this.between(u, F.yaw), pitch = this.between(u, F.pitch), c = Math.cos(pitch);
    return out.set(Math.cos(yaw) * c, Math.sin(pitch), Math.sin(yaw) * c);
  }

  wake = 6.2;
  travel = (t) => this.at(t, F.d);
  beat = (t) => this.at(t, F.beat);
  effort = (t) => this.at(t, F.effort);
  roll = (t) => this.at(t, F.roll);
  wet = (t) => this.at(t, F.wet);
  speed(t) { return this.at(t, F.speed); }
  turning(t) { return this.at(t, F.turn); }
  heading(t) { return { yaw: this.at(t, F.yaw), pitch: this.at(t, F.pitch) }; }
  head(t) { return { yaw: this.at(t, F.lookYaw), pitch: this.at(t, F.lookPitch), kick: this.at(t, F.kick) }; }
  surge(t) { return this.at(t, F.surge); }
  low(t) { return this.at(t, F.low); }

  /** Flippers: wings that reach forward and up to haul it round a corner, and lie back along the body when it surges. */
  fins = (fins, t) => {
    const lean = this.at(t, F.side), haul = this.at(t, F.haul), low = this.at(t, F.low), beat = this.at(t, F.beat);
    const back = this.at(t, F.surge) * (1 - haul);
    for (const fin of fins) {
      const inner = lean * fin.side; // 1: the side it is turning to
      fin.droop = lerp(fin.droop * lerp(0.62, 0.3, low), -0.3 + 0.08 * inner + 0.06 * Math.sin(t * 0.9 + fin.side), haul);
      fin.sweep = lerp(fin.sweep * 0.75, -0.92 + 0.03 * inner + 0.09 * Math.sin(t * 0.7 + fin.side * 2), haul);
      fin.droop = lerp(fin.droop, 0.3 - 0.14 * low + 0.05 * Math.sin(beat - 0.4), back);
      fin.sweep = lerp(fin.sweep, 0.98 + 0.05 * Math.sin(beat + 1.1), back);
      fin.flex = lerp(fin.flex, -0.04 + 0.09 * Math.sin(beat - 1.2), haul * 0.8);
    }
  };
}
const ahead = new THREE.Vector3();

/** Steers along a curve by itself. `curve`: { path(d), tangent(d) } in metres; call for a goal every step. */
export class Follower {
  constructor(curve, d) { this.curve = curve; this.d = d; this.p = new THREE.Vector3(); this.f = new THREE.Vector3(); this.goal = new THREE.Vector3(); }

  next(ride, reach = 2.3) {
    const s = ride.now, speed = s[F.speed];
    this.curve.path(this.d, this.p);
    this.curve.tangent(this.d, this.f);
    const lead = (s[F.x] - this.p.x) * this.f.x + (s[F.y] - this.p.y) * this.f.y + (s[F.z] - this.p.z) * this.f.z;
    this.d += H * clamp(speed + lead * 1.2, 0, 60);
    return this.curve.path(this.d + speed * reach, this.goal);
  }
}

/** The place on the film's loop closest to a point, so a whale left alone can find its way back to it. */
export function nearestOnLoop(p, length) {
  let best = 1e9, at = 0;
  const q = new THREE.Vector3();
  for (let d = 0; d < length; d += 4) { const e = FILM.path(d, q).distanceToSquared(p); if (e < best) { best = e; at = d; } }
  return at;
}

/** A slow wobble for anything that should not look ruled. */
export const drift = (t, k) => noise2(t, k) - 0.5;
