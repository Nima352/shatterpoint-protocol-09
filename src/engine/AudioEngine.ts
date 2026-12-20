import type { GraphicsSettings, WeaponId } from '../types/game';
import type { BarrelModId } from '../types/progression';

export interface SpatialVec3 {
  x: number;
  y: number;
  z: number;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private chronoFilter: BiquadFilterNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientOscA: OscillatorNode | null = null;
  private ambientOscB: OscillatorNode | null = null;

  // Continuous Rail-Lance capacitor charge synth
  private railChargeOsc: OscillatorNode | null = null;
  private railChargeGain: GainNode | null = null;

  private initialized = false;
  private muted = false;
  private spatialAudioEnabled = true;
  private chronoFactor = 0;

  private masterVol = 0.78;
  private sfxVol = 0.88;
  private ambientVol = 0.42;
  private commsVol = 0.85;
  private userGestureUnlocked = false;
  private onContextReady?: (ctx: AudioContext, masterGain: GainNode) => void;

  public setOnContextReady(cb: (ctx: AudioContext, masterGain: GainNode) => void): void {
    this.onContextReady = cb;
    if (this.ctx && this.masterGain && this.initialized) {
      cb(this.ctx, this.masterGain);
    }
  }

  public unlockFromUserGesture(): void {
    this.userGestureUnlocked = true;
    this.init();
  }

  public getCommsVolume(): number {
    return this.commsVol;
  }

  public init(): void {
    if (!this.userGestureUnlocked) {
      // Do not instantiate AudioContext prior to a user gesture (prevents browser autoplay warnings)
      return;
    }
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.masterVol;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 18500;
      filter.Q.value = 0.9;

      const sfx = ctx.createGain();
      sfx.gain.value = this.sfxVol;

      const ambient = ctx.createGain();
      ambient.gain.value = this.ambientVol * 0.22;

      // Procedural Brutalist Hall Convolution Reverb (60m concrete/obsidian chamber)
      const reverb = ctx.createConvolver();
      reverb.buffer = this.createBrutalistHallImpulse(ctx, 1.45, 2.8);
      const revSend = ctx.createGain();
      revSend.gain.value = this.spatialAudioEnabled ? 0.3 : 0.08;

      sfx.connect(filter);
      sfx.connect(revSend);
      revSend.connect(reverb);
      reverb.connect(filter);
      ambient.connect(filter);
      filter.connect(master);
      master.connect(ctx.destination);

      this.masterGain = master;
      this.sfxGain = sfx;
      this.ambientGain = ambient;
      this.chronoFilter = filter;
      this.reverbNode = reverb;
      this.reverbSend = revSend;
      this.noiseBuffer = this.createWhiteNoiseBuffer(ctx, 1.6);

      this.startAmbientDrone(ctx, ambient);
      this.initRailChargeSynth(ctx, sfx);
      this.initialized = true;
      if (this.onContextReady) {
        this.onContextReady(ctx, master);
      }
    } catch {
      // AudioContext unavailable in restricted environments
    }
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private createBrutalistHallImpulse(
    ctx: AudioContext,
    durationSec: number,
    decay: number
  ): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const impulse = ctx.createBuffer(2, length, sampleRate);
    // Crisp architectural early reflections (simulating 60m walls & 18m vaulted ceiling)
    const earlyTaps = [0.018, 0.034, 0.052, 0.078, 0.112];

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        const white = Math.random() * 2 - 1;
        // Progressive high-frequency concrete damping in the reverb tail
        const alpha = 0.25 + (1 - t) * 0.55;
        lp = lp + alpha * (white - lp);
        data[i] = lp * env * 0.42;
      }
      for (let tapIdx = 0; tapIdx < earlyTaps.length; tapIdx++) {
        const offset = Math.floor((earlyTaps[tapIdx] + ch * 0.004) * sampleRate);
        if (offset < length) {
          data[offset] += (0.45 / (tapIdx + 1)) * (tapIdx % 2 === 0 ? 1 : -1);
        }
      }
    }
    return impulse;
  }

  private startAmbientDrone(ctx: AudioContext, dest: GainNode): void {
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 46;

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 69.2;

    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 140;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.4;

    oscA.connect(droneFilter);
    oscB.connect(droneFilter);
    droneFilter.connect(subGain);
    subGain.connect(dest);

    oscA.start();
    oscB.start();
    this.ambientOscA = oscA;
    this.ambientOscB = oscB;
  }

  private initRailChargeSynth(ctx: AudioContext, dest: GainNode): void {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 180;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 920;
    filter.Q.value = 3.2;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start();
    this.railChargeOsc = osc;
    this.railChargeGain = gain;
  }

  public updateListener(pos: SpatialVec3, forward: SpatialVec3, up: SpatialVec3): void {
    if (!this.ctx || !this.initialized) return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;
    try {
      if (listener.positionX) {
        listener.positionX.setValueAtTime(pos.x, now);
        listener.positionY.setValueAtTime(pos.y, now);
        listener.positionZ.setValueAtTime(pos.z, now);
        listener.forwardX.setValueAtTime(forward.x, now);
        listener.forwardY.setValueAtTime(forward.y, now);
        listener.forwardZ.setValueAtTime(forward.z, now);
        listener.upX.setValueAtTime(up.x, now);
        listener.upY.setValueAtTime(up.y, now);
        listener.upZ.setValueAtTime(up.z, now);
      } else {
        listener.setPosition(pos.x, pos.y, pos.z);
        listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
      }
    } catch {
      // ignore unsupported listener param transitions
    }
  }

  private getOutputNode(worldPos?: SpatialVec3, cleanupDelaySec = 1.4): AudioNode | null {
    if (!this.ctx || !this.sfxGain) return null;
    if (!worldPos || !this.spatialAudioEnabled) return this.sfxGain;

    try {
      const panner = this.ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2.8;
      panner.maxDistance = 68;
      panner.rolloffFactor = 1.15;
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 360;
      const now = this.ctx.currentTime;
      if (panner.positionX) {
        panner.positionX.setValueAtTime(worldPos.x, now);
        panner.positionY.setValueAtTime(worldPos.y, now);
        panner.positionZ.setValueAtTime(worldPos.z, now);
      } else {
        panner.setPosition(worldPos.x, worldPos.y, worldPos.z);
      }
      panner.connect(this.sfxGain);
      if (this.reverbSend) {
        panner.connect(this.reverbSend);
      }
      window.setTimeout(() => {
        try {
          panner.disconnect();
        } catch {
          // ignore
        }
      }, Math.max(250, cleanupDelaySec * 1000));
      return panner;
    } catch {
      return this.sfxGain;
    }
  }

  public applySettings(settings: GraphicsSettings): void {
    this.masterVol = settings.masterVolume;
    this.sfxVol = settings.sfxVolume;
    this.ambientVol = settings.ambientVolume;
    this.commsVol = settings.commsVolume ?? 0.85;
    this.spatialAudioEnabled = settings.spatialAudioEnabled;
    this.syncGains();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncGains();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private syncGains(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVol, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.03);
    this.ambientGain.gain.setTargetAtTime(this.ambientVol * 0.22, now, 0.05);
    if (this.reverbSend) {
      this.reverbSend.gain.setTargetAtTime(
        this.spatialAudioEnabled ? 0.3 * (1 - this.chronoFactor * 0.45) : 0.04,
        now,
        0.05
      );
    }
  }

  public setChronoFactor(factor: number): void {
    this.chronoFactor = Math.max(0, Math.min(1, factor));
    if (!this.ctx || !this.chronoFilter) return;
    const now = this.ctx.currentTime;
    const targetFreq = 18500 * Math.pow(0.048, this.chronoFactor);
    this.chronoFilter.frequency.setTargetAtTime(targetFreq, now, 0.05);
    this.chronoFilter.Q.setTargetAtTime(0.9 + this.chronoFactor * 2.4, now, 0.05);
    if (this.ambientOscA && this.ambientOscB) {
      this.ambientOscA.frequency.setTargetAtTime(46 * (1 - this.chronoFactor * 0.32), now, 0.08);
      this.ambientOscB.frequency.setTargetAtTime(69.2 * (1 - this.chronoFactor * 0.32), now, 0.08);
    }
    if (this.reverbSend) {
      this.reverbSend.gain.setTargetAtTime(
        this.spatialAudioEnabled ? 0.3 * (1 - this.chronoFactor * 0.45) : 0.04,
        now,
        0.05
      );
    }
  }

  public setRailChargeTone(charge: number): void {
    if (!this.ctx || !this.railChargeOsc || !this.railChargeGain) return;
    const now = this.ctx.currentTime;
    if (charge <= 0.02) {
      this.railChargeGain.gain.setTargetAtTime(0.0001, now, 0.03);
    } else {
      const pitch = (210 + charge * 1340) * (1 - this.chronoFactor * 0.25);
      this.railChargeOsc.frequency.setTargetAtTime(pitch, now, 0.025);
      this.railChargeGain.gain.setTargetAtTime(0.05 + charge * 0.14, now, 0.025);
    }
  }

  public playChronoTransition(entering: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    if (entering) {
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.34);
      gain.gain.setValueAtTime(0.52, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    } else {
      osc.frequency.setValueAtTime(42, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.2);
      gain.gain.setValueAtTime(0.44, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    }
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  public playGunshot(
    weaponId: WeaponId,
    chargeLevel = 1,
    barrelMod: BarrelModId = 'barrel_standard'
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchScale = (1 - this.chronoFactor * 0.38) * (0.95 + Math.random() * 0.1);

    // Barrel acoustic shaping: Tac-Suppressor muffles & tightens report; Compensator sharpens crack
    let outDest: AudioNode = this.sfxGain;
    if (barrelMod === 'barrel_suppressor') {
      const supLp = this.ctx.createBiquadFilter();
      supLp.type = 'lowpass';
      supLp.frequency.setValueAtTime(1250 * pitchScale, now);
      supLp.frequency.exponentialRampToValueAtTime(420 * pitchScale, now + 0.14);
      const supGain = this.ctx.createGain();
      supGain.gain.setValueAtTime(0.56, now);
      supGain.gain.exponentialRampToValueAtTime(0.01, now + 0.19);
      supLp.connect(supGain);
      supGain.connect(this.sfxGain);
      outDest = supLp;
    } else if (barrelMod === 'barrel_compensator') {
      const compPeak = this.ctx.createBiquadFilter();
      compPeak.type = 'peaking';
      compPeak.frequency.value = 2600;
      compPeak.gain.value = 4.5;
      compPeak.connect(this.sfxGain);
      outDest = compPeak;
    }

    if (weaponId === 'm88_shardbreaker') {
      // Heavy chest-thumping shotgun cannon boom + crisp blast burst
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(3200 * pitchScale, now);
      bp.frequency.exponentialRampToValueAtTime(380 * pitchScale, now + 0.26);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.95, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(outDest);
      noise.start(now);
      noise.stop(now + 0.3);

      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(125 * pitchScale, now);
      sub.frequency.exponentialRampToValueAtTime(28 * pitchScale, now + 0.22);
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.88, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      sub.connect(sGain);
      sGain.connect(outDest);
      sub.start(now);
      sub.stop(now + 0.28);
      return;
    }

    if (weaponId === 'rail_lance') {
      // Deafening supersonic electromagnetic whip-crack + metallic harmonic tail
      const power = 0.55 + chargeLevel * 0.45;
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(4200 * pitchScale, now);
      hp.frequency.exponentialRampToValueAtTime(620 * pitchScale, now + 0.32);
      hp.Q.value = 0.9;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.95 * power, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(outDest);
      noise.start(now);
      noise.stop(now + 0.36);

      // Supersonic rail whip sweep
      const whip = this.ctx.createOscillator();
      whip.type = 'sawtooth';
      whip.frequency.setValueAtTime(2400 * pitchScale, now);
      whip.frequency.exponentialRampToValueAtTime(52 * pitchScale, now + 0.26);
      const wGain = this.ctx.createGain();
      wGain.gain.setValueAtTime(0.55 * power, now);
      wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      whip.connect(wGain);
      wGain.connect(outDest);
      whip.start(now);
      whip.stop(now + 0.32);

      // Resonant metallic EM tail
      const ring = this.ctx.createOscillator();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(1180 * pitchScale, now + 0.02);
      ring.frequency.exponentialRampToValueAtTime(640 * pitchScale, now + 0.65);
      const rGain = this.ctx.createGain();
      rGain.gain.setValueAtTime(0.24 * power, now + 0.02);
      rGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.68);
      ring.connect(rGain);
      rGain.connect(outDest);
      ring.start(now + 0.02);
      ring.stop(now + 0.72);
      return;
    }

    if (weaponId === 'prism_launcher') {
      // Hollow pressurized pneumatic THOOMP tube launch
      const thoomp = this.ctx.createOscillator();
      thoomp.type = 'triangle';
      thoomp.frequency.setValueAtTime(195 * pitchScale, now);
      thoomp.frequency.exponentialRampToValueAtTime(58 * pitchScale, now + 0.19);
      const tGain = this.ctx.createGain();
      tGain.gain.setValueAtTime(0.76, now);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
      thoomp.connect(tGain);
      tGain.connect(outDest);
      thoomp.start(now);
      thoomp.stop(now + 0.25);

      const puff = this.ctx.createBufferSource();
      puff.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 680 * pitchScale;
      bp.Q.value = 2.4;
      const pGain = this.ctx.createGain();
      pGain.gain.setValueAtTime(0.45, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      puff.connect(bp);
      bp.connect(pGain);
      pGain.connect(outDest);
      puff.start(now);
      puff.stop(now + 0.18);
      return;
    }

    // K-9 Spectre & VX-47 Pulse Carbine
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.value = (weaponId === 'k9_spectre' ? 2450 : 1450) * pitchScale;
    crackFilter.Q.value = weaponId === 'k9_spectre' ? 1.1 : 0.75;

    const crackGain = this.ctx.createGain();
    const crackPeak = weaponId === 'k9_spectre' ? 0.58 : 0.78;
    const crackDur = weaponId === 'k9_spectre' ? 0.11 : 0.17;
    crackGain.gain.setValueAtTime(crackPeak, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + crackDur);

    noise.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(outDest);
    noise.start(now);
    noise.stop(now + crackDur + 0.02);

    const bodyOsc = this.ctx.createOscillator();
    bodyOsc.type = weaponId === 'k9_spectre' ? 'triangle' : 'sawtooth';
    const startHz = (weaponId === 'k9_spectre' ? 210 : 145) * pitchScale;
    const endHz = (weaponId === 'k9_spectre' ? 54 : 38) * pitchScale;
    bodyOsc.frequency.setValueAtTime(startHz, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(endHz, now + 0.11);

    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(weaponId === 'k9_spectre' ? 0.42 : 0.62, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(outDest);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.16);

    const boltOsc = this.ctx.createOscillator();
    boltOsc.type = 'square';
    boltOsc.frequency.setValueAtTime(
      (weaponId === 'k9_spectre' ? 1320 : 880) * pitchScale,
      now + 0.022
    );
    boltOsc.frequency.exponentialRampToValueAtTime(420 * pitchScale, now + 0.065);
    const boltGain = this.ctx.createGain();
    boltGain.gain.setValueAtTime(0.0001, now);
    boltGain.gain.setValueAtTime(0.11, now + 0.022);
    boltGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    boltOsc.connect(boltGain);
    boltGain.connect(outDest);
    boltOsc.start(now + 0.02);
    boltOsc.stop(now + 0.075);
  }

  public playShotgunPump(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const parts = [0.0, 0.14];
    for (let i = 0; i < parts.length; i++) {
      const t = now + parts[i];
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = i === 0 ? 1550 : 2150;
      bp.Q.value = 3.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      n.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      n.start(t);
      n.stop(t + 0.095);
    }
  }

  public playShotgunShellInsert(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playDryFire(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1650, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.03);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playReloadStage(stage: 'mag_out' | 'mag_in' | 'rack'): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';

    if (stage === 'mag_out') {
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.09);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    } else if (stage === 'mag_in') {
      osc.frequency.setValueAtTime(290, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.07);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.06);
      osc.frequency.setValueAtTime(1260, now + 0.07);
      osc.frequency.exponentialRampToValueAtTime(580, now + 0.14);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    }

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playShellClink(volumeScale = 1, worldPos?: SpatialVec3, isShotgunHull = false): void {
    const dest = this.getOutputNode(worldPos, 0.35);
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const basePitch = isShotgunHull ? 980 + Math.random() * 420 : 3100 + Math.random() * 1400;
    const pitch = basePitch * (1 - this.chronoFactor * 0.35);
    const osc = this.ctx.createOscillator();
    osc.type = isShotgunHull ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.85, now + 0.05);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime((isShotgunHull ? 0.09 : 0.055) * Math.min(1, volumeScale), now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.06);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playHitConfirm(isCrit: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isCrit ? 1980 : 1120, now);
    osc.frequency.exponentialRampToValueAtTime(isCrit ? 2680 : 880, now + 0.055);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isCrit ? 0.24 : 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playCrystalShatter(intensity = 1.0, worldPos?: SpatialVec3): void {
    const dest = this.getOutputNode(worldPos, 1.0);
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.42;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600 * pitchScale;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.38 * intensity, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(dest);
    noise.start(now);
    noise.stop(now + 0.3);

    const freqs = [1760, 2349, 3136, 4186, 5274];
    for (let i = 0; i < freqs.length; i++) {
      const delay = i * 0.018 + Math.random() * 0.02;
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      const f = freqs[i] * (0.94 + Math.random() * 0.12) * pitchScale;
      osc.frequency.setValueAtTime(f, now + delay);
      osc.frequency.exponentialRampToValueAtTime(f * 0.96, now + delay + 0.34);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.setValueAtTime(0.13 * intensity, now + delay);
      g.gain.exponentialRampToValueAtTime(0.0008, now + delay + 0.38);

      osc.connect(g);
      g.connect(dest);
      osc.start(now + delay);
      osc.stop(now + delay + 0.4);
    }
  }

  public playGlassShatter(worldPos: SpatialVec3, intensity = 1.0): void {
    const dest = this.getOutputNode(worldPos, 1.1);
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.4;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3400 * pitchScale;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.48 * intensity, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(dest);
    noise.start(now);
    noise.stop(now + 0.4);

    // Sparkling cascading tempered glass tinkles
    for (let i = 0; i < 7; i++) {
      const delay = i * 0.032 + Math.random() * 0.04;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const f = (2800 + Math.random() * 3800) * pitchScale;
      osc.frequency.setValueAtTime(f, now + delay);
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, now + delay + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.setValueAtTime(0.09 * intensity, now + delay);
      g.gain.exponentialRampToValueAtTime(0.0006, now + delay + 0.16);
      osc.connect(g);
      g.connect(dest);
      osc.start(now + delay);
      osc.stop(now + delay + 0.18);
    }
  }

  public playConcreteCrumble(worldPos: SpatialVec3, heavy = false): void {
    const dest = this.getOutputNode(worldPos, 1.0);
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.35;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime((heavy ? 640 : 480) * pitchScale, now);
    lp.frequency.exponentialRampToValueAtTime(110 * pitchScale, now + (heavy ? 0.55 : 0.28));
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(heavy ? 0.72 : 0.38, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.58 : 0.3));
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(dest);
    noise.start(now);
    noise.stop(now + (heavy ? 0.62 : 0.34));

    // Low concrete fracture thud
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime((heavy ? 115 : 88) * pitchScale, now);
    thud.frequency.exponentialRampToValueAtTime(28 * pitchScale, now + 0.26);
    const tGain = this.ctx.createGain();
    tGain.gain.setValueAtTime(heavy ? 0.62 : 0.32, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    thud.connect(tGain);
    tGain.connect(dest);
    thud.start(now);
    thud.stop(now + 0.32);
  }

  public playCryoHiss(worldPos: SpatialVec3, durationSec = 1.25): void {
    const dest = this.getOutputNode(worldPos, durationSec + 0.2);
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3400, now);
    bp.frequency.linearRampToValueAtTime(5200, now + durationSec);
    bp.Q.value = 4.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.08);
    gain.gain.setValueAtTime(0.36, now + Math.max(0.1, durationSec - 0.15));
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(dest);
    noise.start(now);
    noise.stop(now + durationSec + 0.04);
  }

  public playCryoNova(worldPos: SpatialVec3): void {
    const dest = this.getOutputNode(worldPos, 1.5);
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.4;

    // Sub-bass pressure rupture
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160 * pitchScale, now);
    sub.frequency.exponentialRampToValueAtTime(24 * pitchScale, now + 0.52);
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.85, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
    sub.connect(sGain);
    sGain.connect(dest);
    sub.start(now);
    sub.stop(now + 0.6);

    // Crackling deep-freeze ice crystallization wash
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(4800 * pitchScale, now);
    hp.frequency.exponentialRampToValueAtTime(1200 * pitchScale, now + 0.72);
    hp.Q.value = 1.4;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.65, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(dest);
    noise.start(now);
    noise.stop(now + 0.8);

    // Icy harmonic shimmer
    for (const freq of [1480, 2217, 3520]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * pitchScale, now + 0.04);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12 * pitchScale, now + 0.55);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.6);
      osc.connect(g);
      g.connect(dest);
      osc.start(now + 0.04);
      osc.stop(now + 0.64);
    }
  }

  public playGrenadeBounce(worldPos: SpatialVec3): void {
    const dest = this.getOutputNode(worldPos, 0.6);
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    // Metallic clank
    const clank = this.ctx.createOscillator();
    clank.type = 'square';
    clank.frequency.setValueAtTime(720, now);
    clank.frequency.exponentialRampToValueAtTime(280, now + 0.06);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.24, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    clank.connect(cGain);
    cGain.connect(dest);
    clank.start(now);
    clank.stop(now + 0.08);

    // Armed canister warning blink beep
    const beep = this.ctx.createOscillator();
    beep.type = 'sine';
    beep.frequency.setValueAtTime(1680, now + 0.06);
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.18, now + 0.06);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    beep.connect(bGain);
    bGain.connect(dest);
    beep.start(now + 0.06);
    beep.stop(now + 0.18);
  }

  public playLauncherDetonation(worldPos: SpatialVec3): void {
    const dest = this.getOutputNode(worldPos, 1.6);
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.42;

    // Deep concussive bass shockwave
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140 * pitchScale, now);
    sub.frequency.exponentialRampToValueAtTime(22 * pitchScale, now + 0.62);
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.95, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    sub.connect(sGain);
    sGain.connect(dest);
    sub.start(now);
    sub.stop(now + 0.72);

    // Explosive broadband burst
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200 * pitchScale, now);
    lp.frequency.exponentialRampToValueAtTime(180 * pitchScale, now + 0.65);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.85, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(dest);
    noise.start(now);
    noise.stop(now + 0.75);

    // Shimmering prism resonance overtone
    const ring = this.ctx.createOscillator();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(880 * pitchScale, now + 0.03);
    ring.frequency.exponentialRampToValueAtTime(440 * pitchScale, now + 0.55);
    const rGain = this.ctx.createGain();
    rGain.gain.setValueAtTime(0.18, now + 0.03);
    rGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.6);
    ring.connect(rGain);
    rGain.connect(dest);
    ring.start(now + 0.03);
    ring.stop(now + 0.64);
  }

  public playFootstep(surface: 'obsidian' | 'concrete' | 'wallrun'): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value =
      surface === 'obsidian' ? 1150 : surface === 'wallrun' ? 880 : 620;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(surface === 'wallrun' ? 0.16 : 0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.09);
  }

  public playSlideWhoosh(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(360, now + 0.38);
    filter.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.44);
  }

  public playResonancePickup(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1760, now + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playConsoleBeep(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.setValueAtTime(780, now + 0.07);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  // --- PHASE 3: 3D HRTF SPATIAL ENEMY AUDIO & PLAYER SURVIVABILITY CUES ---

  public playEnemyCommsChirp(worldPos: SpatialVec3, variant = 0): void {
    const dest = this.getOutputNode(worldPos, 0.55);
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.35;
    const seq = variant % 2 === 0 ? [920, 1480, 1180] : [1320, 740, 1620];
    for (let i = 0; i < seq.length; i++) {
      const t = now + i * 0.045;
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(seq[i] * pitchScale, t);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1600;
      bp.Q.value = 3.5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      osc.connect(bp);
      bp.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 0.045);
    }
  }

  public playEnemyPlasmaShot(worldPos: SpatialVec3, heavy = false): void {
    const dest = this.getOutputNode(worldPos, 0.65);
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchScale = (1 - this.chronoFactor * 0.4) * (0.94 + Math.random() * 0.12);

    const osc = this.ctx.createOscillator();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime((heavy ? 480 : 840) * pitchScale, now);
    osc.frequency.exponentialRampToValueAtTime((heavy ? 64 : 155) * pitchScale, now + (heavy ? 0.22 : 0.12));
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.42 : 0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.24 : 0.14));
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + (heavy ? 0.26 : 0.16));

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = (heavy ? 950 : 1850) * pitchScale;
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(heavy ? 0.32 : 0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(dest);
    noise.start(now);
    noise.stop(now + 0.13);
  }

  public playNearMissWhiz(worldPos: SpatialVec3): void {
    const dest = this.getOutputNode(worldPos, 0.35);
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.35;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3400 * pitchScale, now);
    bp.frequency.exponentialRampToValueAtTime(520 * pitchScale, now + 0.15);
    bp.Q.value = 4.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.45, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(bp);
    bp.connect(g);
    g.connect(dest);
    noise.start(now);
    noise.stop(now + 0.18);
  }

  public playShieldRicochet(worldPos: SpatialVec3): void {
    const dest = this.getOutputNode(worldPos, 0.55);
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.35;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime((1650 + Math.random() * 520) * pitchScale, now);
    osc.frequency.exponentialRampToValueAtTime(420 * pitchScale, now + 0.18);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 4.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(bp);
    bp.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playShieldCoreBreak(worldPos: SpatialVec3): void {
    this.playCrystalShatter(1.25, worldPos);
    const dest = this.getOutputNode(worldPos, 0.9);
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(280, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.38);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    sub.connect(g);
    g.connect(dest);
    sub.start(now);
    sub.stop(now + 0.45);
  }

  public playStalkerDash(worldPos: SpatialVec3): void {
    const dest = this.getOutputNode(worldPos, 0.7);
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.38;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190 * pitchScale, now);
    osc.frequency.exponentialRampToValueAtTime(1680 * pitchScale, now + 0.24);
    osc.frequency.exponentialRampToValueAtTime(240 * pitchScale, now + 0.42);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playSpecterLockPulse(worldPos: SpatialVec3, progress: number): void {
    const dest = this.getOutputNode(worldPos, 0.35);
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const freq = (520 + progress * 1950) * (1 - this.chronoFactor * 0.3);
    osc.frequency.setValueAtTime(freq, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08 + progress * 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playSpecterSniperShot(worldPos: SpatialVec3): void {
    const dest = this.getOutputNode(worldPos, 1.1);
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.38;

    const whip = this.ctx.createOscillator();
    whip.type = 'sawtooth';
    whip.frequency.setValueAtTime(2800 * pitchScale, now);
    whip.frequency.exponentialRampToValueAtTime(58 * pitchScale, now + 0.28);
    const wg = this.ctx.createGain();
    wg.gain.setValueAtTime(0.68, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    whip.connect(wg);
    wg.connect(dest);
    whip.start(now);
    whip.stop(now + 0.34);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1400;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.62, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    n.connect(hp);
    hp.connect(ng);
    ng.connect(dest);
    n.start(now);
    n.stop(now + 0.24);
  }

  public playWaspScream(worldPos: SpatialVec3): void {
    const dest = this.getOutputNode(worldPos, 0.9);
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.35;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1180 * pitchScale, now);
    osc.frequency.exponentialRampToValueAtTime(2640 * pitchScale, now + 0.45);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.52);
  }

  public playWaspAirburst(worldPos: SpatialVec3): void {
    this.playLauncherDetonation(worldPos);
  }

  public playWardenChord(worldPos: SpatialVec3): void {
    const dest = this.getOutputNode(worldPos, 1.8);
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.3;
    for (const f of [65.4, 98.0, 146.8, 220.0]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * pitchScale, now);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(640, now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 1.35);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
      osc.connect(lp);
      lp.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 1.45);
    }
  }

  public playPlayerDamage(shieldBroken: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(shieldBroken ? 190 : 120, now);
    thud.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(shieldBroken ? 0.65 : 0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thud.connect(g);
    g.connect(this.sfxGain);
    thud.start(now);
    thud.stop(now + 0.24);

    if (shieldBroken) {
      // Crystalline cyan shield-shatter alarm sweep
      const glass = this.ctx.createOscillator();
      glass.type = 'triangle';
      glass.frequency.setValueAtTime(2200, now);
      glass.frequency.exponentialRampToValueAtTime(420, now + 0.36);
      const gg = this.ctx.createGain();
      gg.gain.setValueAtTime(0.32, now);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      glass.connect(gg);
      gg.connect(this.sfxGain);
      glass.start(now);
      glass.stop(now + 0.42);
    }
  }

  public playShieldRecharge(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public playLowHealthHeartbeat(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (const offset of [0, 0.18]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(62, now + offset);
      osc.frequency.exponentialRampToValueAtTime(34, now + offset + 0.11);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(offset === 0 ? 0.32 : 0.22, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.13);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.14);
    }
  }

  public playWaveHorn(isBossWave: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = isBossWave ? [92.5, 138.6, 185.0] : [146.8, 220.0];
    for (const freq of notes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isBossWave ? 820 : 1200, now);
      lp.frequency.exponentialRampToValueAtTime(220, now + 0.95);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 1.05);
    }
  }

  // --- PHASE 4: RPG LEVEL-UP, PRISM CORE, SKILL & FORGE SYNTH CUES ---

  public playLevelUpChord(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = [261.63, 329.63, 392.0, 523.25, 659.25];
    for (let i = 0; i < freqs.length; i++) {
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i], t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.85);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.9);
    }
  }

  public playPrismCorePickup(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    for (const [idx, freq] of [1046.5, 1567.98, 2093.0, 2637.02].entries()) {
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.06, t + 0.32);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.36);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.4);
    }
  }

  public playSlideReloadZip(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(1920, now + 0.09);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1600;
    bp.Q.value = 2.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playAirDashBurst(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.22);
    bp.Q.value = 1.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    noise.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.26);
  }

  public playKineticSlamImpact(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(135, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.45);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.95, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(sg);
    sg.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.5);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.36);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.65, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    n.connect(lp);
    lp.connect(ng);
    ng.connect(this.sfxGain);
    n.start(now);
    n.stop(now + 0.42);
  }

  public playChronoRepulseWave(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.32);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(1400, now);
    lp.Q.value = 3.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playVoltArcZap(worldPos?: SpatialVec3): void {
    const dest = this.getOutputNode(worldPos, 0.35);
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(2400 + Math.random() * 800, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.14);
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(hp);
    hp.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playForgeSnap(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(1240, now + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  // --- PHASE 5: CAMPAIGN RADIO COMMS, DROP-ELEVATOR, JUMP PAD, DATA CORE & ENDINGS ---

  public playRadioCommsCue(speaker: 'VEX' | 'ARCHITECT' | 'LOG' | 'SYSTEM'): void {
    if (!this.ctx || !this.masterGain) return;
    const cv = Math.max(0.0001, this.commsVol);
    if (this.commsVol <= 0.001) return;
    const now = this.ctx.currentTime;
    if (speaker === 'VEX') {
      // Crisp encrypted military squelch + twin high-tech chirp
      for (const [idx, freq] of [1380, 1840].entries()) {
        const t = now + idx * 0.075;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.14 * cv, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.08);
      }
    } else if (speaker === 'ARCHITECT') {
      // Deep resonant omnipotent sub-harmonic pulse
      for (const freq of [78, 117, 156]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.92, now + 0.45);
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 460;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.12 * cv, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc.connect(lp);
        lp.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.52);
      }
    } else {
      // Encrypted log decryption triad
      for (const [idx, freq] of [740, 987.8, 1480].entries()) {
        const t = now + idx * 0.06;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.15 * cv, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.25);
      }
    }
  }

  public playElevatorBrakeShriek(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1680, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.95);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1200, now);
    bp.Q.value = 6.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 1.05);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.45, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    n.connect(lp);
    lp.connect(ng);
    ng.connect(this.sfxGain);
    n.start(now);
    n.stop(now + 0.95);
  }

  public playLockdownDeactivate(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.36);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  public playJumpPadLaunch(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playDataCoreDecrypt(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (const [idx, freq] of [587.33, 880, 1174.66, 1760].entries()) {
      const t = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.45);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.5);
    }
  }

  public playChronoRewind(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(1440, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.36);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 920;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.3, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  public playEndingChord(ending: 'SHATTER' | 'OVERRIDE' | 'BLACKOUT'): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const chord =
      ending === 'SHATTER'
        ? [196, 293.66, 392, 493.88]
        : ending === 'OVERRIDE'
          ? [146.83, 220, 293.66, 440, 554.37]
          : [110, 164.81, 220, 329.63];
    for (let i = 0; i < chord.length; i++) {
      const t = now + i * 0.08;
      const osc = this.ctx.createOscillator();
      osc.type = ending === 'OVERRIDE' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(chord[i], t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 2.4);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 2.5);
    }
  }

  // --- PHASE 6: BESPOKE 3D HRTF MULTI-PHASE BOSS AUDIO ---
  public playBossCue(
    cue:
      | 'hydraulic_step'
      | 'seismic_slam'
      | 'laser_charge'
      | 'laser_sweep'
      | 'phase_dash'
      | 'rail_charge'
      | 'counter_chrono'
      | 'cathedral_drone'
      | 'arena_morph'
      | 'nova_charge'
      | 'mega_shatter'
      | 'stagger_break'
      | 'armor_break'
      | 'phase_shift',
    worldPos: SpatialVec3
  ): void {
    const dest = this.getOutputNode(worldPos, 0.85);
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 - this.chronoFactor * 0.36;

    if (cue === 'hydraulic_step') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(78 * pitchScale, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.16);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.2);
      return;
    }

    if (cue === 'seismic_slam') {
      const sub = this.ctx.createOscillator();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(140 * pitchScale, now);
      sub.frequency.exponentialRampToValueAtTime(24, now + 0.58);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.68, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      sub.connect(lp);
      lp.connect(g);
      g.connect(dest);
      sub.start(now);
      sub.stop(now + 0.68);
      return;
    }

    if (cue === 'laser_charge' || cue === 'rail_charge') {
      const osc = this.ctx.createOscillator();
      osc.type = cue === 'rail_charge' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(240 * pitchScale, now);
      osc.frequency.exponentialRampToValueAtTime((cue === 'rail_charge' ? 2200 : 1480) * pitchScale, now + 0.85);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.05, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.8);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.95);
      return;
    }

    if (cue === 'laser_sweep') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(165 * pitchScale, now);
      osc.frequency.linearRampToValueAtTime(112 * pitchScale, now + 1.4);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 620;
      bp.Q.value = 2.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.36, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(bp);
      bp.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 1.55);
      return;
    }

    if (cue === 'phase_dash') {
      if (this.noiseBuffer) {
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2400 * pitchScale, now);
        bp.frequency.exponentialRampToValueAtTime(380 * pitchScale, now + 0.22);
        bp.Q.value = 3.2;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.38, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        noise.connect(bp);
        bp.connect(g);
        g.connect(dest);
        noise.start(now);
        noise.stop(now + 0.26);
      }
      return;
    }

    if (cue === 'counter_chrono') {
      // Eerie reversed-envelope harmonic chime
      for (const [idx, freq] of [880, 659.25, 1318.5].entries()) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * pitchScale, now + idx * 0.04);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.004, now + idx * 0.04);
        g.gain.exponentialRampToValueAtTime(0.28, now + idx * 0.04 + 0.26);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.04 + 0.5);
        osc.connect(g);
        g.connect(dest);
        osc.start(now + idx * 0.04);
        osc.stop(now + idx * 0.04 + 0.52);
      }
      return;
    }

    if (cue === 'cathedral_drone') {
      for (const freq of [55, 82.41, 110]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq * pitchScale, now);
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 280;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.01, now);
        g.gain.linearRampToValueAtTime(0.14, now + 0.8);
        g.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
        osc.connect(lp);
        lp.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 2.7);
      }
      return;
    }

    if (cue === 'arena_morph' || cue === 'phase_shift') {
      const sub = this.ctx.createOscillator();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(92, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 1.15);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, now);
      lp.frequency.exponentialRampToValueAtTime(110, now + 1.15);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.55, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
      sub.connect(lp);
      lp.connect(g);
      g.connect(dest);
      sub.start(now);
      sub.stop(now + 1.3);
      return;
    }

    if (cue === 'nova_charge') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110 * pitchScale, now);
      osc.frequency.exponentialRampToValueAtTime(960 * pitchScale, now + 2.1);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(240, now);
      bp.frequency.exponentialRampToValueAtTime(1800, now + 2.1);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.04, now);
      g.gain.linearRampToValueAtTime(0.42, now + 2.0);
      g.gain.exponentialRampToValueAtTime(0.001, now + 2.25);
      osc.connect(bp);
      bp.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 2.3);
      return;
    }

    if (cue === 'stagger_break' || cue === 'armor_break') {
      this.playCrystalShatter(1.4, worldPos);
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(cue === 'stagger_break' ? 680 : 440, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.42);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.46, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.48);
      return;
    }

    if (cue === 'mega_shatter') {
      this.playCrystalShatter(2.1, worldPos);
      for (const [idx, freq] of [110, 164.81, 220, 329.63, 659.25].entries()) {
        const t = now + idx * 0.06;
        const osc = this.ctx.createOscillator();
        osc.type = idx < 2 ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.6, t + 1.1);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.28, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 1.25);
      }
    }
  }

  public dispose(): void {
    try {
      this.ambientOscA?.stop();
      this.ambientOscB?.stop();
      this.railChargeOsc?.stop();
      this.ctx?.close();
    } catch {
      // ignore close errors
    }
    this.ctx = null;
    this.initialized = false;
  }
}
