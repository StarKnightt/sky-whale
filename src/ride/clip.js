// The ride as a short clip: nobody steers, the whale follows a line drawn over the bay. It is flown by the same animal
// with the same weight as when you ride it yourself (flight.js), seen by the same camera, so it shows what you get.
import * as THREE from 'three/webgpu';
import { Follower, command } from './flight.js';
import { launch, WAY_OUT } from './launch.js';
import { track } from '../core/math.js';

export const CLIP_LENGTH = 30;

// out of the cloud bank, over the roofs, round over the beach, low across the harbour, then up past the sunlit edge of the great cloud and into the gold
const LINE = [
  ...WAY_OUT, [-48, 70, -27], [-10, 57, -28], [26, 48, -25], [60, 40, -10], [84, 31, 14], [92, 23, 42], [80, 18, 70],
  [50, 17, 84], [14, 19, 93], [-28, 28, 112], [-70, 49, 141], [-110, 74, 173], [-146, 97, 195], [-182, 113, 203], [-220, 127, 194], [-268, 142, 172], [-330, 156, 146],
].map((p) => new THREE.Vector3(...p));
// [second, metres per second]
const SPEED = [[0, 18], [2.4, 20], [6.5, 18.5], [9, 15], [13, 16], [15.5, 22], [18.5, 29], [30, 29]];

// gulls in the way: [second it flies into them, metres to the side, metres up]
const MEET = [[6.6, 3, 4], [16.4, -2, 3], [22.4, 4, 5]];

/** Their cries: [second, loudness, left or right]. */
export const CLIP_GULLS = MEET.map(([t, side]) => [t - 1.1, 0.9, side > 0 ? 0.3 : -0.3]);

/** Named moments of it, for stills and checks: ?hud=0&clip=ride&cam=roofs */
export const CLIP_SHOTS = { cloud: 0.5, burst: 2.6, town: 5, roofs: 7.5, bank: 10.5, beach: 13, harbour: 16.5, surge: 20, climb: 23.5, gold: 27 };

export function makeClip(air) {
  const curve = new THREE.CatmullRomCurve3(LINE, false, 'centripetal');
  curve.arcLengthDivisions = 900;
  const length = curve.getLength(), u = (d) => Math.min(1, Math.max(0, d / length));
  const line = { path: (d, out) => curve.getPointAt(u(d), out), tangent: (d, out) => curve.getTangentAt(u(d), out) };
  const ride = launch(air, 0, { keep: CLIP_LENGTH + 2 });
  ride.meet = MEET;
  let d = 0;
  const p = new THREE.Vector3(), q = new THREE.Vector3(...[ride.now[0], ride.now[1], ride.now[2]]);
  while (d < 200 && line.path(d, p).x < q.x) d += 0.5;
  const pilot = new Follower(line, d), c = command();
  while (ride.end < CLIP_LENGTH + 1) {
    c.goal = pilot.next(ride, 2.1);
    c.pace = track(SPEED, ride.end);
    ride.step(c);
  }
  return ride;
}
