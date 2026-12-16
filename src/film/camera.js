// The film's one continuous camera move, flown like a drone. Keys sit either in the world or beside the whale;
// the whole flight is then sampled once and smoothed, so there are no corners anywhere in speed or aim.
import * as THREE from 'three/webgpu';
import { spline, noise2, clamp } from '../core/math.js';
import { pathAt, tangentAt, travel } from '../whale/swim.js';
import { LENGTH } from '../whale/anatomy.js';

export const FILM_LENGTH = 58;

const UP = new THREE.Vector3(0, 1, 0);
/** A point carried by the whale: share s along its path from the snout, metres up, metres to its right. */
export function beside(t, s, up, right) {
  const d = travel(t) - s * LENGTH, p = pathAt(d), f = tangentAt(d).setY(0).normalize();
  const r = f.cross(UP).normalize();
  return [p.x + r.x * right, p.y + up, p.z + r.z * right];
}
const W = (s, up, right) => (t) => beside(t, s, up, right);
const P = (x, y, z) => () => [x, y, z];

// [time, where the camera is, what it looks at, vertical field of view]
const KEYS = [
  [-3, P(36, 50, 10), W(0.1, -7, 9), 37],
  [0, P(29, 54, 9), W(0.1, -5, 9), 37],
  [2.5, P(24, 59, 6), W(0.08, -3, 6), 39],
  [5, P(25, 67, -2), W(0.08, -2, 2), 42],
  [7.4, P(32, 73, -11), W(0.14, -1, 0), 43],
  [9.6, W(0.05, -1.5, 19), W(0.18, -1, 0), 42],
  [11.5, W(0.22, -7, 20), W(-0.02, -5, 0), 47],
  [13.7, P(51.5, 38, -32.8), W(-0.2, -15, 0), 60],
  [15.4, P(57, 31.8, -34.4), W(0.02, -14, 0), 66],
  [17.2, P(68, 32.2, -35.8), W(0.2, -13, 0), 64],
  [19.5, P(87, 45, -30), W(0.35, -8, 0), 56],
  [22, P(104, 70, -4), W(0.5, 0, 0), 48],
  [24.5, W(1.02, 14, 4), W(0.2, -1, 0), 48],
  [27, W(0.72, 13.5, 4), W(-0.1, -3, 0), 48],
  [29.4, W(0.82, 11.5, 2), W(-0.35, -2, 0), 47],
  [32, W(1.2, 6, 1), W(-0.3, 1, 0), 43],
  [34.5, W(1.48, 0.5, 1), W(-0.2, 5, 0), 41],
  [37.5, W(1.75, -3, -4), W(0.1, 5, 0), 41],
  [41, W(1.95, -6, -12), W(0.2, 1, 0), 41],
  [45, P(34, 62, 100), W(0.3, -3, 3), 40],
  [49.5, P(46, 65, 66), W(0.3, -5, 8), 40],
  [53, P(62, 64, 58), P(-136, 100, 112), 42],
  [57, P(84, 63, 72), P(-138, 86, 92), 45],
  [64, P(96, 64, 80), P(-138, 82, 86), 46],
];

const STEP = 0.05, T0 = -2, N = Math.round((FILM_LENGTH + 4) / STEP);
let table = null;
function build() {
  const posKeys = KEYS.map(([t, p, , f]) => [t, ...p(t), f]), lookKeys = KEYS.map(([t, , l]) => [t, ...l(t)]);
  const raw = Array.from({ length: N + 1 }, (_, i) => {
    const t = T0 + i * STEP;
    return [...spline(posKeys, t, 4), ...spline(lookKeys, t, 3)];
  });
  const soft = raw.map((_, i) => {
    const out = new Array(7).fill(0);
    let sum = 0;
    for (let k = -30; k <= 30; k++) {
      const w = Math.exp(-((k * STEP) ** 2) / (2 * 0.5 * 0.5)), r = raw[clamp(i + k, 0, N)];
      sum += w;
      for (let j = 0; j < 7; j++) out[j] += r[j] * w;
    }
    return out.map((v) => v / sum);
  });
  // it leans into its turns a little, as anything that flies must
  const lean = soft.map((_, i) => {
    const a = soft[clamp(i - 8, 0, N)], b = soft[i], c = soft[clamp(i + 8, 0, N)];
    const acc = [0, 1, 2].map((j) => (a[j] - 2 * b[j] + c[j]) / (64 * STEP * STEP));
    const dx = b[4] - b[0], dz = b[6] - b[2], l = Math.hypot(dx, dz) || 1;
    return clamp(((acc[0] * -dz + acc[2] * dx) / l) * 0.75, -5, 5);
  });
  table = soft.map((s, i) => [...s, lean[i]]);
}

export function cameraAt(t) {
  if (!table) build();
  const f = clamp((t - T0) / STEP, 1, N - 2), i = Math.floor(f), k = f - i, k2 = k * k, k3 = k2 * k;
  const a = table[i - 1], b = table[i], c = table[i + 1], d = table[Math.min(N, i + 2)];
  const v = b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * k + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * k2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * k3));
  // air is never quite still
  const n = (o, s) => noise2(t * s + o * 7.3, o * 3.1) - 0.5;
  const pos = new THREE.Vector3(v[0] + n(1, 0.33) * 0.5, v[1] + n(2, 0.41) * 0.4, v[2] + n(3, 0.29) * 0.5);
  const look = new THREE.Vector3(v[4], v[5], v[6]);
  const far = look.distanceTo(pos) * 0.006;
  look.x += n(4, 0.5) * far; look.y += n(5, 0.6) * far; look.z += n(6, 0.45) * far;
  return { pos, look, roll: v[7] + n(7, 0.22) * 0.7, fov: v[3] };
}

/** Tall screens get a wider lens so the picture still holds its subject. */
export function fit(p, aspect) {
  if (aspect < 1.2) {
    const h = Math.tan((p.fov * Math.PI) / 360) * 1.3;
    p.fov = Math.min(96, (Math.atan(h / Math.max(aspect, 0.45)) * 360) / Math.PI);
  }
  return p;
}

export function placeCamera(camera, pose) {
  camera.position.copy(pose.pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(pose.look);
  camera.rotateZ(((pose.roll || 0) * Math.PI) / 180);
  camera.fov = pose.fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
