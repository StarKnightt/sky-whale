// Flying the drone yourself: keys and mouse, or two thumbs. It leans into turns like the film camera, houses and
// hills are solid, and it can also be told to keep company with the whale.
import * as THREE from 'three/webgpu';
import { groundHeight } from '../world/land.js';
import { swim } from '../whale/swim.js';
import { LENGTH } from '../whale/anatomy.js';

const clamp = (v, a = -1, b = 1) => Math.min(b, Math.max(a, v));
const REACH = 780, CEILING = 330, ROOM = 1.7;

export class FreeFlight {
  /** `roofs(x, z)` is how high the town stands at a point, or 0 outside it. */
  constructor(surface, roofs) {
    this.surface = surface;
    this.roofs = roofs;
    this.berth = 1; // how much room the whale is given; grows from nothing when you have just got off its back
    this.pos = new THREE.Vector3(60, 66, 40);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.turn = 0;
    this.pace = 1;
    this.lift = 0;
    this.stick = { x: 0, y: 0 };
    this.keys = new Set();
    this.enabled = false;
    this.moved = false;
    // keeping company: 0 = on your own, 1 = beside the whale
    this.beside = false;
    this.join = 1;
    this.orbit = { round: 1.25, up: 0.1, far: 30 };

    addEventListener('keydown', (e) => {
      // browsers release a locked mouse on Esc by themselves; this covers any that leave it to the page
      if (e.code === 'Escape' && document.pointerLockElement === surface) document.exitPointerLock();
      if (!this.enabled || e.target.closest?.('button, a')) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());

    const steer = (dx, dy) => {
      if (this.beside) {
        this.orbit.round -= dx;
        this.orbit.up = clamp(this.orbit.up + dy, -0.95, 1.2);
      } else {
        this.yaw += dx;
        this.pitch = clamp(this.pitch + dy, -1.35, 1.35);
        this.turn += dx;
      }
      this.moved = true;
    };
    const pointers = new Map();
    // A mouse click locks the pointer, so it can steer for ever without running into the edge of the screen. Esc,
    // which the browser handles itself, gives it back. Fingers and pens never lock.
    const locked = () => document.pointerLockElement === surface;
    let press = null; // where the left mouse button went down
    surface.addEventListener('pointerdown', (e) => {
      if (!this.enabled || locked()) return;
      press = e.pointerType === 'mouse' && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
      const move = e.pointerType === 'touch' && e.clientX < innerWidth * 0.45;
      pointers.set(e.pointerId, { move, x: e.clientX, y: e.clientY });
      surface.setPointerCapture(e.pointerId);
    });
    surface.addEventListener('click', (e) => {
      const from = press;
      press = null;
      // letting go after a drag is a click too, but that was someone looking around
      if (!from || !this.enabled || locked() || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) return;
      // browsers refuse if asked again straight after Esc; the next click gets it
      surface.requestPointerLock?.()?.catch(() => {});
    });
    document.addEventListener('mousemove', (e) => {
      if (this.enabled && locked()) steer(e.movementX * 0.0024, e.movementY * 0.0022);
    });
    surface.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      if (p.move) {
        this.stick.x = clamp((e.clientX - p.x) / 60);
        this.stick.y = clamp((e.clientY - p.y) / 60);
        this.moved = true;
      } else {
        const k = e.pointerType === 'touch' ? 1.5 : 1;
        steer((e.clientX - p.x) * 0.0036 * k, (e.clientY - p.y) * 0.003 * k);
        p.x = e.clientX;
        p.y = e.clientY;
      }
    });
    const end = (e) => {
      if (pointers.get(e.pointerId)?.move) this.stick.x = this.stick.y = 0;
      pointers.delete(e.pointerId);
    };
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', end);
    surface.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      if (this.beside) this.orbit.far = clamp(this.orbit.far * Math.exp(e.deltaY * 0.0008), 17, 75);
      else this.pace = clamp(this.pace * Math.exp(-e.deltaY * 0.001), 0.3, 3.5);
    }, { passive: true });
  }

  release() {
    this.keys.clear();
    this.stick.x = this.stick.y = this.lift = 0;
    if (document.pointerLockElement === this.surface) document.exitPointerLock();
  }

  /** Take over from a film pose, so there is never a jump. */
  takeOver({ pos, look, fov }, { vel = null, berth = 1, roll = 0 } = {}) {
    this.pos.copy(pos);
    this.aim(look);
    this.vel.set(0, 0, 0);
    if (vel) this.vel.copy(vel);
    this.berth = berth;
    this.roll = -roll;
    this.fov = fov;
    this.beside = false;
    this.join = 1;
  }

  aim(look) {
    const d = look.clone().sub(this.pos).normalize();
    // yaw is measured so that dragging right turns right: forward = (sin yaw, _, -cos yaw)
    this.yaw = Math.atan2(d.x, -d.z);
    this.pitch = -Math.asin(clamp(d.y));
  }

  forward(out = new THREE.Vector3()) {
    const c = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * c, -Math.sin(this.pitch), -Math.cos(this.yaw) * c);
  }

  /** Start or stop keeping the whale company. */
  company(yes) {
    if (yes === this.beside) return;
    this.beside = yes;
    if (yes) {
      this.from = { pos: this.pos.clone(), look: this.forward().multiplyScalar(60).add(this.pos) };
      this.join = 0;
      // a tall screen sees less to the sides: stand further off so the whole animal fits
      this.orbit.far = innerWidth < innerHeight ? 52 : 30;
      this.orbit.up = 0.1;
      this.orbit.round = 1.25;
    } else this.vel.set(0, 0, 0);
  }

  update(dt, t) {
    const k = (...codes) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    const ahead = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - this.stick.y;
    const side = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.stick.x;
    const rise = k('Space', 'KeyE') - k('KeyC', 'KeyQ') + this.lift;
    if (ahead || side || rise) this.moved = true;
    this.fov += (62 - (this.fov ?? 62)) * (1 - Math.exp(-dt * 0.8));
    const fast = k('ShiftLeft', 'ShiftRight') ? 2.6 : 1;

    if (this.beside) {
      const o = this.orbit;
      o.far = clamp(o.far * Math.exp(-ahead * dt * 0.7 * fast), 17, 75);
      o.round += side * dt * 0.5 * fast;
      o.up = clamp(o.up + rise * dt * 0.5 * fast, -0.95, 1.2);
      const by = swim.by, d = by.travel(t) - 0.3 * LENGTH, mid = by.path(d), f = by.tangent(d).setY(0).normalize();
      const r = new THREE.Vector3(-f.z, 0, f.x);
      // further off ahead and behind than at its side: it is a long animal
      const along = Math.cos(o.round), far = o.far * (1 + 0.45 * along * along);
      const want = mid.clone().addScaledVector(f, along * Math.cos(o.up) * far).addScaledVector(r, Math.sin(o.round) * Math.cos(o.up) * far);
      want.y += Math.sin(o.up) * far;
      this.join = Math.min(1, this.join + dt / 3.2);
      const e = this.join * this.join * (3 - 2 * this.join);
      const look = mid.clone().addScaledVector(f, 5);
      this.pos.copy(this.from.pos).lerp(want, e);
      this.collide(this.pos.clone());
      this.aim(this.from.look.clone().lerp(look, e));
      this.roll += (0 - this.roll) * (1 - Math.exp(-dt * 4));
      return;
    }

    const f = this.forward();
    const want = f.clone().multiplyScalar(ahead);
    want.x += Math.cos(this.yaw) * side;
    want.z += Math.sin(this.yaw) * side;
    want.y += rise;
    if (want.lengthSq() > 1) want.normalize();
    want.multiplyScalar(17 * this.pace * fast);
    // just off its back you are still going as fast as it was
    this.vel.lerp(want, 1 - Math.exp(-dt * (0.5 + 2.1 * this.berth ** 3)));
    const before = this.pos.clone();
    this.pos.addScaledVector(this.vel, dt);
    this.collide(before);
    this.berth = Math.min(1, this.berth + dt / 1.6);
    this.keepOff(t);

    const lean = clamp((this.turn / Math.max(dt, 0.001)) * 6, -16, 16) + side * 6;
    this.roll += (lean - this.roll) * (1 - Math.exp(-dt * 4));
    this.turn = 0;
  }

  /** Highest solid thing within a drone's width of (x, z). */
  top(x, z) {
    let h = Math.max(0.6, groundHeight(x, z));
    for (const [a, b] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) h = Math.max(h, this.roofs(x + a, z + b));
    return h + ROOM;
  }

  collide(before) {
    const p = this.pos;
    // a wall stops you, a slope or a low roof lifts you
    if (this.top(p.x, p.z) > p.y + 1.5) {
      if (this.top(before.x, p.z) <= p.y + 1.5) p.x = before.x;
      else if (this.top(p.x, before.z) <= p.y + 1.5) p.z = before.z;
      else if (this.top(before.x, before.z) <= p.y + 1.5) { p.x = before.x; p.z = before.z; }
    }
    p.y = clamp(Math.max(p.y, this.top(p.x, p.z)), 1.5, CEILING);
    const r = Math.hypot(p.x, p.z);
    if (r > REACH) { p.x *= REACH / r; p.z *= REACH / r; }
  }

  /** The whale is solid too. */
  keepOff(t) {
    for (let s = 0; s <= 1.0001; s += 0.1) {
      const c = swim.by.path(swim.by.travel(t) - s * LENGTH), room = (8.5 - 4 * Math.abs(s - 0.35)) * this.berth, d = this.pos.distanceTo(c);
      if (d < room && d > 0.01) this.pos.sub(c).multiplyScalar(room / d).add(c);
    }
  }

  pose() {
    return { pos: this.pos.clone(), look: this.forward().multiplyScalar(100).add(this.pos), roll: -this.roll, fov: this.fov ?? 62 };
  }
}
