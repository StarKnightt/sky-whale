// URL options and quality tiers.
//   ?hud=0      no interface at all (recordings, checks)
//   ?q=low|high|film   force a quality tier
//   ?t=12.5     open frozen on that film time
//   ?cam=hero   with ?hud=0, hold on a named still (see film/shots.js)
//   ?clip=ride  with ?hud=0, the scripted ride on the whale's back instead of the film (see ride/clip.js)
const params = new URLSearchParams(location.search);

const isPhone = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent)
  || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900);

const TIERS = {
  low: {
    fftSize: 128, oceanRings: 200, oceanSegments: 224, terrain: 0.6, shadowSize: 2048, whaleShadow: 512,
    cloudSize: [2048, 512], cloudSteps: 48, cloudTakes: 2, plants: 0.35, people: 0.5, birds: 0.5,
    volScale: 3, volSteps: 30, airSteps: 12, volume: [120, 56, 144],
    maxPixels: 1280 * 720, maxDpr: 1.5, msaa: 4,
  },
  high: {
    fftSize: 256, oceanRings: 360, oceanSegments: 420, terrain: 1, shadowSize: 4096, whaleShadow: 1024,
    cloudSize: [4096, 1024], cloudSteps: 80, cloudTakes: 4, plants: 1, people: 1, birds: 1,
    volScale: 2.3, volSteps: 48, airSteps: 18, volume: [192, 96, 240],
    maxPixels: 1920 * 1080, maxDpr: 2, msaa: 4,
  },
  // The film is drawn frame by frame, so it can afford what real time cannot.
  film: {
    fftSize: 512, oceanRings: 640, oceanSegments: 720, terrain: 1.3, shadowSize: 8192, whaleShadow: 2048,
    cloudSize: [8192, 2048], cloudSteps: 128, cloudTakes: 4, plants: 1, people: 1, birds: 1,
    volScale: 2, volSteps: 96, airSteps: 36, volume: [240, 112, 304],
    maxPixels: 3840 * 2160, maxDpr: 1, msaa: 4,
  },
};

const tierName = TIERS[params.get('q')] ? params.get('q') : (isPhone ? 'low' : 'high');

export const config = {
  params,
  isPhone,
  tier: tierName,
  ...TIERS[tierName],
  hud: params.get('hud') !== '0',
  startTime: params.has('t') ? Number(params.get('t')) : null,
  cam: params.get('cam'),
  clip: params.get('clip'),
};
