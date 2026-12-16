// Two ways to see the ride: from its back, low behind the blowholes, and from the air behind it. Both are worked out
// from the ride alone, so any moment of it can be drawn by itself.
import * as THREE from 'three/webgpu';
import { LENGTH } from '../whale/anatomy.js';
import { poseAt, spine } from '../whale/swim.js';
import { clamp, lerp, smoother, noise2 } from '../core/math.js';

/** Where you sit: share of the body behind the snout, and how high your eyes are over the spine there. */
export const SEAT = { s: 0.315, eye: 4.55 };
export const LENS = { ride: 80, kick: 12, chase: 56 };

const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const frame = () => ({ pos: V(), quat: new THREE.Quaternion() });
const seat = frame(), hold = frame(), fwd = V(), up = V(), dir = V();
let body = null;

/** The body's own frame as a matrix: what moves with it does not smear when it passes the lens. */
function rigid(pose) {
  spine(pose, 0.4, hold);
  return new THREE.Matrix4().compose(hold.pos, hold.quat, new THREE.Vector3(1, 1, 1));
}

/** The camera on its back. */
export function povAt(ride, t) {
  body = poseAt(t, body, ride);
  spine(body, SEAT.s, seat);
  fwd.set(1, 0, 0).applyQuaternion(seat.quat);
  up.set(0, 1, 0).applyQuaternion(seat.quat);
  // each beat of the tail comes up through the back: it lifts you, then lets you down again
  const beat = ride.beat(t), heave = Math.max(ride.effort(t), 0.65), push = ride.head(t).kick;
  // and when the tail rests there is still its breath: the back swells and sinks under you every seven seconds
  const breath = Math.max(0, 1 - ride.effort(t) / 0.6);
  const pos = seat.pos.clone().addScaledVector(up, SEAT.eye + 0.24 * heave * Math.sin(beat - 0.9) + 0.14 * breath * Math.sin(t * 0.9)).addScaledVector(fwd, -0.9 * push); // pressed back as it surges
  const head = ride.head(t), front = ride.heading(t), d = ride.travel(t) - SEAT.s * LENGTH;
  ride.tangent(d, dir);
  // your hips go with the animal, your head keeps some of the horizon
  let yaw = Math.atan2(fwd.z, fwd.x);
  const lead = front.yaw - yaw;
  yaw += clamp(lead - Math.round(lead / 6.283185) * 6.283185, -0.5, 0.5) * 0.3 + head.yaw;
  const speed = ride.speed(t), tremble = 0.0011 * clamp((speed - 12) / 16);
  const pitch = lerp(Math.asin(clamp(fwd.y, -1, 1)), Math.asin(clamp(dir.y, -1, 1)), 0.45) + head.pitch - 0.13 + 0.019 * heave * Math.sin(beat - 2) + 0.011 * breath * Math.sin(t * 0.9 - 1.1) + (noise2(t * 5.3, 2.2) - 0.5) * 2 * tremble;
  yaw += (noise2(t * 4.1, 8.8) - 0.5) * 2 * tremble;
  const c = Math.cos(pitch);
  return {
    pos, look: new THREE.Vector3(Math.cos(yaw) * c, Math.sin(pitch), Math.sin(yaw) * c).multiplyScalar(60).add(pos),
    roll: -THREE.MathUtils.radToDeg(ride.roll(t - SEAT.s * 1.5)) * 0.62,
    fov: LENS.ride + LENS.kick * head.kick, rig: rigid(body),
  };
}

/** The camera behind and above it, strung out along the way it came. */
export function chaseAt(ride, t) {
  body = poseAt(t, body, ride);
  const d = ride.travel(t), speed = ride.speed(t);
  const back = LENGTH + 25 + clamp((speed - 16) * 0.5, -3, 6);
  const pos = ride.path(d - back, V());
  ride.tangent(d - back, dir);
  pos.y += 15.5;
  const low = ride.air.floor(pos.x, pos.z, t) + 3;
  if (pos.y < low + 6) pos.y = low + 6 * Math.exp((pos.y - low - 6) / 6); // eased up over the roofs
  const look = ride.path(d - 0.22 * LENGTH, V()).addScaledVector(ride.tangent(d, dir), 12);
  look.y -= 1;
  // the tail does the swimming: whatever it does, it stays in the picture
  const half = (LENS.chase + 7 * ride.head(t).kick) / 2 * 0.01745, flat = Math.hypot(look.x - pos.x, look.z - pos.z);
  spine(body, 1, hold);
  const tail = Math.atan2(hold.pos.y - 1.5 - pos.y, Math.hypot(hold.pos.x - pos.x, hold.pos.z - pos.z)), view = Math.atan2(look.y - pos.y, flat);
  const over = view - half + 0.07 - tail; // how far under the edge of the picture it would be
  look.y = pos.y + Math.tan(view - 0.05 * Math.log(1 + Math.exp(over / 0.05))) * flat;
  return { pos, look, roll: -THREE.MathUtils.radToDeg(ride.roll(t - 0.8)) * 0.3, fov: LENS.chase + 7 * ride.head(t).kick, rig: rigid(body) };
}

/** Between the two, 0 on its back to 1 behind it: up and over the fin, never through it. */
export function viewAt(ride, t, mix = 0) {
  if (mix <= 0) return povAt(ride, t);
  if (mix >= 1) return chaseAt(ride, t);
  const a = povAt(ride, t), b = chaseAt(ride, t), e = smoother(mix);
  a.look.sub(a.pos).setLength(1).lerp(b.look.sub(b.pos).setLength(1), e);
  a.pos.lerp(b.pos, e).addScaledVector(UP, 9 * Math.sin(Math.PI * e) * (1 - e * 0.5));
  a.look.setLength(60).add(a.pos);
  a.roll = lerp(a.roll, b.roll, e);
  a.fov = lerp(a.fov, b.fov, e);
  return a;
}
