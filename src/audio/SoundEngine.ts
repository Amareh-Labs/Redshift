/**
 * Glitch-Free Samurai Procedural Audio Engine
 * Engineered for Android WebView stability:
 * - Zero FFT Convolver CPU spikes (uses lightweight filtered slapback echo)
 * - Strict voice cooldown throttling + peak headroom (zero clipping/crackling)
 * - Explicit node cleanup on `onended` (zero Web Audio graph memory leaks)
 */
class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private echoInput: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private lastPlayAt = new Map<string, number>();
  private musicTimerId: number | null = null;
  private musicStep = 0;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? 0.8 : 0.0, this.ctx.currentTime, 0.025);
    }
    if (!enabled) {
      this.stopAmbientMusic();
    } else {
      this.startAmbientMusic();
    }
  }

  public startAmbientMusic(): void {
    if (!this.enabled || this.musicTimerId !== null || typeof window === 'undefined') return;
    // Subtle Japanese In-sen / Hirajoshi pentatonic ambient koto melody
    const scale = [146.83, 155.56, 196.0, 220.0, 233.08, 293.66, 311.13, 392.0];
    const pattern = [0, 3, -1, 2, 5, -1, 4, 3, 2, -1, 0, -1, 3, 6, 5, -1];
    this.musicTimerId = window.setInterval(() => {
      if (!this.enabled || !this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
      const idx = pattern[this.musicStep % pattern.length] ?? -1;
      this.musicStep += 1;
      if (idx >= 0) {
        const freq = scale[idx] ?? 220;
        this.spawnTone(this.ctx, 'triangle', freq, freq * 0.996, 0.048, 1.45, 0, 0.65);
      }
      // Deep distant temple taiko pulse every 8 beats
      if (this.musicStep % 8 === 1) {
        this.spawnTaiko(this.ctx, 56, 0.055, 0.8, 0.55);
      }
    }, 680);
  }

  public stopAmbientMusic(): void {
    if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        this.ctx = ctx;

        // Safe master dynamics limiter to prevent any crackling/distortion
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -12;
        compressor.knee.value = 12;
        compressor.ratio.value = 12;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.12;

        const master = ctx.createGain();
        master.gain.value = this.enabled ? 0.8 : 0.0;
        this.masterGain = master;

        // Ultra-lightweight dojo slapback echo (zero CPU stutter on mobile)
        const echoIn = ctx.createGain();
        echoIn.gain.value = 0.24;
        const delay = ctx.createDelay(0.5);
        delay.delayTime.value = 0.135;
        const echoLp = ctx.createBiquadFilter();
        echoLp.type = 'lowpass';
        echoLp.frequency.value = 1850;
        const feedback = ctx.createGain();
        feedback.gain.value = 0.28;

        echoIn.connect(delay);
        delay.connect(echoLp);
        echoLp.connect(feedback);
        feedback.connect(delay);
        echoLp.connect(compressor);

        this.echoInput = echoIn;

        compressor.connect(master);
        master.connect(ctx.destination);
        this.masterBus = compressor;

        // Mono short noise buffer for slashes/impacts
        const len = Math.floor(ctx.sampleRate * 0.45);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i += 1) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.startAmbientMusic();
    } catch {
      // Ignore Web Audio initialization errors gracefully on restricted WebViews.
    }
  }

  private masterBus: AudioNode | null = null;

  private canPlay(key: string, minIntervalMs: number): AudioContext | null {
    if (!this.enabled || !this.ctx || !this.masterBus || this.ctx.state !== 'running') {
      return null;
    }
    const nowMs = performance.now();
    const prev = this.lastPlayAt.get(key) ?? 0;
    if (nowMs - prev < minIntervalMs) return null;
    this.lastPlayAt.set(key, nowMs);
    return this.ctx;
  }

  private routeAndCleanup(src: AudioScheduledSourceNode, endGain: GainNode, echoAmt: number): void {
    if (!this.masterBus || !this.echoInput || !this.ctx) return;
    endGain.connect(this.masterBus);

    let sendGain: GainNode | null = null;
    if (echoAmt > 0.01) {
      sendGain = this.ctx.createGain();
      sendGain.gain.value = echoAmt;
      endGain.connect(sendGain);
      sendGain.connect(this.echoInput);
    }

    src.onended = () => {
      try {
        src.disconnect();
        endGain.disconnect();
        sendGain?.disconnect();
      } catch {
        // Already disconnected
      }
    };
  }

  private spawnTaiko(ctx: AudioContext, pitchHz: number, volume: number, duration: number, echo = 0.35): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitchHz * 1.9, now);
    osc.frequency.exponentialRampToValueAtTime(pitchHz, now + 0.05);
    osc.frequency.exponentialRampToValueAtTime(Math.max(32, pitchHz * 0.65), now + duration);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.min(0.45, volume), now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    this.routeAndCleanup(osc, g, echo);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private spawnTone(
    ctx: AudioContext,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    volume: number,
    duration: number,
    delaySec = 0,
    echo = 0.4
  ): void {
    const t = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, freqStart), t);
    if (Math.abs(freqEnd - freqStart) > 1) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), t + duration);
    }

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.min(0.32, volume), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(g);
    this.routeAndCleanup(osc, g, echo);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  private spawnFilteredNoise(
    ctx: AudioContext,
    freqStart: number,
    freqEnd: number,
    q: number,
    volume: number,
    duration: number,
    echo = 0.2
  ): void {
    if (!this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(80, freqStart), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), now + duration);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.min(0.36, volume), now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(g);
    this.routeAndCleanup(src, g, echo);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playUiClick(): void {
    const ctx = this.canPlay('ui', 40);
    if (!ctx) return;
    this.spawnTone(ctx, 'sine', 960, 580, 0.14, 0.055, 0, 0.12);
  }

  public playSwordFlourish(): void {
    const ctx = this.canPlay('flourish', 120);
    if (!ctx) return;
    this.spawnFilteredNoise(ctx, 3200, 1400, 2.2, 0.18, 0.24, 0.45);
    this.spawnTone(ctx, 'sine', 1680, 1620, 0.1, 0.35, 0.04, 0.55);
    this.spawnTone(ctx, 'sine', 2980, 2890, 0.06, 0.28, 0.04, 0.5);
  }

  public playSlash(isHeavy = false): void {
    const ctx = this.canPlay('slash', 50);
    if (!ctx) return;
    this.spawnFilteredNoise(
      ctx,
      isHeavy ? 1400 : 2500,
      isHeavy ? 260 : 520,
      isHeavy ? 1.5 : 2.1,
      isHeavy ? 0.28 : 0.2,
      isHeavy ? 0.24 : 0.15,
      0.22
    );
  }

  public playHeavySlash(): void {
    const ctx = this.canPlay('heavySlash', 65);
    if (!ctx) return;
    this.spawnFilteredNoise(ctx, 1300, 240, 1.4, 0.3, 0.26, 0.28);
    this.spawnTaiko(ctx, 88, 0.18, 0.22, 0.25);
  }

  public playThrowBlade(): void {
    const ctx = this.canPlay('throw', 60);
    if (!ctx) return;
    this.spawnTone(ctx, 'sine', 3100, 920, 0.1, 0.13, 0, 0.3);
    this.spawnFilteredNoise(ctx, 2900, 900, 2.5, 0.16, 0.13, 0.2);
  }

  public playHit(isHeavy = false, isCrit = false): void {
    const ctx = this.canPlay('hit', 45);
    if (!ctx) return;
    this.spawnTaiko(ctx, isHeavy ? 68 : 88, isHeavy ? 0.36 : 0.26, isHeavy ? 0.24 : 0.16, 0.25);
    this.spawnFilteredNoise(
      ctx,
      isCrit ? 2200 : 1200,
      360,
      1.2,
      isHeavy ? 0.28 : 0.2,
      isHeavy ? 0.16 : 0.1,
      0.18
    );
    if (isCrit) {
      this.spawnTone(ctx, 'sine', 1320, 1260, 0.11, 0.32, 0, 0.5);
    }
  }

  public playBlock(): void {
    const ctx = this.canPlay('block', 55);
    if (!ctx) return;
    this.spawnTone(ctx, 'sine', 780, 740, 0.16, 0.24, 0, 0.45);
    this.spawnTone(ctx, 'sine', 2140, 2060, 0.08, 0.18, 0, 0.4);
    this.spawnTaiko(ctx, 145, 0.14, 0.12, 0.15);
  }

  public playParry(): void {
    const ctx = this.canPlay('parry', 70);
    if (!ctx) return;
    this.spawnTone(ctx, 'sine', 1380, 1340, 0.2, 0.55, 0, 0.6);
    this.spawnTone(ctx, 'sine', 2190, 2120, 0.14, 0.42, 0, 0.55);
    this.spawnTaiko(ctx, 102, 0.2, 0.24, 0.3);
  }

  public playGong(): void {
    const ctx = this.canPlay('gong', 180);
    if (!ctx) return;
    this.spawnTaiko(ctx, 56, 0.36, 0.72, 0.55);
    this.spawnTone(ctx, 'sine', 172, 166, 0.2, 1.35, 0, 0.65);
    this.spawnTone(ctx, 'triangle', 258, 250, 0.1, 1.1, 0, 0.6);
  }

  public playFinisherStart(): void {
    const ctx = this.canPlay('finStart', 200);
    if (!ctx) return;
    this.spawnTaiko(ctx, 52, 0.38, 0.85, 0.55);
    this.spawnTone(ctx, 'sine', 138, 36, 0.32, 0.78, 0, 0.45);
    this.spawnTone(ctx, 'sine', 186, 178, 0.14, 1.2, 0, 0.6);
  }

  public playFinisherImpact(): void {
    const ctx = this.canPlay('finImpact', 200);
    if (!ctx) return;
    // Balanced 4-voice impact (zero clipping!)
    this.spawnTaiko(ctx, 48, 0.42, 0.75, 0.5);
    this.spawnFilteredNoise(ctx, 1900, 220, 1.2, 0.32, 0.28, 0.35);
    this.spawnTone(ctx, 'sine', 1620, 1520, 0.18, 0.65, 0, 0.65);
    this.spawnTone(ctx, 'sine', 180, 170, 0.16, 1.0, 0.04, 0.6);
  }

  public playTaunt(): void {
    const ctx = this.canPlay('taunt', 250);
    if (!ctx) return;
    this.spawnTaiko(ctx, 92, 0.22, 0.28, 0.35);
    this.spawnTone(ctx, 'triangle', 330, 293.66, 0.14, 0.25, 0.08, 0.45);
    this.spawnTone(ctx, 'triangle', 293.66, 220, 0.14, 0.38, 0.28, 0.45);
  }

  public playVictory(): void {
    const ctx = this.canPlay('victory', 300);
    if (!ctx) return;
    this.spawnTaiko(ctx, 64, 0.32, 0.62, 0.45);
    const notes = [293.66, 329.63, 440, 587.33];
    notes.forEach((f, idx) => {
      this.spawnTone(ctx, 'triangle', f, f * 0.996, 0.14, 0.78, idx * 0.085, 0.55);
    });
  }

  public playDefeat(): void {
    const ctx = this.canPlay('defeat', 300);
    if (!ctx) return;
    this.spawnTaiko(ctx, 52, 0.32, 0.75, 0.45);
    const notes = [220, 196, 146.83];
    notes.forEach((f, idx) => {
      this.spawnTone(ctx, 'triangle', f, f * 0.985, 0.14, 0.85, idx * 0.16, 0.55);
    });
  }
}

export const SoundEngine = new ProceduralSoundEngine();
