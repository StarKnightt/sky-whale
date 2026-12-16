// Riding it yourself: what the hands do, getting on and getting off. The whale decides how (flight.js), the cameras
// look (camera.js). After you get off it finds its own way back to the round it always swims.
import * as THREE from 'three/webgpu';
import { swim, FILM, LOOP } from '../whale/swim.js';
import { Ride, Follower, command, nearestOnLoop } from './flight.js';
import { launch } from './launch.js';
import { viewAt } from './camera.js';
import { clamp } from '../core/math.js';

const CHANGE = 1.5; // seconds from its back to the view behind it

export class Pilot {
  constructor(surface, air) {
    this.surface = surface;
    this.air = air;
    this.ride = null;
    this.home = null; // steers when nobody is on its back
    this.enabled = false;
    this.moved = false;
    this.chase = false;
    this.mix = 0;
    this.keys = new Set();
    this.mouse = { x: 0, y: 0 };
    this.drag = { x: 0, y: 0 };
    this.surging = false;
    this.push = 0;
    this.cmd = command();

    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && document.pointerLockElement === surface) document.exitPointerLock();
      if (!this.enabled || e.target.closest?.('a') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.letGo());

    const locked = () => document.pointerLockElement === surface;
    const fingers = new Map();
    let press = null;
    surface.addEventListener('pointerdown', (e) => {
      if (!this.enabled || locked()) return;
      press = e.pointerType === 'mouse' && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
      // the first finger steers from wherever it lands; a second one anywhere is the spur
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, steer: ![...fingers.values()].some((f) => f.steer), touch: e.pointerType === 'touch' });
      surface.setPointerCapture(e.pointerId);
      if (!fingers.get(e.pointerId).steer) this.surging = true;
    });
    surface.addEventListener('click', (e) => {
      const from = press;
      press = null;
      if (!from || !this.enabled || locked() || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) return;
      surface.requestPointerLock?.()?.catch(() => {});
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled || !locked()) return;
      this.mouse.x += e.movementX * 0.0026;
      this.mouse.y -= e.movementY * 0.0021;
      this.moved = true;
    });
    surface.addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId);
      if (!f?.steer || !this.enabled) return;
      if (f.touch) {
        // further from where the finger landed, harder over
        this.drag.x = clamp((e.clientX - f.x) / 85, -1, 1);
        this.drag.y = clamp((f.y - e.clientY) / 85, -1, 1);
      } else {
        this.mouse.x += (e.clientX - f.x) * 0.0034;
        this.mouse.y -= (e.clientY - f.y) * 0.0027;
        f.x = e.clientX;
        f.y = e.clientY;
      }
      this.moved = true;
    });
    const end = (e) => {
      const f = fingers.get(e.pointerId);
      fingers.delete(e.pointerId);
      if (f?.steer) this.drag.x = this.drag.y = 0;
      else if (f) this.surging = false;
    };
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', end);
  }

  letGo() {
    this.keys.clear();
    this.mouse.x = this.mouse.y = this.drag.x = this.drag.y = 0;
    this.surging = false;
  }

  /** Get on at time t. `fresh`: nobody has seen where the whale is, so it starts in the cloud, about to burst out of it. */
  board(t, fresh) {
    if (fresh) this.ride = launch(this.air, t);
    else if (!this.ride || swim.by === FILM) this.ride = new Ride(this.air, t);
    swim.by = this.ride;
    this.ride.ridden = true;
    this.home = null;
    this.push = fresh ? 2.6 : 0;
    this.enabled = true;
    this.moved = false;
    this.chase = false;
    this.mix = 0;
    this.letGo();
  }

  /** Get off: the whale swims on alone, back to its round and then along it. */
  leave() {
    this.enabled = false;
    this.letGo();
    if (!this.ride) return;
    this.ride.ridden = false;
    const s = this.ride.now, p = new THREE.Vector3(s[0], s[1], s[2]);
    this.home = new Follower(FILM, nearestOnLoop(p, LOOP) + 60);
  }

  /** The film is on: the whale is back on its timetable. */
  forget() {
    this.enabled = false;
    this.letGo();
    this.ride = this.home = null;
    swim.by = FILM;
  }

  /** Let the ride run on until time t. */
  update(dt, t) {
    const ride = this.ride, c = this.cmd;
    if (!ride) return;
    const k = (...codes) => (codes.some((q) => this.keys.has(q)) ? 1 : 0);
    c.side = this.enabled ? clamp(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.drag.x, -1, 1) : 0;
    c.rise = this.enabled ? clamp(k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp') + this.drag.y, -1, 1) : 0;
    this.push = Math.max(0, this.push - dt);
    c.surge = this.enabled && (k('ShiftLeft', 'ShiftRight') || this.surging || this.push > 0) ? 1 : 0;
    c.glide = this.enabled ? k('Space') : 0;
    c.pace = 0;
    if (c.side || c.rise || c.glide || (c.surge && !this.push)) this.moved = true;
    c.yaw = this.mouse.x;
    c.pitch = this.mouse.y;
    this.mouse.x = this.mouse.y = 0;
    while (ride.end < t) {
      if (this.home) { c.goal = this.home.next(ride, 3.2); c.pace = 12.5; } else c.goal = null;
      ride.step(c);
      c.yaw = c.pitch = 0;
    }
    this.mix = clamp(this.mix + (this.chase ? dt : -dt) / CHANGE);
  }

  view(t) { return viewAt(this.ride, t, this.mix); }
}
