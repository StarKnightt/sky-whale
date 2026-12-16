// The page's three states: the title over the film's opening in slow motion, the film in real time with its sound,
// and free flight in the same living world. Time never jumps: the whale goes on swimming wherever the film left it.
import { FreeFlight } from './free.js';
import { cameraAt, fit, FILM_LENGTH } from '../film/camera.js';
import { renderSoundtrack, liveEars } from '../audio/score.js';
import { clamp, smoothstep } from '../core/math.js';

export function runPlayer({ ui, canvas, camera, draw, renderFilm, roofs, fade }) {
  const flight = new FreeFlight(canvas, roofs);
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

  ui.bind({
    watch,
    toggle,
    fly,
    whale: () => {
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

  addEventListener('pointermove', () => mode === 'film' && wake());
  canvas.addEventListener('pointerup', () => mode === 'film' && toggle());
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('button, a')) return;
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
    } else {
      t += dt;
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
