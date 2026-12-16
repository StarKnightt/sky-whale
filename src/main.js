import * as THREE from 'three/webgpu';
import { config } from './config.js';
import { U } from './core/uniforms.js';
import { SUN_V } from './core/env.js';
import { smoothstep } from './core/math.js';
import { World } from './world/world.js';
import { Post } from './post/post.js';
import { cameraAt, placeCamera, fit, FILM_LENGTH } from './film/camera.js';
import { poseAt, bodyPoint, finPointWorld } from './whale/swim.js';
import { SHOTS } from './film/shots.js';
import { createRecorder } from './film/record.js';
import { renderSoundtrack, renderRideSound, toWav } from './audio/score.js';
import { createUI, showFallback, hideAll } from './ui/ui.js';
import { runPlayer } from './ui/player.js';
import { swim } from './whale/swim.js';
import { makeClip, CLIP_LENGTH, CLIP_SHOTS, CLIP_GULLS } from './ride/clip.js';
import { viewAt } from './ride/camera.js';
import { Ride, command } from './ride/flight.js';
import { launch } from './ride/launch.js';

const canvas = document.getElementById('view');
const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 26000);
const prevCamera = camera.clone();

async function createRenderer() {
  if (!navigator.gpu) throw new Error('no-webgpu');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no-webgpu');
  const requiredLimits = {};
  for (const [key, want] of [['maxSampledTexturesPerShaderStage', 24], ['maxTextureDimension2D', 8192]]) {
    requiredLimits[key] = Math.min(want, adapter.limits[key]);
  }
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', requiredLimits });
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) throw new Error('no-webgpu');
  const info = renderer.backend.device.adapterInfo;
  console.log(`[sky whale] gpu: ${info?.vendor} ${info?.architecture} ${info?.description || ''} · tier ${config.tier}`);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  return renderer;
}

async function main() {
  const ui = config.hud && config.startTime === null ? createUI() : null;
  if (!ui) hideAll();
  let renderer;
  try {
    renderer = await createRenderer();
  } catch (err) {
    if (String(err.message) !== 'no-webgpu') throw err;
    showFallback();
    return;
  }
  const world = new World(renderer);
  let post = null;
  // shrinks the picture on machines that cannot hold the frame rate
  let scale = 1;

  const resize = () => {
    const cssW = window.innerWidth, cssH = window.innerHeight;
    let w = cssW * Math.min(devicePixelRatio, config.maxDpr), h = cssH * Math.min(devicePixelRatio, config.maxDpr);
    const k = Math.min(1, Math.sqrt(config.maxPixels / (w * h))) * scale;
    w = Math.max(2, Math.round(w * k));
    h = Math.max(2, Math.round(h * k));
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    camera.aspect = prevCamera.aspect = cssW / cssH;
    post.setSize(w, h);
  };
  await world.build((f, label) => {
    console.log(`[load] ${Math.round(f * 100)}% ${label}`);
    ui?.loading(f, label);
  });
  post = new Post(renderer, world);
  resize();
  addEventListener('resize', resize);
  const u = post.u;

  function draw({ time, pose, prevPose = pose, shutter = 0, output = null, reset = false, blend, free = false }) {
    U.time.value = time;
    placeCamera(camera, pose);
    placeCamera(prevCamera, prevPose);
    U.camPos.value.copy(camera.position);
    world.update(time, camera, free);
    const e = camera.matrixWorld.elements;
    u.cam.value.copy(camera.position);
    u.right.value.set(e[0], e[1], e[2]);
    u.up.value.set(e[4], e[5], e[6]);
    u.fwd.value.set(-e[8], -e[9], -e[10]);
    const th = Math.tan((camera.fov * Math.PI) / 360);
    u.tanh.value.set(th * camera.aspect, th);
    u.prevVP.value.multiplyMatrices(prevCamera.projectionMatrix, prevCamera.matrixWorldInverse);
    u.ride.value = pose.rig && prevPose.rig ? 1 : 0;
    if (u.ride.value) {
      u.rideInv.value.copy(pose.rig).invert();
      u.rideVP.value.multiplyMatrices(u.prevVP.value, prevPose.rig).multiply(u.rideInv.value);
    }
    post.air.u.inside.value.set(u.ride.value, pose.rig ? smoothstep(-13, 8, world.air.cloud(camera.position.x, camera.position.y, camera.position.z)) : 0);
    u.blur.value = shutter;
    u.time.value = time;
    // metered as a camera would: it stops down as it turns into the sun. Only the view decides, so any frame can be drawn alone
    const into = u.fwd.value.dot(SUN_V);
    u.exposure.value = 1 - 0.42 * smoothstep(0.1, 0.92, into);
    post.render(world.scene, camera, { output, reset, blend });
  }

  const filmPose = (t) => fit(cameraAt(Math.max(0, Math.min(FILM_LENGTH, t)), camera.aspect), camera.aspect);

  /** The film at time t. `pose` replaces the film camera (stills and close inspection). */
  function renderFilm(t, { shutter = 0.5, pose = null, ...rest } = {}) {
    draw({ time: t, pose: pose || filmPose(t), prevPose: pose || filmPose(t - 1 / 60), shutter: pose ? 0 : shutter, ...rest });
  }

  // ?clip=ride: the scripted ride in place of the film, through everything the film uses (stills, checks, the recorder)
  let clip = null;
  const rideClip = () => (clip ??= makeClip(world.air));
  function renderRide(t, { shutter = 0.5, pose = null, mix = 0, ...rest } = {}) {
    const ride = rideClip(), at = (u) => fit(viewAt(ride, u, mix), camera.aspect);
    swim.by = ride;
    draw({ time: t, pose: pose || at(t), prevPose: pose || at(t - 1 / 60), shutter: pose ? 0 : shutter, ...rest });
  }
  const riding = config.clip === 'ride';
  const renderShow = riding ? renderRide : renderFilm;

  const gpuDone = () => renderer.backend.device.queue.onSubmittedWorkDone();

  window.__sw = {
    ready: true,
    length: riding ? CLIP_LENGTH : FILM_LENGTH,
    renderer, world, camera, post, THREE, U,
    /** Film frame t as a viewer would see it: the frames before it are played too, so the clouds' history is real. */
    async frame(t, { shutter, cam, run = 14, mix } = {}) {
      // cam = [x, y, z, lookX, lookY, lookZ, vfov]
      const pose = cam ? { pos: new THREE.Vector3(...cam.slice(0, 3)), look: new THREE.Vector3(...cam.slice(3, 6)), roll: 0, fov: cam[6] || 45 } : null;
      for (let i = run; i >= 0; i--) {
        renderShow(Math.max(0, t - i / 60), { pose, mix, ...(shutter === undefined ? {} : { shutter }), reset: i === run });
        if (i % 4 === 0) await gpuDone();
      }
      await gpuDone();
    },
    /** Average frame time over a stretch of the film, in ms, with two frames in flight as a browser runs it. */
    async bench(from = 0, frames = 60, cam = null) {
      const pose = cam ? { pos: new THREE.Vector3(...cam.slice(0, 3)), look: new THREE.Vector3(...cam.slice(3, 6)), roll: 0, fov: cam[6] || 45 } : null;
      const flight = [];
      const run = async (n) => {
        for (let i = 0; i < n; i++) {
          renderShow(from + (i % 60) / 60, { pose });
          flight.push(gpuDone());
          if (flight.length > 2) await flight.shift();
        }
        await Promise.all(flight.splice(0));
      };
      // settle first: shader compiles and the clocks coming up are not frame time
      await run(30);
      const start = performance.now();
      await run(frames);
      return (performance.now() - start) / frames;
    },
    renderFilm,
    /** The film's soundtrack as WAV bytes. */
    async soundtrack() { return toWav(await (riding ? renderRideSound(rideClip(), CLIP_LENGTH, 48000, CLIP_GULLS) : renderSoundtrack(48000))); },
    /** One frame through the offline recording path, for tools/record.mjs. */
    record: createRecorder({ renderer, post, camera, prevCamera, renderFilm: renderShow }),
    cameraAt, poseAt, bodyPoint, finPointWorld, swim, rideClip, viewAt, Ride, launch, command,
  };

  if (config.startTime !== null) { renderShow(config.startTime, { reset: true }); return; }

  // keep the frame rate: drop resolution when frames run long, take it back when there is room
  let frames = 0, since = performance.now(), good = 0;
  const watchRate = (now) => {
    if (++frames === 45) {
      const ms = (now - since) / frames;
      frames = 0;
      since = now;
      if (document.hidden || ms > 200) good = 0;
      else if (ms > 21 && scale > 0.5) { scale = Math.max(0.5, scale - 0.12); good = 0; resize(); }
      else if (ms < 17.5 && scale < 1) {
        if (++good >= 6) { scale = Math.min(1, scale + 0.08); good = 0; resize(); }
      } else good = 0;
    }
    requestAnimationFrame(watchRate);
  };

  if (ui) {
    // shaders compile the first time they are drawn: do that while the loading screen is still up
    for (const t of [0, 14, 30, 55]) {
      renderFilm(t, { shutter: 0, reset: true });
      await gpuDone();
    }
    requestAnimationFrame(watchRate);
    runPlayer({ ui, canvas, camera, draw, renderFilm, roofs: world.heights.at, air: world.air, gulls: () => world.birds.alarm, fade: (v) => { u.fadeIn.value = v; }, veil: (v) => { u.veil.value = v; } });
    return;
  }
  // ?hud=0: just the film (or the ride), over and over, for screen recording. ?cam=name holds on one moment of it.
  const shots = riding ? CLIP_SHOTS : SHOTS;
  let start = null, held = shots[config.cam] !== undefined ? { t: shots[config.cam], at: 0, rate: 0 } : null;
  const now = () => (held ? held.t + ((performance.now() - held.at) / 1000) * held.rate : 0);
  window.__worldTaste = {
    ready: true,
    cameras: Object.keys(shots),
    setCamera(name) { held = { t: shots[name], at: performance.now(), rate: 0 }; },
    setTimeScale(rate) { held = { t: now(), at: performance.now(), rate }; },
  };
  const loop = (stamp) => {
    start ??= stamp;
    renderShow(held ? now() : ((stamp - start) / 1000) % window.__sw.length);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

main().catch((err) => {
  console.error(err);
  window.__swError = String(err.stack || err);
});
