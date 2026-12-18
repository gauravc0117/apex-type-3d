import type { CarBodyStyle, GameSettings } from '../types/game';
import { ENGINE_SOUND_PROFILES, type EngineSoundProfile } from './audioProfiles';

class SoundEngine {
  private ctx: AudioContext | null = null;

  // Multi-layered active race engine nodes
  private primaryOsc: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private harmonicOsc: OscillatorNode | null = null;
  private whineOsc: OscillatorNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private lfoGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private activeProfile: EngineSoundProfile = ENGINE_SOUND_PROFILES.sedan;

  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private masterGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private isEngineRunning = false;
  private isMusicPlaying = false;
  private musicTimer: number | null = null;

  private settings: GameSettings = {
    musicVolume: 0.5,
    sfxVolume: 0.7,
    muted: false,
    difficulty: 'normal',
    graphicsQuality: 'high',
    themeMode: 'night',
    grammarCategory: 'race',
  };

  public init() {
    if (this.ctx) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.masterGain);

      // Shared white-noise buffer for hi-hats, turbo blow-off whoosh & nitro bursts
      const bufSize = this.ctx.sampleRate * 1.0;
      this.noiseBuffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.updateVolumes();
    } catch (e) {
      console.warn('Web Audio API not supported', e);
    }
  }

  public updateSettings(settings: GameSettings) {
    this.settings = settings;
    this.updateVolumes();
  }

  private updateVolumes() {
    if (!this.masterGain || !this.musicGain || !this.sfxGain || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.settings.muted) {
      this.masterGain.gain.setTargetAtTime(0, now, 0.02);
    } else {
      this.masterGain.gain.setTargetAtTime(1, now, 0.02);
      this.musicGain.gain.setTargetAtTime(this.settings.musicVolume, now, 0.03);
      this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.03);
    }
  }

  public ensureUnlocked() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private makeDriveCurve(amount: number): Float32Array<ArrayBuffer> {
    const samples = 256;
    const buf = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buf);
    if (amount <= 0) {
      for (let i = 0; i < samples; i++) curve[i] = (i * 2) / samples - 1;
      return curve;
    }
    const deg = Math.PI / 180;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  // --- CAR-SPECIFIC MULTI-OSCILLATOR ENGINE SOUND SYSTEM ---
  public startEngine(bodyStyle: CarBodyStyle = 'sedan') {
    this.stopEngine();
    this.ensureUnlocked();
    if (!this.ctx || !this.sfxGain || this.isEngineRunning) return;

    const profile = ENGINE_SOUND_PROFILES[bodyStyle] || ENGINE_SOUND_PROFILES.sedan;
    this.activeProfile = profile;

    try {
      const now = this.ctx.currentTime;

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.setValueAtTime(profile.filterMin, now);
      this.engineFilter.Q.setValueAtTime(profile.filterQ, now);

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.setValueAtTime(profile.engineGain * 0.75, now);

      // Soft waveshaper warmth for combustion engines
      const shaper = this.ctx.createWaveShaper();
      shaper.curve = this.makeDriveCurve(profile.driveAmount);
      shaper.oversample = '2x';

      this.engineFilter.connect(shaper);
      shaper.connect(this.engineGain);
      this.engineGain.connect(this.sfxGain);

      // 1. Primary fundamental oscillator
      this.primaryOsc = this.ctx.createOscillator();
      this.primaryOsc.type = profile.primaryWave;
      this.primaryOsc.frequency.setValueAtTime(profile.baseHz, now);
      this.primaryOsc.connect(this.engineFilter);
      this.primaryOsc.start(now);

      // 2. Sub-harmonic growl oscillator
      this.subOsc = this.ctx.createOscillator();
      const subGainNode = this.ctx.createGain();
      this.subOsc.type = profile.subWave;
      this.subOsc.frequency.setValueAtTime(profile.baseHz * profile.subRatio, now);
      subGainNode.gain.setValueAtTime(profile.subGain, now);
      this.subOsc.connect(subGainNode);
      subGainNode.connect(this.engineFilter);
      this.subOsc.start(now);

      // 3. Upper harmonic character oscillator
      this.harmonicOsc = this.ctx.createOscillator();
      const harmGainNode = this.ctx.createGain();
      this.harmonicOsc.type = profile.harmonicWave;
      this.harmonicOsc.frequency.setValueAtTime(profile.baseHz * profile.harmonicRatio, now);
      harmGainNode.gain.setValueAtTime(profile.harmonicGain, now);
      this.harmonicOsc.connect(harmGainNode);
      harmGainNode.connect(this.engineFilter);
      this.harmonicOsc.start(now);

      // 4. Optional turbo / EV inverter / sequential gearbox whine
      if (profile.whineGain > 0 && profile.whineEndHz > 0) {
        this.whineOsc = this.ctx.createOscillator();
        const whineGainNode = this.ctx.createGain();
        this.whineOsc.type = 'sine';
        this.whineOsc.frequency.setValueAtTime(profile.whineStartHz, now);
        whineGainNode.gain.setValueAtTime(profile.whineGain * 0.4, now);
        this.whineOsc.connect(whineGainNode);
        whineGainNode.connect(this.engineGain);
        this.whineOsc.start(now);
      }

      // 5. Optional cylinder cam lope / exhaust pulse LFO modulating filter cutoff
      if (profile.lfoRateHz > 0 && profile.lfoDepth > 0) {
        this.lfoOsc = this.ctx.createOscillator();
        this.lfoGain = this.ctx.createGain();
        this.lfoOsc.type = 'sine';
        this.lfoOsc.frequency.setValueAtTime(profile.lfoRateHz, now);
        this.lfoGain.gain.setValueAtTime(profile.lfoDepth, now);
        this.lfoOsc.connect(this.lfoGain);
        this.lfoGain.connect(this.engineFilter.frequency);
        this.lfoOsc.start(now);
      }

      this.isEngineRunning = true;
    } catch {
      // Ignore Web Audio start edge cases
    }
  }

  public setEngineSpeedRatio(ratio: number) {
    if (
      !this.ctx ||
      !this.primaryOsc ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.isEngineRunning
    ) {
      return;
    }

    const p = this.activeProfile;
    const clamped = Math.max(0, Math.min(1.4, ratio));
    const now = this.ctx.currentTime;

    const targetHz = p.baseHz + clamped * (p.maxHz - p.baseHz);
    const targetFilter = p.filterMin + clamped * (p.filterMax - p.filterMin);
    const targetGain = p.engineGain * (0.7 + clamped * 0.55);

    this.primaryOsc.frequency.setTargetAtTime(targetHz, now, 0.055);
    this.subOsc?.frequency.setTargetAtTime(targetHz * p.subRatio, now, 0.055);
    this.harmonicOsc?.frequency.setTargetAtTime(targetHz * p.harmonicRatio, now, 0.055);

    if (this.whineOsc && p.whineEndHz > 0) {
      const whineHz = p.whineStartHz + clamped * (p.whineEndHz - p.whineStartHz);
      this.whineOsc.frequency.setTargetAtTime(whineHz, now, 0.06);
    }

    if (this.lfoOsc && p.lfoRateHz > 0) {
      this.lfoOsc.frequency.setTargetAtTime(p.lfoRateHz * (1 + clamped * 1.4), now, 0.08);
    }

    this.engineFilter.frequency.setTargetAtTime(targetFilter, now, 0.06);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.06);
  }

  public stopEngine() {
    const nodes = [this.primaryOsc, this.subOsc, this.harmonicOsc, this.whineOsc, this.lfoOsc];
    nodes.forEach((osc) => {
      if (osc) {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // ignore
        }
      }
    });
    this.primaryOsc = null;
    this.subOsc = null;
    this.harmonicOsc = null;
    this.whineOsc = null;
    this.lfoOsc = null;
    this.lfoGain = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.isEngineRunning = false;
  }

  /**
   * Plays a crisp 0.55s showroom engine rev burst matching the selected car's acoustic profile.
   */
  public playCarRev(bodyStyle: CarBodyStyle) {
    this.ensureUnlocked();
    if (!this.ctx || !this.sfxGain) return;

    const p = ENGINE_SOUND_PROFILES[bodyStyle] || ENGINE_SOUND_PROFILES.sedan;
    try {
      const now = this.ctx.currentTime;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(p.filterQ, now);
      filter.frequency.setValueAtTime(p.filterMin, now);
      filter.frequency.exponentialRampToValueAtTime(p.filterMax * 0.9, now + 0.22);
      filter.frequency.exponentialRampToValueAtTime(p.filterMin * 1.1, now + 0.54);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(p.engineGain * 1.15, now + 0.06);
      env.gain.setValueAtTime(p.engineGain * 1.05, now + 0.22);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

      filter.connect(env);
      env.connect(this.sfxGain);

      const osc1 = this.ctx.createOscillator();
      osc1.type = p.primaryWave;
      osc1.frequency.setValueAtTime(p.baseHz, now);
      osc1.frequency.exponentialRampToValueAtTime(p.baseHz + (p.maxHz - p.baseHz) * 0.72, now + 0.22);
      osc1.frequency.exponentialRampToValueAtTime(p.baseHz * 1.15, now + 0.55);
      osc1.connect(filter);
      osc1.start(now);
      osc1.stop(now + 0.56);

      const osc2 = this.ctx.createOscillator();
      const g2 = this.ctx.createGain();
      osc2.type = p.subWave;
      osc2.frequency.setValueAtTime(p.baseHz * p.subRatio, now);
      osc2.frequency.exponentialRampToValueAtTime(
        (p.baseHz + (p.maxHz - p.baseHz) * 0.72) * p.subRatio,
        now + 0.22,
      );
      osc2.frequency.exponentialRampToValueAtTime(p.baseHz * p.subRatio * 1.15, now + 0.55);
      g2.gain.setValueAtTime(p.subGain, now);
      osc2.connect(g2);
      g2.connect(filter);
      osc2.start(now);
      osc2.stop(now + 0.56);

      if (p.whineGain > 0 && p.whineEndHz > 0) {
        const wOsc = this.ctx.createOscillator();
        const wg = this.ctx.createGain();
        wOsc.type = 'sine';
        wOsc.frequency.setValueAtTime(p.whineStartHz, now);
        wOsc.frequency.exponentialRampToValueAtTime(p.whineEndHz * 0.75, now + 0.24);
        wOsc.frequency.exponentialRampToValueAtTime(p.whineStartHz, now + 0.54);
        wg.gain.setValueAtTime(p.whineGain * 0.8, now);
        wOsc.connect(wg);
        wg.connect(env);
        wOsc.start(now);
        wOsc.stop(now + 0.56);
      }

      if (p.hasBlowOff) {
        this.playTurboBlowOff(now + 0.24);
      }
    } catch {
      // ignore
    }
  }

  private playTurboBlowOff(startTime: number) {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3400, startTime);
      bp.frequency.exponentialRampToValueAtTime(1400, startTime + 0.16);
      bp.Q.setValueAtTime(4.5, startTime);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.09, startTime);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.17);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      src.start(startTime);
      src.stop(startTime + 0.18);
    } catch {
      // ignore
    }
  }

  // --- POLISHED UI & GAMEPLAY SFX ---
  public playClick() {
    this.ensureUnlocked();
    if (!this.ctx || !this.sfxGain) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);

      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.05);
    } catch {
      // ignore
    }
  }

  public playKeypress(correct: boolean = true) {
    this.ensureUnlocked();
    if (!this.ctx || !this.sfxGain) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      if (correct) {
        // Crisp mechanical switch tick + bright pitch shimmer
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(680 + Math.random() * 90, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.032);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      } else {
        // Soft muted low thump instead of harsh buzz
        osc.type = 'sine';
        osc.frequency.setValueAtTime(165, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.075);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      }

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + (correct ? 0.038 : 0.085));
    } catch {
      // ignore
    }
  }

  public playWordComplete(bodyStyle?: CarBodyStyle) {
    this.ensureUnlocked();
    if (!this.ctx || !this.sfxGain) return;
    try {
      const now = this.ctx.currentTime;
      const freqs = [523.25, 659.25, 783.99, 1046.5];
      freqs.forEach((freq, idx) => {
        if (!this.ctx || !this.sfxGain) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.035);

        gain.gain.setValueAtTime(0, now + idx * 0.035);
        gain.gain.linearRampToValueAtTime(0.14, now + idx * 0.035 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.035 + 0.14);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now + idx * 0.035);
        osc.stop(now + idx * 0.035 + 0.15);
      });

      // Subtle nitro whoosh / turbo blow-off accent on word completion
      const profile = bodyStyle ? ENGINE_SOUND_PROFILES[bodyStyle] : this.activeProfile;
      if (profile.hasBlowOff) {
        this.playTurboBlowOff(now + 0.02);
      } else if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(1400, now);
        hp.frequency.exponentialRampToValueAtTime(3200, now + 0.12);
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.045, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        src.connect(hp);
        hp.connect(ng);
        ng.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.14);
      }
    } catch {
      // ignore
    }
  }

  public playCountdownBeep(isGo: boolean = false) {
    this.ensureUnlocked();
    if (!this.ctx || !this.sfxGain) return;
    try {
      const now = this.ctx.currentTime;
      if (isGo) {
        // Energetic dual-tone launch horn chord
        [587.33, 880, 1174.66].forEach((f, i) => {
          if (!this.ctx || !this.sfxGain) return;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = i === 0 ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(f, now);

          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(2400, now);

          gain.gain.setValueAtTime(0, now);
          gain.gain.linearRampToValueAtTime(0.12, now + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

          osc.connect(lp);
          lp.connect(gain);
          gain.connect(this.sfxGain);
          osc.start(now);
          osc.stop(now + 0.44);
        });
      } else {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, now);

        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.24, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.24);
      }
    } catch {
      // ignore
    }
  }

  public playVictoryFanfare() {
    this.ensureUnlocked();
    if (!this.ctx || !this.sfxGain) return;
    try {
      const now = this.ctx.currentTime;
      const notes = [
        { freq: 523.25, duration: 0.16, time: 0 },
        { freq: 659.25, duration: 0.16, time: 0.14 },
        { freq: 783.99, duration: 0.16, time: 0.28 },
        { freq: 1046.5, duration: 0.55, time: 0.42 },
      ];

      notes.forEach((note) => {
        if (!this.ctx || !this.sfxGain) return;
        [1, 0.5].forEach((mult, layerIdx) => {
          if (!this.ctx || !this.sfxGain) return;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = layerIdx === 0 ? 'triangle' : 'sawtooth';
          osc.frequency.setValueAtTime(note.freq * mult, now + note.time);

          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(2200, now + note.time);

          gain.gain.setValueAtTime(layerIdx === 0 ? 0.18 : 0.07, now + note.time);
          gain.gain.exponentialRampToValueAtTime(0.001, now + note.time + note.duration);

          osc.connect(lp);
          lp.connect(gain);
          gain.connect(this.sfxGain);
          osc.start(now + note.time);
          osc.stop(now + note.time + note.duration + 0.02);
        });
      });
    } catch {
      // ignore
    }
  }

  public playFinishSound() {
    this.ensureUnlocked();
    if (!this.ctx || !this.sfxGain) return;
    try {
      const now = this.ctx.currentTime;
      const notes = [
        { freq: 440, duration: 0.2, time: 0 },
        { freq: 554.37, duration: 0.22, time: 0.16 },
        { freq: 659.25, duration: 0.35, time: 0.32 },
      ];

      notes.forEach((note) => {
        if (!this.ctx || !this.sfxGain) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(note.freq, now + note.time);

        gain.gain.setValueAtTime(0.16, now + note.time);
        gain.gain.exponentialRampToValueAtTime(0.001, now + note.time + note.duration);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now + note.time);
        osc.stop(now + note.time + note.duration + 0.02);
      });
    } catch {
      // ignore
    }
  }

  // --- MULTI-LAYERED SYNTHWAVE MUSIC LOOP (KICK + HI-HAT + BASS + ARP) ---
  public startMusic(mode: 'menu' | 'race' = 'menu') {
    this.stopMusic();
    this.ensureUnlocked();
    if (!this.ctx || !this.musicGain) return;

    this.isMusicPlaying = true;
    let step = 0;
    const tempo = mode === 'race' ? 138 : 104;
    const stepInterval = 60 / tempo / 4; // 16th note

    const bassScale =
      mode === 'race'
        ? [110, 110, 130.81, 146.83, 164.81, 146.83, 130.81, 98]
        : [110, 110, 130.81, 110, 98, 98, 130.81, 146.83];
    const synthScale = [440, 523.25, 587.33, 659.25, 783.99, 880];

    const playStep = () => {
      if (!this.isMusicPlaying || !this.ctx || !this.musicGain) return;
      const now = this.ctx.currentTime;

      // 1. Soft Punchy Kick on quarter notes (stronger in race, chill pulse in menu)
      if (step % 4 === 0) {
        const kick = this.ctx.createOscillator();
        const kGain = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(mode === 'race' ? 135 : 105, now);
        kick.frequency.exponentialRampToValueAtTime(42, now + 0.09);

        kGain.gain.setValueAtTime(mode === 'race' ? 0.22 : 0.12, now);
        kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

        kick.connect(kGain);
        kGain.connect(this.musicGain);
        kick.start(now);
        kick.stop(now + 0.15);
      }

      // 2. Crisp Closed Hi-Hat on off-beats
      if (this.noiseBuffer && ((mode === 'race' && step % 2 === 1) || (mode === 'menu' && step % 4 === 2))) {
        const hat = this.ctx.createBufferSource();
        hat.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(6500, now);
        const hGain = this.ctx.createGain();
        hGain.gain.setValueAtTime(mode === 'race' ? 0.045 : 0.025, now);
        hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

        hat.connect(hp);
        hp.connect(hGain);
        hGain.connect(this.musicGain);
        hat.start(now);
        hat.stop(now + 0.05);
      }

      // 3. Warm Filtered Synth Bass
      if ((mode === 'race' && step % 2 === 0) || (mode === 'menu' && step % 4 === 0)) {
        const bassOsc = this.ctx.createOscillator();
        const lp = this.ctx.createBiquadFilter();
        const bassGain = this.ctx.createGain();

        bassOsc.type = mode === 'race' ? 'sawtooth' : 'triangle';
        const bassFreq = bassScale[Math.floor(step / 4) % bassScale.length];
        bassOsc.frequency.setValueAtTime(bassFreq, now);

        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(mode === 'race' ? 520 : 340, now);

        bassGain.gain.setValueAtTime(mode === 'race' ? 0.09 : 0.075, now);
        bassGain.gain.exponentialRampToValueAtTime(0.001, now + stepInterval * (mode === 'race' ? 1.8 : 3.4));

        bassOsc.connect(lp);
        lp.connect(bassGain);
        bassGain.connect(this.musicGain);
        bassOsc.start(now);
        bassOsc.stop(now + stepInterval * (mode === 'race' ? 1.9 : 3.5));
      }

      // 4. Driving Synth Arpeggio (energetic in race, airy in menu)
      if ((mode === 'race' && step % 2 === 0) || (mode === 'menu' && step % 8 === 4)) {
        const synthOsc = this.ctx.createOscillator();
        const synthGain = this.ctx.createGain();

        synthOsc.type = 'triangle';
        const synthFreq = synthScale[(step * 3) % synthScale.length];
        synthOsc.frequency.setValueAtTime(synthFreq, now);

        synthGain.gain.setValueAtTime(mode === 'race' ? 0.042 : 0.028, now);
        synthGain.gain.exponentialRampToValueAtTime(0.001, now + stepInterval * 1.8);

        synthOsc.connect(synthGain);
        synthGain.connect(this.musicGain);
        synthOsc.start(now);
        synthOsc.stop(now + stepInterval * 1.9);
      }

      step++;
      this.musicTimer = window.setTimeout(playStep, stepInterval * 1000);
    };

    playStep();
  }

  public stopMusic() {
    this.isMusicPlaying = false;
    if (this.musicTimer !== null) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const audio = new SoundEngine();
