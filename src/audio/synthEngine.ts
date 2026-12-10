export interface AudioOutputDevice {
  deviceId: string;
  label: string;
}

interface ActiveVoice {
  stop: (releaseTime?: number) => void;
}

type AudioContextWithSink = AudioContext & {
  setSinkId?: (sinkId: string) => Promise<void>;
  sinkId?: string;
};

class RhodesSynthEngine {
  private ctx: AudioContextWithSink | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private activeVoices: Map<number, ActiveVoice> = new Map();
  private muted = false;
  private currentSinkId = '';

  private ensureContext(): AudioContextWithSink | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      this.ctx = new AudioCtx({ latencyHint: 'interactive' }) as AudioContextWithSink;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      if (this.currentSinkId && typeof this.ctx.setSinkId === 'function') {
        this.ctx.setSinkId(this.currentSinkId).catch(() => {});
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.015);
    }
    if (muted) {
      this.allNotesOff();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public supportsSinkSelection(): boolean {
    if (typeof window === 'undefined') return false;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    return Boolean(AudioCtx && 'setSinkId' in AudioCtx.prototype);
  }

  public async getOutputDevices(): Promise<AudioOutputDevice[]> {
    const defaults: AudioOutputDevice[] = [
      { deviceId: '', label: 'Predeterminado del sistema (Baja latencia)' },
    ];
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return defaults;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter((d) => d.kind === 'audiooutput');
      const mapped = outputs.map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || (d.deviceId === 'default' ? 'Salida predeterminada' : `Dispositivo de audio ${idx + 1}`),
      }));
      return mapped.length > 0 ? mapped : defaults;
    } catch {
      return defaults;
    }
  }

  public async setOutputDevice(deviceId: string): Promise<boolean> {
    this.currentSinkId = deviceId;
    const ctx = this.ensureContext();
    if (!ctx || typeof ctx.setSinkId !== 'function') {
      return false;
    }
    try {
      await ctx.setSinkId(deviceId);
      return true;
    } catch {
      return false;
    }
  }

  public noteOn(midi: number, velocity = 0.78) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;

    // Retrigger cleanly if already sounding
    const existing = this.activeVoices.get(midi);
    if (existing) {
      existing.stop(0.03);
      this.activeVoices.delete(midi);
    }

    const now = ctx.currentTime;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const vel = Math.max(0.12, Math.min(1, velocity));

    // Fundamental (warm electric piano body)
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    // Second harmonic (Rhodes bell warmth)
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);

    // Subtle tine attack transient
    const osc3 = ctx.createOscillator();
    osc3.type = 'triangle';
    osc3.frequency.setValueAtTime(freq * 3, now);

    // Warm low-pass filter that opens slightly with velocity
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(6500, 950 + freq * 2.2 + vel * 1800), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(500, freq * 2.4), now + 1.2);
    filter.Q.setValueAtTime(0.7, now);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, now);
    g1.gain.linearRampToValueAtTime(0.28 * vel, now + 0.008);
    g1.gain.exponentialRampToValueAtTime(0.14 * vel, now + 0.6);
    g1.gain.exponentialRampToValueAtTime(0.04 * vel, now + 2.8);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, now);
    g2.gain.linearRampToValueAtTime(0.1 * vel, now + 0.005);
    g2.gain.exponentialRampToValueAtTime(0.015 * vel, now + 0.45);

    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.0001, now);
    g3.gain.linearRampToValueAtTime(0.045 * vel, now + 0.003);
    g3.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(1, now);

    osc1.connect(g1);
    osc2.connect(g2);
    osc3.connect(g3);

    g1.connect(filter);
    g2.connect(filter);
    g3.connect(filter);

    filter.connect(voiceGain);
    voiceGain.connect(this.compressor);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);

    let stopped = false;
    const stop = (releaseTime = 0.22) => {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      voiceGain.gain.cancelScheduledValues(t);
      voiceGain.gain.setValueAtTime(voiceGain.gain.value, t);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, t + releaseTime);
      const killAt = t + releaseTime + 0.03;
      try {
        osc1.stop(killAt);
        osc2.stop(killAt);
        osc3.stop(killAt);
      } catch {
        // Already stopped
      }
    };

    this.activeVoices.set(midi, { stop });
  }

  public noteOff(midi: number) {
    const voice = this.activeVoices.get(midi);
    if (voice) {
      voice.stop(0.24);
      this.activeVoices.delete(midi);
    }
  }

  public allNotesOff() {
    for (const [, voice] of this.activeVoices) {
      voice.stop(0.08);
    }
    this.activeVoices.clear();
  }

  public playTestChord() {
    const wasMuted = this.muted;
    if (wasMuted) {
      this.setMuted(false);
    }
    // Warm Cmaj9 Rhodes test arpeggio
    const notes = [60, 64, 67, 71, 74];
    notes.forEach((midi, idx) => {
      window.setTimeout(() => {
        this.noteOn(midi, 0.7);
      }, idx * 55);
      window.setTimeout(() => {
        this.noteOff(midi);
      }, 650 + idx * 55);
    });
    if (wasMuted) {
      window.setTimeout(() => {
        this.setMuted(true);
      }, 1100);
    }
  }

  public playScalePreview(midiNotes: number[]) {
    if (this.muted) return;
    midiNotes.forEach((midi, idx) => {
      window.setTimeout(() => {
        this.noteOn(midi, 0.72);
      }, idx * 170);
      window.setTimeout(() => {
        this.noteOff(midi);
      }, idx * 170 + 260);
    });
  }
}

export const synthEngine = new RhodesSynthEngine();
