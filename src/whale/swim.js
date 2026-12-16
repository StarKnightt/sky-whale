// How the whale moves: the path its snout takes, and the beat that runs down its body. All of it is a function of time,
// so the film, the recorder, the sound and everything that reacts to the whale agree. Left to itself it swims one
// closed path over the bay (that is the film); while someone rides it, `swim.by` is the ride instead (ride/flight.js).
import * as THREE from 'three/webgpu';
import { LENGTH, FIN, FLUKE } from './anatomy.js';
import { clamp, smoothstep, noise2 } from '../core/math.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// clockwise seen from above: out of the western cloud, over the town, round the beach, over the harbour mouth,
// up and down into the great cloud, and back inland through it
const POINTS = [
  V(-150, 82, -22), V(-50, 77.5, -24), V(30, 66, -41), V(88, 56, -22), V(118, 55, 30), V(102, 56, 88), V(48, 60, 126),
  V(-18, 72, 146), V(-80, 101, 148), V(-135, 131, 138), V(-190, 138, 128), V(-236, 118, 92), V(-236, 96, 28), V(-200, 86, -10),
];
const loop = new THREE.CatmullRomCurve3(POINTS, true, 'centripetal');
loop.arcLengthDivisions = 1200;
export const LOOP = loop.getLength();
export const SPEED = 10.6;
/** Seconds for one lap. */
export const LAP = LOOP / SPEED;
/** Path distance of the snout at film time 0. */
export const D0 = (() => {
  let d = 0;
  while (loop.getPointAt(d / LOOP).x < -46) d += 0.25;
  return d;
})();

const wrap = (d) => ((d % LOOP) + LOOP) % LOOP;
export const pathAt = (d, out = V(0, 0, 0)) => loop.getPointAt(wrap(d) / LOOP, out);
export const tangentAt = (d, out = V(0, 0, 0)) => loop.getTangentAt(wrap(d) / LOOP, out);

/** Distance travelled by time t. It surges a little with every down-beat. */
export const travel = (t) => D0 + SPEED * t - 0.32 * Math.sin(beat(t) * 2 + 0.6);

// one beat about every 6.4 s, never perfectly even
const beat = (t) => (Math.PI * 2 * t) / 6.4 + 0.5 * Math.sin(t * 0.23) + 1.1;
/** Strong strokes, then a glide. */
const effort = (t) => 0.72 + 0.28 * Math.sin(t * 0.31 + 0.7) + 0.12 * Math.sin(t * 0.127 + 2);

/** How deep in cloud its fins and tail were at time t, 0..1: full of it as it leaves the bank and again as it dives. */
const wet = (t) => {
  const tl = ((t % LAP) + LAP) % LAP;
  return Math.max(1 - smoothstep(1, 6.5, tl), smoothstep(LAP - 5, LAP, tl), 0.7 * smoothstep(47.5, 53, tl) * (1 - smoothstep(62, 70, tl)));
};

export const NODES = 40;
export const S_MAX = 1.06;
const UP = V(0, 1, 0);

/** Turn per metre of the path, signed: positive curves right (toward +z when heading +x). */
function curl(d) {
  const a = tangentAt(d - 12), b = tangentAt(d + 12);
  return Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z) / 24;
}
const rollAt = (t) => {
  const d = travel(t);
  let sum = 0;
  for (let i = -2; i <= 2; i++) sum += curl(d + i * 9 - 10);
  return clamp((sum / 5) * 17, -0.42, 0.42) + 0.1 * Math.sin(t * 0.43 + 1) + 0.04 * Math.sin(t * 0.97);
};

/** The whale left to itself, as everybody sees it in the film. */
export const FILM = { travel, path: pathAt, tangent: tangentAt, beat, effort, roll: rollAt, wet };
/** Who decides how the whale moves right now. Whatever looks at the living whale asks `swim.by`. */
export const swim = { by: FILM };

/** Height of the travelling wave at share s of the body. */
function wave(s, p, e) {
  const amp = (0.027 * Math.exp(-s * 4.4) + 0.004 + 0.094 * Math.pow(Math.max(0, s - 0.12) / 0.88, 2.2)) * LENGTH;
  return amp * e * Math.sin(p - s * 3.5);
}

const q1 = new THREE.Quaternion(), m4 = new THREE.Matrix4();

/** Everything the skeleton needs at time t. `nodes[i]` = { pos, quat } from the snout to just past the flukes. */
export function poseAt(t, out = null, by = swim.by) {
  const pose = out || { nodes: Array.from({ length: NODES }, () => ({ pos: V(0, 0, 0), quat: new THREE.Quaternion() })), fins: [{}, {}], flex: 0, roll: 0 };
  const d = by.travel(t), phase = by.beat(t), strength = by.effort(t);
  const mid = by.path(d - 0.36 * LENGTH), dir = by.tangent(d - 0.36 * LENGTH);
  const raw = [];
  for (let i = 0; i < NODES; i++) {
    const s = (i / (NODES - 1)) * S_MAX;
    const along = by.path(d - s * LENGTH);
    // the body follows its path but is stiffer than a snake
    const straight = mid.clone().addScaledVector(dir, (0.36 - s) * LENGTH);
    raw.push(straight.lerp(along, 0.62));
  }
  for (let i = 0; i < NODES; i++) {
    const s = (i / (NODES - 1)) * S_MAX;
    const a = raw[Math.max(0, i - 1)], b = raw[Math.min(NODES - 1, i + 1)];
    const fwd = a.clone().sub(b).normalize();
    // the roll starts at the head and runs down the body
    const right = fwd.clone().cross(UP).normalize();
    const up = right.clone().cross(fwd).normalize().applyAxisAngle(fwd, by.roll(t - s * 1.5));
    pose.nodes[i].pos.copy(raw[i]).addScaledVector(up, wave(s, phase, strength));
    pose.nodes[i].up = up;
  }
  for (let i = 0; i < NODES; i++) {
    const s = (i / (NODES - 1)) * S_MAX;
    const a = pose.nodes[Math.max(0, i - 1)].pos, b = pose.nodes[Math.min(NODES - 1, i + 1)].pos;
    const fwd = a.clone().sub(b).normalize();
    const right = fwd.clone().cross(pose.nodes[i].up).normalize();
    const up = right.clone().cross(fwd);
    m4.makeBasis(fwd, up, right);
    pose.nodes[i].quat.setFromRotationMatrix(m4);
  }
  // the flukes hinge at the end of the stock: the air holds their back edge, so it is up on the way down and down on the way up
  const hinge = 0.2 * strength * Math.sin(phase - 5.6);
  const first = Math.round((0.925 / S_MAX) * (NODES - 1));
  for (let i = first + 1; i < NODES; i++) {
    const k = smoothstep(0.925, 0.985, (i / (NODES - 1)) * S_MAX);
    q1.setFromAxisAngle(V(0, 0, 1), -hinge * k);
    pose.nodes[i].quat.multiply(q1);
    const step = (S_MAX / (NODES - 1)) * LENGTH;
    pose.nodes[i].pos.copy(pose.nodes[i - 1].pos).addScaledVector(V(1, 0, 0).applyQuaternion(pose.nodes[i].quat), -step);
  }
  pose.flex = -0.27 * strength * Math.sin(phase - 3.3 + 1.5);

  // flippers: held out and back, drooping, trimming the turn, each with its own slow life
  const roll = by.roll(t - 0.4), bob = Math.sin(phase - 0.9);
  for (let k = 0; k < 2; k++) {
    const side = k ? -1 : 1;
    const idle = (noise2(t * 0.21 + k * 17.3, 3.1) - 0.5) * 2, slow = (noise2(t * 0.11 + k * 9.1, 7.7) - 0.5) * 2;
    const steer = roll * side;
    const fin = pose.fins[k];
    fin.droop = 0.52 + 0.16 * bob + 0.26 * slow - steer * 0.55;
    fin.sweep = 0.48 + 0.2 * idle + steer * 0.35 + 0.1 * Math.sin(t * 0.37 + k * 2);
    fin.pitch = 0.05 + 0.15 * bob + 0.18 * slow;
    fin.flex = 0.2 - 0.17 * Math.sin(phase - 1.7) + 0.06 * idle;
    fin.side = side;
  }
  by.fins?.(pose.fins, t);
  pose.roll = by.roll(t);
  return pose;
}

const at = { pos: V(0, 0, 0), quat: new THREE.Quaternion() };
/** Frame of the spine at share s of an existing pose. */
export function spine(pose, s, out = at) {
  const f = clamp(s / S_MAX) * (NODES - 1), i = Math.min(NODES - 2, Math.floor(f)), k = f - i;
  out.pos.lerpVectors(pose.nodes[i].pos, pose.nodes[i + 1].pos, k);
  out.quat.copy(pose.nodes[i].quat).slerp(pose.nodes[i + 1].quat, k);
  return out;
}

/** World position of a point given in the body's rest frame (metres from the spine at share s). */
export function bodyPoint(pose, s, y, z, out = V(0, 0, 0)) {
  const f = spine(pose, s, { pos: V(0, 0, 0), quat: new THREE.Quaternion() });
  return out.set(0, y, z).applyQuaternion(f.quat).add(f.pos);
}

export function finQuat(fin, out = new THREE.Quaternion()) {
  // right flipper space: z out along it, x toward the leading edge
  return out.setFromEuler(new THREE.Euler(fin.droop, -fin.sweep, 0, 'YXZ')).multiply(q1.setFromAxisAngle(V(0, 0, 1), fin.pitch));
}

const AXIS_X = V(1, 0, 0), AXIS_Z = V(0, 0, 1), ONE = V(1, 1, 1), m5 = new THREE.Matrix4();
/** Frame of the right flipper at share a of its length, seen from the spine at the shoulder: it bends and twists toward the tip. */
export function finFrame(fin, a, out = new THREE.Matrix4()) {
  const len = FIN.length * LENGTH;
  out.compose(V(0, FIN.y * LENGTH, FIN.z * LENGTH), finQuat(fin), ONE);
  const q = new THREE.Quaternion().setFromAxisAngle(AXIS_X, Math.atan(fin.flex * a)).multiply(q1.setFromAxisAngle(AXIS_Z, (-0.35 * fin.pitch - 0.1) * a * a));
  return out.multiply(m5.compose(V(0, -fin.flex * a * a * len * 0.5, a * len), q, ONE));
}

/** World position along a flipper: a = 0 at the shoulder, 1 at the tip. c: metres forward of its middle line. */
export function finPointWorld(pose, k, a, c = 0, out = V(0, 0, 0)) {
  out.set(c, 0, 0).applyMatrix4(finFrame(pose.fins[k], a));
  out.z *= pose.fins[k].side;
  const f = spine(pose, FIN.s, { pos: V(0, 0, 0), quat: new THREE.Quaternion() });
  return out.applyQuaternion(f.quat).add(f.pos);
}

/** World position on a fluke: side 1 right, -1 left; u = 0 at the stock, 1 at the tip; s = share of the body's length behind the snout. */
export function flukePointWorld(pose, side, u, s, out = V(0, 0, 0)) {
  const span = FLUKE.span * LENGTH, f = spine(pose, FLUKE.s, { pos: V(0, 0, 0), quat: new THREE.Quaternion() });
  const bow = 0.07 * Math.sin(u * Math.PI * 0.8) - 0.13 * u ** 3;
  return out.set((FLUKE.s - s) * LENGTH, (bow + pose.flex * u * u) * span, side * u * span).applyQuaternion(f.quat).add(f.pos);
}
