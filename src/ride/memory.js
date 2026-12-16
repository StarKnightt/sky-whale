// The film's whale keeps a timetable, so the gulls and the people can know it by heart. A ridden whale does not: they
// have to react. What they have done so far is worked out in fixed steps from the start of the ride, so playing the
// same ride again, in one go or frame by frame for the recorder, always gives the same birds in the same places.
export class Memory {
  /** start(ride): set up at ride.began. step(ride, t, dt): move on by one step; keep the state before it as well. */
  constructor(dt, start, step) { this.dt = dt; this.start = start; this.step = step; this.ride = null; }

  /** Bring it up to time t. Returns how far t lies between the last two steps, 0..1. */
  to(ride, t) {
    if (ride !== this.ride || t < this.time - this.dt - 1e-6) {
      this.ride = ride;
      this.time = ride.began;
      this.start(ride);
    }
    while (this.time < t) {
      this.time += this.dt;
      this.step(ride, this.time, this.dt);
    }
    return Math.min(1, Math.max(0, 1 - (this.time - t) / this.dt));
  }
}
