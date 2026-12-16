// What you only hear from its back: the wind that grows with speed and goes soft and close inside a cloud, the rush of
// each stroke of the tail behind you, the burst out into clear air, and the gulls you have just flown through.
import { clamp, smoothstep } from '../core/math.js';

export class RideSound {
  constructor(s) {
    this.s = s;
    // made the first time somebody gets on, so the film's own sound is not touched by it
    this.rush = s.layer(s.pink, [['bandpass', 620, 0.5]]);
    this.hiss = s.layer(s.white, [['bandpass', 3400, 0.7]]);
    this.roar = s.layer(s.brown, [['lowpass', 170, 0.8]]);
    this.mist = s.layer(s.pink, [['lowpass', 520, 0.4]]);
  }

  /** v: 0 gliding .. 1 going all out. gust 0..1, cloud 0..1, stroke -1..1: where the tail is in its beat, hold: overall. */
  set({ v, gust, cloud, stroke, hold = 1 }, at, glide = 0.1) {
    const to = (param, x) => param.setTargetAtTime(x, at, glide), clear = 1 - cloud * 0.72;
    to(this.rush.level, hold * (0.05 + 0.5 * v ** 1.4) * (0.75 + 0.5 * gust + 0.12 * stroke) * clear);
    to(this.rush.filter, (360 + 900 * v + 240 * gust) * (1 - 0.45 * cloud));
    to(this.hiss.level, hold * 0.1 * v * v * (0.5 + gust) * clear);
    to(this.roar.level, hold * (0.05 + 0.2 * v) * (0.6 + 0.5 * gust));
    to(this.mist.level, hold * cloud * (0.11 + 0.12 * v));
  }

  /** The tail comes down: forty metres behind you, and all through the animal. */
  stroke(at, power) {
    this.s.whoosh(at, 0.05 + 0.17 * power, 0, 2.1 - 0.7 * power, 250 + 330 * power);
  }

  /** Out of the cloud. */
  burst(at, v) {
    this.s.whoosh(at - 0.35, 0.34 + 0.24 * v, 0.1, 2, 2600);
    this.s.crash(at, 0.32, -0.15, 1.2);
  }

  /** Gulls getting out of the way. */
  alarm(at, loud, pan) {
    const { s } = this, n = 2 + Math.round(loud * 4);
    for (let i = 0; i < n; i++) s.gull(at + i * 0.13 + s.rand() * 0.16, (0.07 + 0.1 * loud) * (1 - i * 0.1), clamp(pan + (s.rand() - 0.5) * 1.5, -1, 1), 0.95 + s.rand() * 0.45);
    s.wings(at, 0.7, 0.13 * loud, pan);
  }
}

/** How the ride sounds at time t, for `set` above and for the bed under it. */
export function hearRide(ride, t, st) {
  const speed = ride.speed(t), v = smoothstep(7, 29, speed), cloud = ride.wet(t);
  st.speed = 0.25 + 0.5 * v;
  st.town *= 1 - 0.8 * cloud;
  st.sea *= 1 - 0.75 * cloud;
  st.whale = 0.75;
  st.whalePan = 0;
  return { v, gust: st.gust, cloud, stroke: Math.sin(ride.beat(t) - 5.4) };
}

/** Number of strokes of the tail up to time t. */
export const strokes = (ride, t) => Math.floor((ride.beat(t) - 2.4) / (2 * Math.PI));
