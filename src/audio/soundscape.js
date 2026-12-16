// Every sound in the piece, synthesised: wind on the drone, the sea, the town's murmur, gulls, the church bell, and
// the whale: the air it moves and its voice, which is mostly below what you hear and has to be felt. One instrument,
// played two ways: scheduled ahead for the film (rendered offline), or steered live in free flight.
import { rng } from '../core/math.js';

// The loops take a tenth of a second to make. The film's soundtrack makes them while the page loads, and free flight
// plays the same ones, so nothing stalls at the moment the film hands over.
const loops = new Map();
const once = (key, make) => {
  if (!loops.has(key)) loops.set(key, make());
  return loops.get(key);
};

export class Soundscape {
  constructor(ctx, output = ctx.destination) {
    this.ctx = ctx;
    this.rand = rng(909);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 10;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.25;
    this.master = this.gain(0.9);
    // nothing below what a speaker can play, which would only eat the headroom
    const floor = ctx.createBiquadFilter();
    floor.type = 'highpass';
    floor.frequency.value = 26;
    this.master.connect(floor);
    floor.connect(limiter);
    limiter.connect(output);

    this.air = this.gain(1);
    this.air.connect(this.master);

    const reverb = ctx.createConvolver();
    reverb.buffer = once(`room ${ctx.sampleRate}`, () => this.impulse(4.6, 2.6)); // has to match the context's own rate
    this.echo = this.gain(0.3);
    this.echo.connect(reverb);
    const wet = this.gain(0.9);
    reverb.connect(wet);
    wet.connect(this.air);

    this.white = once('white', () => this.noise('white'));
    this.pink = once('pink', () => this.noise('pink'));
    this.brown = once('brown', () => this.noise('brown'));

    // wind: a body, a whistle that rises with speed, and the thump of it on the microphone
    this.wind = this.layer(this.pink, [['bandpass', 420, 0.55]]);
    this.whistle = this.layer(this.pink, [['bandpass', 1500, 2.2]]);
    this.buffet = this.layer(this.brown, [['lowpass', 110, 0.7]]);
    // sea: the constant wash and the hiss of foam
    this.swell = this.layer(this.brown, [['lowpass', 520, 0.6]], true);
    this.hiss = this.layer(this.white, [['highpass', 2600, 0.5], ['lowpass', 7500, 0.5]], true);
    // the whale close by: a weight of slow air
    this.bulk = this.layer(this.brown, [['lowpass', 92, 1.1]], true);
    // people talking in the streets and on the beach, too far off to catch a word
    this.voices = this.layer(once('crowd', () => this.crowd()), [['bandpass', 900, 0.35]], true);
  }

  gain(v) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    return g;
  }

  noise(kind) {
    const { sampleRate } = this.ctx;
    const buf = this.ctx.createBuffer(2, sampleRate * 7, sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let b0 = 0, b1 = 0, b2 = 0, last = 0;
      for (let i = 0; i < d.length; i++) {
        const w = this.rand() * 2 - 1;
        if (kind === 'white') d[i] = w * 0.5;
        else if (kind === 'pink') {
          b0 = 0.99765 * b0 + w * 0.099046;
          b1 = 0.963 * b1 + w * 0.2965164;
          b2 = 0.57 * b2 + w * 1.0526913;
          d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16;
        } else {
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 3.2;
        }
      }
      // cross-fade the ends so the loop has no click
      const n = sampleRate >> 2;
      for (let i = 0; i < n; i++) {
        const f = i / n;
        d[i] = d[i] * f + d[d.length - n + i] * (1 - f);
      }
    }
    return buf;
  }

  impulse(seconds, decay) {
    const { sampleRate } = this.ctx;
    const buf = this.ctx.createBuffer(2, Math.floor(sampleRate * seconds), sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let low = 0;
      for (let i = 0; i < d.length; i++) {
        low += ((this.rand() * 2 - 1) - low) * 0.45;
        d[i] = low * Math.pow(1 - i / d.length, decay) * 0.55;
      }
    }
    return buf;
  }

  /** A looping noise source through some filters, silent until told otherwise. */
  layer(buffer, filters, echoes = false, to = this.air) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = 0.25;
    src.loopEnd = buffer.duration;
    let node = src;
    const made = filters.map(([type, freq, q]) => {
      const f = this.ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      node.connect(f);
      node = f;
      return f;
    });
    const level = this.gain(0);
    node.connect(level);
    level.connect(to);
    if (echoes) level.connect(this.echo);
    src.start(0, this.rand() * 5);
    return { level: level.gain, filter: made[0].frequency };
  }

  /** Eleven seconds of a couple of dozen people talking at once. */
  crowd() {
    const rate = 22050, n = rate * 11, buf = this.ctx.createBuffer(2, n, rate);
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    for (let v = 0; v < 22; v++) {
      const pitch = (this.rand() < 0.5 ? 105 : 190) * (0.85 + this.rand() * 0.4), pan = this.rand();
      let i = (this.rand() * rate) | 0, phase = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
      while (i < n) {
        // a run of syllables, then a breath
        const words = 3 + ((this.rand() * 9) | 0);
        for (let w = 0; w < words && i < n; w++) {
          const len = ((0.09 + this.rand() * 0.16) * rate) | 0;
          const f1 = 320 + this.rand() * 480, f2 = 950 + this.rand() * 1200, p = pitch * (0.9 + this.rand() * 0.3), breath = this.rand() * 0.5;
          const r = 0.975, c1 = 2 * r * Math.cos((6.2832 * f1) / rate), c2 = 2 * r * Math.cos((6.2832 * f2) / rate);
          for (let k = 0; k < len && i < n; k++, i++) {
            phase += p / rate;
            phase -= Math.floor(phase);
            const x = (1 - 2 * phase) * (1 - breath) + (this.rand() * 2 - 1) * breath;
            const y = x * 0.05 + c1 * y1 - r * r * y2, z = x * 0.05 + c2 * z1 - r * r * z2;
            y2 = y1; y1 = y; z2 = z1; z1 = z;
            const e = Math.sin((Math.PI * k) / len), o = (y + z * 0.5) * e * e * 0.13;
            L[i] += o * (1 - pan);
            R[i] += o * pan;
          }
          i += (this.rand() * 0.05 * rate) | 0;
        }
        i += ((0.3 + this.rand() * 1.8) * rate) | 0;
      }
    }
    return buf;
  }

  /**
   * Move the continuous layers toward a state, starting at time `at`.
   * s = { speed 0..1, gust 0..1, sea 0..1, town 0..1, whale 0..1 }
   */
  set(s, at, glide = 0.12) {
    const to = (param, v) => param.setTargetAtTime(v, at, glide);
    to(this.wind.level, (0.055 + s.speed * 0.16) * (0.7 + s.gust * 0.6));
    to(this.wind.filter, 240 + s.speed * 380 + s.gust * 160);
    to(this.whistle.level, s.speed * s.speed * 0.045 * (0.4 + s.gust));
    to(this.whistle.filter, 850 + s.speed * 900 + s.gust * 300);
    to(this.buffet.level, s.speed * 0.1 * s.gust);
    to(this.swell.level, s.sea * (0.2 + 0.1 * s.gust));
    to(this.hiss.level, s.sea * 0.1 * (0.6 + s.gust * 0.8));
    to(this.bulk.level, s.whale * 0.3);
    to(this.voices.level, s.town * 0.85);
  }

  /** Route a one-shot to the mix with a pan position. */
  place(node, pan, to = this.air, echo = 1) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    node.connect(p);
    p.connect(to);
    if (echo > 0 && to === this.air) {
      const e = this.gain(echo);
      p.connect(e);
      e.connect(this.echo);
    }
  }

  burst(at, duration, buffer, offset) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.start(at, offset ?? this.rand() * (buffer.duration - duration - 0.1), duration);
    return src;
  }

  filter(type, freq, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  /** A wave on rock: a thud, then spray raining back down; with `long`, one that runs up the sand. */
  crash(at, loud, pan, long = 1) {
    if (loud < 0.012) return;
    for (const [buffer, type, from, to, attack, length, level] of [
      [this.brown, 'lowpass', 700, 120, 0.09 * long * long, 1.5 * long, 1.0],
      [this.white, 'lowpass', 6000, 700, 0.28 * long * long, 2.6 * long, 0.36],
    ]) {
      const f = this.filter(type, from);
      f.frequency.setValueAtTime(from, at);
      f.frequency.exponentialRampToValueAtTime(to, at + length);
      const g = this.gain(0);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(loud * level, at + attack);
      g.gain.setTargetAtTime(0, at + attack, length * 0.28);
      this.burst(at, length + 0.5, buffer).connect(f).connect(g);
      this.place(g, pan);
    }
  }

  /** A herring gull: a few falling "kyow"s. */
  gull(at, loud, pan, pitch = 1) {
    if (loud < 0.008) return;
    const ctx = this.ctx;
    const notes = 2 + Math.floor(this.rand() * 4);
    let t = at;
    for (let i = 0; i < notes; i++) {
      const long = i === 0 ? 0.34 : 0.17 + this.rand() * 0.1;
      const top = (1250 + this.rand() * 260) * pitch * (1 - i * 0.025);
      const o = ctx.createOscillator(), o2 = ctx.createOscillator();
      o.type = 'sawtooth';
      o2.type = 'triangle';
      for (const [osc, k] of [[o, 1], [o2, 2.01]]) {
        osc.frequency.setValueAtTime(top * 0.66 * k, t);
        osc.frequency.exponentialRampToValueAtTime(top * k, t + long * 0.22);
        osc.frequency.exponentialRampToValueAtTime(top * 0.6 * k, t + long);
      }
      const rasp = ctx.createOscillator(), depth = this.gain(48 * pitch);
      rasp.frequency.value = 38 + this.rand() * 24;
      rasp.connect(depth);
      depth.connect(o.frequency);
      const body = this.filter('bandpass', 2100 * pitch, 2.4);
      const g = this.gain(0);
      const peak = loud * (i === 0 ? 1 : 0.75 - i * 0.06);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.035);
      g.gain.linearRampToValueAtTime(peak * 0.6, t + long * 0.7);
      g.gain.linearRampToValueAtTime(0, t + long);
      const half = this.gain(0.45);
      o.connect(body);
      o2.connect(half).connect(body);
      body.connect(g);
      this.place(g, pan);
      for (const n of [o, o2, rasp]) {
        n.start(t);
        n.stop(t + long + 0.02);
      }
      t += long + 0.05 + this.rand() * 0.09;
    }
  }

  /** Something passing close: air rushing, or a sheet of water over the lens. */
  whoosh(at, loud, pan, length = 0.9, bright = 1400) {
    const f = this.filter('bandpass', 300, 0.9);
    f.frequency.setValueAtTime(260, at);
    f.frequency.exponentialRampToValueAtTime(bright, at + length * 0.5);
    f.frequency.exponentialRampToValueAtTime(220, at + length);
    const g = this.gain(0);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + length * 0.5);
    g.gain.linearRampToValueAtTime(0, at + length);
    this.burst(at, length + 0.05, this.pink).connect(f).connect(g);
    this.place(g, pan, this.air, 0.5);
  }

  /**
   * The whale's voice. A very low tone carries it; on top sits a moan with a throat's formants that slides as it goes,
   * all of it swimming in echo off the hills. kind: 0 low call, 1 rising moan, 2 falling moan.
   */
  song(at, length, loud, pan, kind) {
    if (loud < 0.01) return;
    const ctx = this.ctx, end = at + length;
    const voice = this.gain(0);
    voice.gain.setValueAtTime(0, at);
    const level = loud * 0.36;
    voice.gain.linearRampToValueAtTime(level, at + length * 0.3);
    voice.gain.setValueAtTime(level, at + length * 0.62);
    voice.gain.linearRampToValueAtTime(0, end);
    const base = [46, 58, 74][kind] * (0.97 + this.rand() * 0.06), last = [41, 92, 47][kind];
    const glide = (param, k) => {
      param.setValueAtTime(base * k, at);
      param.setTargetAtTime(base * k * 1.07, at, length * 0.12);
      param.setTargetAtTime(last * k, at + length * 0.36, length * 0.2);
    };
    // the part you feel
    const sub = ctx.createOscillator(), subLevel = this.gain(0.62);
    glide(sub.frequency, 1);
    sub.connect(subLevel).connect(voice);
    // the part you hear
    const throat = this.filter('lowpass', 420, 1.2);
    throat.frequency.setValueAtTime(240, at);
    throat.frequency.linearRampToValueAtTime([420, 900, 620][kind], at + length * 0.45);
    throat.frequency.linearRampToValueAtTime(220, end);
    const wobble = ctx.createOscillator(), sway = this.gain(base * 0.035);
    wobble.frequency.value = 3.1 + this.rand() * 1.4;
    wobble.connect(sway);
    const made = [sub, wobble];
    for (const [k, level, type] of [[2, 0.3, 'sawtooth'], [3.01, 0.16, 'triangle'], [4.02, 0.12, 'sawtooth'], [6.03, 0.05, 'triangle']]) {
      const o = ctx.createOscillator(), g = this.gain(level);
      o.type = type;
      glide(o.frequency, k);
      sway.connect(o.frequency);
      o.connect(g).connect(throat);
      made.push(o);
    }
    const nose = this.filter('peaking', 310, 3);
    nose.gain.value = 9;
    throat.connect(nose).connect(voice);
    this.place(voice, pan, this.air, 1.5);
    for (const o of made) { o.start(at); o.stop(end + 0.05); }
  }

  /** A flock going up all at once. */
  wings(at, length, loud, pan) {
    for (let t = 0; t < length; t += 0.012 + this.rand() * 0.03) {
      const g = this.gain(0), e = Math.sin(Math.PI * Math.pow(t / length, 0.45));
      g.gain.setValueAtTime(0, at + t);
      g.gain.linearRampToValueAtTime(loud * e * (0.25 + this.rand() * 0.75), at + t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0003, at + t + 0.055);
      this.burst(at + t, 0.06, this.pink).connect(this.filter('bandpass', 500 + this.rand() * 1100, 1.1)).connect(g);
      this.place(g, pan + (this.rand() - 0.5) * 0.7, this.air, 0.25);
    }
  }

  /** The village church, a little way off. */
  bell(at, loud, pan) {
    for (const [ratio, level, decay] of [[0.5, 0.55, 4.6], [1, 1, 3.4], [1.19, 0.55, 2.4], [1.5, 0.3, 1.7], [2.0, 0.45, 1.3], [2.66, 0.16, 0.55], [3.01, 0.1, 0.4]]) {
      const o = this.ctx.createOscillator();
      o.frequency.value = 311 * ratio * (1 + (this.rand() - 0.5) * 0.004);
      const g = this.gain(0);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(loud * level, at + 0.006);
      g.gain.setTargetAtTime(0, at + 0.006, decay * 0.45);
      o.connect(g);
      this.place(g, pan, this.air, 0.6);
      o.start(at);
      o.stop(at + decay * 2.4);
    }
  }

  /** A small boat's diesel, thudding past. */
  engine(at, length, loud, pan) {
    for (let t = 0; t < length; t += 0.095) {
      const swell = Math.sin((t / length) * Math.PI);
      const g = this.gain(0);
      g.gain.setValueAtTime(loud * swell * (0.8 + this.rand() * 0.4), at + t);
      g.gain.exponentialRampToValueAtTime(0.0003, at + t + 0.07);
      this.burst(at + t, 0.08, this.brown).connect(this.filter('lowpass', 210, 1.4)).connect(g);
      this.place(g, pan, this.air, 0);
    }
  }
}
