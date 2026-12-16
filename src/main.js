import * as THREE from 'three/webgpu';
import { config } from './config.js';
import { U } from './core/uniforms.js';
import { World } from './world/world.js';
import { Post } from './post/post.js';
import { cameraAt, placeCamera, fit, FILM_LENGTH } from './film/camera.js';

import { poseAt, bodyPoint, finPointWorld } from './whale/swim.js';
import { hideAll } from './ui/ui.js';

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
  if (!config.hud || config.startTime !== null) hideAll();
  const renderer = await createRenderer();
  const world = new World(renderer);
  let post = null;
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
  await world.build((f, label) => console.log(`[load] ${Math.round(f * 100)}% ${label}`));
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
    u.blur.value = shutter;
    u.time.value = time;
    post.render(world.scene, camera, { output, reset, blend });
  }

  const filmPose = (t) => fit(cameraAt(Math.max(0, Math.min(FILM_LENGTH, t)), camera.aspect), camera.aspect);

  /** The film at time t. `pose` replaces the film camera (stills and close inspection). */
  function renderFilm(t, { shutter = 0.5, pose = null, ...rest } = {}) {
    draw({ time: t, pose: pose || filmPose(t), prevPose: pose || filmPose(t - 1 / 60), shutter: pose ? 0 : shutter, ...rest });
  }

  const gpuDone = () => renderer.backend.device.queue.onSubmittedWorkDone();

  window.__sw = {
    ready: true,
    length: FILM_LENGTH,
    renderer, world, camera, post, THREE, U,
    /** Film frame t as a viewer would see it: the frames before it are played too, so the clouds' history is real. */
    async frame(t, { shutter, cam, run = 14 } = {}) {
      // cam = [x, y, z, lookX, lookY, lookZ, vfov]
      const pose = cam ? { pos: new THREE.Vector3(...cam.slice(0, 3)), look: new THREE.Vector3(...cam.slice(3, 6)), roll: 0, fov: cam[6] || 45 } : null;
      for (let i = run; i >= 0; i--) {
        renderFilm(Math.max(0, t - i / 60), { pose, ...(shutter === undefined ? {} : { shutter }), reset: i === run });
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
          renderFilm(from + (i % 60) / 60, { pose });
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
    cameraAt, poseAt, bodyPoint, finPointWorld,
  };

  if (config.startTime !== null) { renderFilm(config.startTime, { reset: true }); return; }
  let start = null;
  const loop = (stamp) => {
    start ??= stamp;
    renderFilm(((stamp - start) / 1000) % FILM_LENGTH);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

main().catch((err) => {
  console.error(err);
  window.__swError = String(err.stack || err);
});
