// The page's four states: the title over the film's opening in slow motion, the film in real time with its sound, free
// flight in the same living world, and the whale's own back. Time never jumps: the whale goes on swimming wherever the
// film, or whoever rode it last, left it.
import * as THREE from 'three/webgpu';
import { FreeFlight } from './free.js';
import { Pilot } from '../ride/pilot.js';
import { cameraAt, fit, FILM_LENGTH } from '../film/camera.js';
import { renderSoundtrack, liveEars } from '../audio/score.js';
import { clamp, smoothstep } from '../core/math.js';

export function runPlayer({ ui, canvas, camera, draw, renderFilm, roofs, air, gulls, fade, veil }) {
  const flight = new FreeFlight(canvas, roofs), pilot = new Pilot(canvas, air);
  let swap = null; // { at, go }: a breath of cloud across the picture, and what happens behind it
  let joining = 0; // just off its back on the way to fly beside it: first get clear of it
  const rest = matchMedia('(pointer: coarse)').matches ? 5 : 3; // seconds until the buttons step back
  let aboard = 0, stirred = 0; // seconds since getting on, and since the mouse last moved
  let mode = 'start';
  let t = 0, playing = false, opened = 0;
  let before = null;
  let actx = null, master = null, source = null, ears = null, buffer = null, muted = false;
  let idleTimer = 0;

  // made quietly in the background so that play starts with sound
  setTimeout(() => renderSoundtrack().then((b) => {
    buffer = b;
    if (mode === 'film' && playing) startSound();
  }).catch((e) => console.warn('[audio]', e)), 300);

  const audio = () => {
    if (!actx) {
      actx = new AudioContext();
      master = actx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(actx.destination);
    }
    actx.resume();
  };
  const stopSound = () => {
    try { source?.stop(); } catch {}
    source?.disconnect();
    source = null;
  };
  const startSound = () => {
    stopSound();
    if (!buffer || !actx) return;
    source = actx.createBufferSource();
    source.buffer = buffer;
    source.connect(master);
    source.start(0, clamp(t, 0, buffer.duration - 0.05));
  };
  const hushEars = (quiet) => ears?.sound.master.gain.setTargetAtTime(quiet ? 0 : 0.9, actx.currentTime, quiet ? 0.15 : 0.6);

  const wake = () => {
    ui.idle(false);
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => ui.idle(playing && mode === 'film'), 2200);
  };

  function watch() {
    audio();
    mode = 'film';
    t = 0;
    opened = 0;
    playing = true;
    flight.enabled = false;
    flight.release();
    pilot.forget();
    swap = null;
    veil(0);
    hushEars(true);
    startSound();
    ui.show('film');
    ui.paused(false);
    wake();
  }

  function toggle() {
    playing = !playing;
    if (playing) { audio(); startSound(); } else stopSound();
    ui.paused(!playing);
    wake();
  }

  function fly() {
    audio();
    stopSound();
    // you start exactly where the film camera is
    flight.takeOver(fit(cameraAt(Math.min(t, FILM_LENGTH)), camera.aspect));
    mode = 'free';
    before = null;
    flight.enabled = true;
    flight.moved = false;
    ears ??= liveEars(actx, master);
    hushEars(false);
    ui.show('free');
  }

  /** Get on the whale, from anywhere; on it already, get off. */
  function ride() {
    if (swap) return;
    if (mode === 'ride') { dismount(); return; }
    audio();
    stopSound();
    swap = { at: 0, go: () => {
      // from the title nobody has met it yet: start in the cloud, about to come out. Otherwise it is wherever you saw it last
      pilot.board(t, mode === 'start');
      mode = 'ride';
      flight.enabled = false;
      flight.keys.clear();
      flight.beside = false;
      playing = false;
      before = null;
      aboard = stirred = 0;
      fade(1);
      ears ??= liveEars(actx, master);
      hushEars(false);
      ui.show('ride');
    } };
  }

  function dismount(beside = false) {
    const pose = fit(pilot.view(t), camera.aspect), by = pilot.ride, f = by.tangent(by.travel(t));
    const vel = f.multiplyScalar(by.speed(t) * 0.96).add(new THREE.Vector3(0, 5.5, 0));
    flight.takeOver(pose, { vel, berth: pilot.mix > 0.5 ? 1 : 0, roll: pose.roll });
    pilot.leave();
    mode = 'free';
    before = null;
    flight.enabled = true;
    flight.moved = false;
    joining = beside ? 1.8 : 0;
    ui.show('free');
  }

  ui.bind({
    watch,
    toggle,
    fly,
    ride,
    chase: () => { pilot.chase = !pilot.chase; },
    surge: (on) => { pilot.surging = on; pilot.moved = true; },
    whale: () => {
      joining = 0;
      flight.company(!flight.beside);
      flight.moved = false;
    },
    mute: () => {
      muted = !muted;
      if (master) master.gain.setTargetAtTime(muted ? 0 : 1, actx.currentTime, 0.05);
      ui.muted(muted);
    },
    seek: (x) => {
      t = clamp(x) * (FILM_LENGTH - 0.1);
      if (playing) startSound();
      wake();
    },
    lift: (v) => { flight.lift = v; },
  });

  addEventListener('pointermove', (e) => {
    if (mode === 'film') wake();
    if (!document.pointerLockElement && e.pointerType !== 'touch') stirred = 0; // a thumb that steers is not asking for the buttons
  });
  addEventListener('pointerdown', () => { stirred = 0; });
  canvas.addEventListener('pointerup', () => mode === 'film' && toggle());
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('button, a') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyR') ride();
    if (mode === 'ride' && e.code === 'KeyC') pilot.chase = !pilot.chase;
    if (mode === 'ride' && e.code === 'KeyF' && !swap) { dismount(true); return; }
    if (mode === 'film' && e.code === 'Space') {
      e.preventDefault();
      toggle();
    }
    if (mode === 'start' && e.code === 'Enter') watch();
    if (mode === 'free' && e.code === 'KeyF') flight.company(!flight.beside);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (mode === 'film' && playing) toggle();
      actx?.suspend();
    } else actx?.resume();
  });

  let last = null;
  const loop = (now) => {
    const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    opened += dt;
    stirred += dt;
    if (swap) {
      swap.at += dt;
      if (swap.go && swap.at >= 0.4) { swap.go(); swap.go = null; }
      veil(swap.go ? smoothstep(0, 0.38, swap.at) : 1 - smoothstep(0.45, 1.5, swap.at));
      if (swap.at > 1.5) swap = null;
    }

    if (mode === 'start') {
      // the opening, barely moving, for as long as the visitor takes
      t = Math.min(6, t + dt * 0.13);
      fade(1);
      renderFilm(t, { shutter: 0 });
    } else if (mode === 'film') {
      if (playing) t += dt;
      fade(smoothstep(0, 0.35, opened));
      if (t >= FILM_LENGTH) {
        fly();
      } else {
        renderFilm(t, { shutter: playing ? 0.5 : 0 });
        ui.progress(t, FILM_LENGTH);
      }
    } else if (mode === 'ride') {
      t += dt;
      aboard += dt;
      pilot.update(dt, t);
      const pose = fit(pilot.view(t), camera.aspect);
      draw({ time: t, pose, prevPose: before || pose, shutter: 0.45, free: true });
      before = pose;
      ears.update(pose, t, dt, pilot.ride, gulls());
      ui.riding(pilot.chase, pilot.moved && aboard > 7, stirred > rest);
    } else {
      t += dt;
      pilot.update(dt, t);
      if (joining > 0 && (joining -= dt) <= 0) flight.company(true);
      flight.update(dt, t);
      const pose = fit(flight.pose(), camera.aspect);
      draw({ time: t, pose, prevPose: before || pose, shutter: 0.4, free: true });
      before = pose;
      ears.update(pose, t, dt);
      ui.flying(flight.beside, flight.moved);
    }
    requestAnimationFrame(loop);
  };
  ui.show('start');
  requestAnimationFrame(loop);
}
