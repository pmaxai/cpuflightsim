import { FLEET } from './aircraft';
import { stalled, type State } from './flight';

/*
 * Everything heard is made on the spot by the browser's audio engine: no files to download and
 * next to no work for the processor. Browsers only allow sound after a key or a click.
 */
type Engine = 'piston' | 'turboprop' | 'jet' | 'rotor';
const ENGINES: Engine[] = ['piston', 'piston', 'jet', 'jet', 'piston', 'turboprop', 'jet', 'jet', 'turboprop', 'rotor', 'jet']; // as FLEET
const SIZE = [1, 1.25, 1, 1, 0.8, 1, 1.4, 0.9, 0.75, 1, 0.85]; // pitch of the engine's note

export interface Sound {
  wake(): void;                                   // call from a key or click
  update(s: State, inside: boolean, quiet: boolean, agl: number): void;
}

export function createSound(volume: () => number): Sound {
  let ctx: AudioContext | undefined;
  let nodes: ReturnType<typeof build> | undefined;
  let last: State | undefined, gear = 1, flaps = 0, airborne = false, crashed = false, beeped = 0, callout = 0;
  let nextBeep = 0;

  function build(c: AudioContext) {
    const master = c.createGain();
    master.connect(c.destination);
    const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), data = noise.getChannelData(0);
    for (let i = 0, brown = 0; i < data.length; i++) data[i] = brown = (brown + (Math.random() * 2 - 1) * 0.12) / 1.02;
    const loop = (type: BiquadFilterType, frequency: number) => {
      const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
      source.buffer = noise;
      source.loop = true;
      filter.type = type;
      filter.frequency.value = frequency;
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(master);
      source.start(0, Math.random() * 2);
      return { filter, gain };
    };
    const tone = (type: OscillatorType) => {
      const osc = c.createOscillator(), filter = c.createBiquadFilter(), gain = c.createGain();
      osc.type = type;
      filter.type = 'lowpass';
      gain.gain.value = 0;
      osc.connect(filter).connect(gain).connect(master);
      osc.start();
      return { osc, filter, gain };
    };
    // the thump of rotor blades: noise made louder and softer fourteen times a second
    const chop = loop('lowpass', 420), beat = c.createOscillator(), depth = c.createGain();
    beat.type = 'sawtooth';
    beat.frequency.value = 14;
    depth.gain.value = 0;
    beat.connect(depth).connect(chop.gain.gain);
    beat.start();
    return { chop, depth, master, noise, wind: loop('bandpass', 500), rumble: loop('lowpass', 160), roar: loop('lowpass', 900), low: tone('sawtooth'), high: tone('square'), whine: tone('sine'), horn: tone('square') };
  }

  /** A short burst of noise or a tone, fading away. */
  function burst(c: AudioContext, seconds: number, loud: number, frequency: number, kind: 'noise' | OscillatorType = 'noise', delay = 0) {
    const gain = c.createGain(), t = c.currentTime + delay;
    gain.gain.setValueAtTime(loud, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    gain.connect(nodes!.master);
    if (kind === 'noise') {
      const source = c.createBufferSource(), filter = c.createBiquadFilter();
      source.buffer = nodes!.noise;
      filter.type = 'lowpass';
      filter.frequency.value = frequency;
      source.connect(filter).connect(gain);
      source.start(t, Math.random(), seconds);
    } else {
      const osc = c.createOscillator();
      osc.type = kind;
      osc.frequency.value = frequency;
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + seconds);
    }
  }

  return {
    wake() {
      try {
        if (!ctx) {
          ctx = new AudioContext();
          nodes = build(ctx);
        }
        if (ctx.state === 'suspended') void ctx.resume();
      } catch { /* no sound then */ }
    },
    update(s, inside, quiet, agl) {
      if (!ctx || !nodes) return;
      const c = ctx, t = c.currentTime;
      const to = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, 0.08);
      to(nodes.master.gain, quiet ? 0 : volume());
      const craft = FLEET[s.plane], kind = ENGINES[s.plane], note = SIZE[s.plane], cabin = inside ? 0.7 : 1;
      const thr = s.thr * (s.fuel === 0 ? 0 : s.power ?? 1), alive = s.crashed ? 0 : 1;
      let low = 0, high = 0, whine = 0, roar = 0;
      if (kind === 'piston') {
        const f = (38 + thr * 62 + Math.min(30, s.airspeed * 0.25)) * note;
        to(nodes.low.osc.frequency, f);
        to(nodes.high.osc.frequency, f * 1.5);
        to(nodes.low.filter.frequency, 200 + thr * 600);
        to(nodes.high.filter.frequency, 200 + thr * 300);
        low = 0.1 + thr * 0.16;
        high = 0.02 + thr * 0.04;
        roar = 0.1 + thr * 0.3;
        if (s.plane === 4 && thr < 0.02) low = high = roar = 0; // the glider's engine is off
      } else if (kind === 'turboprop') {
        const f = (62 + thr * 34) * note;
        to(nodes.low.osc.frequency, f);
        to(nodes.high.osc.frequency, f * 2.02);
        to(nodes.low.filter.frequency, 350 + thr * 500);
        to(nodes.high.filter.frequency, 600);
        to(nodes.whine.osc.frequency, 900 + thr * 900);
        low = 0.12 + thr * 0.14;
        high = 0.03 + thr * 0.05;
        whine = 0.008 + thr * 0.012;
        roar = 0.15 + thr * 0.35;
      } else if (kind === 'rotor') {
        to(nodes.whine.osc.frequency, 1150 + thr * 250);
        whine = 0.012;
        roar = 0.15;
        to(nodes.roar.filter.frequency, 500);
      } else {
        to(nodes.whine.osc.frequency, (420 + thr * 1500) * note);
        roar = 0.2 + thr * 0.9 + (s.afterburner && thr > 0.9 ? 0.8 : 0);
        whine = 0.012 + thr * 0.02;
        to(nodes.roar.filter.frequency, 300 + thr * 1100 + (s.afterburner ? 700 : 0));
      }
      if (kind !== 'jet' && kind !== 'rotor') to(nodes.roar.filter.frequency, 250 + thr * 500);
      to(nodes.low.gain.gain, low * cabin * alive);
      to(nodes.high.gain.gain, high * cabin * alive);
      to(nodes.whine.gain.gain, whine * cabin * alive);
      to(nodes.roar.gain.gain, roar * cabin * alive);
      const beat = kind === 'rotor' && alive ? (s.airborne ? 0.6 + thr * 0.8 : 0.4) * cabin : 0;
      to(nodes.chop.gain.gain, beat);
      to(nodes.depth.gain, beat * 0.9);
      // the air rushing past, louder with speed and with everything that hangs out
      const drag = 1 + s.flaps * 0.25 + (s.gear > 0.5 && craft.long ? 0.3 : 0) + (s.braking ? 0.5 : 0);
      to(nodes.wind.gain.gain, alive * Math.min(1.2, (s.airspeed / 130) ** 2 * drag) * (inside ? 0.8 : 1));
      to(nodes.wind.filter.frequency, 300 + Math.min(1400, s.airspeed * 6));
      const speed = Math.hypot(s.vel[0], s.vel[2]);
      to(nodes.rumble.gain.gain, !s.airborne && alive ? Math.min(1.6, speed / 40) : 0);

      // the glider's variometer: beeps that rise and quicken in a climb, a low tone in heavy sink
      if (s.plane === 4 && s.airborne && alive && !quiet) {
        const climb = s.vel[1];
        if (climb > 0.2 && t > nextBeep) {
          burst(c, 0.09, 0.09, 600 + Math.min(climb, 6) * 130, 'sine');
          nextBeep = t + Math.max(0.16, 0.55 - climb * 0.09);
        } else if (climb < -2.5 && t > nextBeep) {
          burst(c, 0.3, 0.05, 300, 'sine');
          nextBeep = t + 0.9;
        }
      }

      // stall horn
      nodes.horn.osc.frequency.value = 660;
      nodes.horn.filter.frequency.value = 2000;
      nodes.horn.gain.gain.setTargetAtTime(alive && !quiet && stalled(s) && t % 0.4 < 0.25 ? 0.12 : 0, t, 0.01);

      // things that just happened (a new flight makes no noise about the old one)
      if (last !== undefined && (s === last || Math.hypot(s.x - last.x, s.z - last.z) < 200) && !quiet) {
        if (airborne && !s.airborne && !s.crashed) { // the tyres
          burst(c, 0.25, 0.9, 1800);
          burst(c, 0.5, 1.2, 250);
        }
        if (s.crashed && !crashed) {
          burst(c, 1.6, 3, 900);
          burst(c, 0.7, 2, 200);
        }
        if (craft.long && (s.gear > 0.02) !== (gear > 0.02)) burst(c, 0.3, 0.6, 400);
        if (craft.long && (s.gear < 0.98) !== (gear < 0.98)) burst(c, 0.3, 0.6, 400);
        if (s.flaps !== flaps) burst(c, 0.35, 0.25, 700);
        // heavy aircraft count down the last metres with beeps, higher as the ground comes near
        const mark = craft.long && s.airborne && s.vel[1] < -0.5 ? [50, 30, 20, 10, 5].filter(h => agl < h).length : 0;
        if (mark > callout && t - beeped > 0.2) {
          burst(c, 0.16, 0.14, 500 + mark * 130, 'sine');
          beeped = t;
        }
        callout = mark;
      }
      last = s;
      gear = s.gear;
      flaps = s.flaps;
      airborne = s.airborne;
      crashed = s.crashed;
    },
  };
}
