import { clamp } from '../core/math';
import { WATERFALL_SITES } from '../world/worldConfig';

/**
 * Pure WebAudio procedural natural soundscape (wind, ocean surf, waterfall roar, underwater resonance).
 * Zero external audio files; off by default until enabled by user.
 */
export class PrimordialSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private surfGain: GainNode | null = null;
  private fallGain: GainNode | null = null;
  private uwGain: GainNode | null = null;
  private enabled = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    if (!this.enabled) {
      this.start();
      return true;
    } else {
      this.stop();
      return false;
    }
  }

  private start(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      const len = this.ctx.sampleRate * 3;
      const noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = clamp((b0 + b1 + b2) * 1.4, -1, 1);
      }

      const makeLoop = (freq: number, q: number, type: BiquadFilterType) => {
        const src = this.ctx!.createBufferSource();
        src.buffer = noiseBuf;
        src.loop = true;
        const filter = this.ctx!.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = freq;
        filter.Q.value = q;
        const gain = this.ctx!.createGain();
        gain.gain.value = 0;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain!);
        src.start();
        return { filter, gain };
      };

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.25;
      this.masterGain.connect(this.ctx.destination);

      const wind = makeLoop(320, 1.2, 'bandpass');
      this.windFilter = wind.filter;
      this.windGain = wind.gain;

      const surf = makeLoop(210, 0.6, 'lowpass');
      this.surfGain = surf.gain;

      const fall = makeLoop(560, 0.7, 'lowpass');
      this.fallGain = fall.gain;

      const uw = makeLoop(95, 2.2, 'lowpass');
      this.uwGain = uw.gain;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.enabled = true;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.28, this.ctx.currentTime, 0.2);
    }
  }

  private stop(): void {
    this.enabled = false;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    }
  }

  public update(x: number, y: number, z: number, speed: number, timeSec: number): void {
    if (!this.enabled || !this.ctx || !this.windGain || !this.windFilter || !this.surfGain || !this.fallGain || !this.uwGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const isUnder = y < 0;

    if (isUnder) {
      this.windGain.gain.setTargetAtTime(0.0, now, 0.15);
      this.surfGain.gain.setTargetAtTime(0.02, now, 0.15);
      this.fallGain.gain.setTargetAtTime(0.0, now, 0.15);
      this.uwGain.gain.setTargetAtTime(0.45, now, 0.15);
      return;
    }

    this.uwGain.gain.setTargetAtTime(0.0, now, 0.15);

    const speedNorm = clamp(speed / 450, 0, 1);
    const windVol = 0.05 + speedNorm * 0.26;
    const windFreq = 220 + speedNorm * 620 + clamp(y / 3000, 0, 1) * 180;
    this.windGain.gain.setTargetAtTime(windVol, now, 0.12);
    this.windFilter.frequency.setTargetAtTime(windFreq, now, 0.12);

    const seaProx = 1 - clamp(y / 320, 0, 1);
    const wavePulse = 0.65 + 0.35 * Math.sin(timeSec * 0.85);
    this.surfGain.gain.setTargetAtTime(seaProx * 0.28 * wavePulse, now, 0.2);

    const dFall = Math.hypot(x - WATERFALL_SITES.oceanMega.bottomX, z - WATERFALL_SITES.oceanMega.bottomZ, y - 350);
    const fallProx = 1 - clamp(dFall / 4500, 0, 1);
    this.fallGain.gain.setTargetAtTime(fallProx * fallProx * 0.48, now, 0.15);
  }
}
