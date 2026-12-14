import type Phaser from "phaser";
import { CombatSound } from "./CombatSound";
import {
  getAudioCue,
  type AudioCue,
  type AudioEventPayload,
  type NoiseStep,
  type ToneStep,
} from "./audioCues";

type BrowserWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

interface SearchLoop {
  oscillator: OscillatorNode;
  envelope: GainNode;
}

const AUDIO_SETTINGS_KEY = "ashen-vault.audio";

export class GameAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private combat?: CombatSound;
  private motor?: { source: AudioBufferSourceNode; gain: GainNode };
  private motorBuffer?: AudioBuffer;
  private noiseBuffer?: AudioBuffer;
  private muted = false;
  private volume = 0.42;
  private readonly lastPlayedAt = new Map<string, number>();
  private readonly searchLoops = new Map<string, SearchLoop>();
  private readonly pendingSearchLoopIds = new Set<string>();

  constructor(private readonly game: Phaser.Game) {}

  start(): void {
    this.loadSettings();
    this.game.events.on("audio:event", this.handleEvent, this);
    this.game.events.on("audio:saw", this.updateMotor, this);
    this.game.events.on("audio:set-muted", this.handleSetMuted, this);
    this.game.events.on("audio:set-volume", this.handleSetVolume, this);
    window.addEventListener("pointerdown", this.unlock, { capture: true });
    window.addEventListener("keydown", this.unlock, { capture: true });
    window.addEventListener("keydown", this.handleShortcut);
    this.publishSettings();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : this.volume;
    this.saveSettings();
    this.publishSettings();
  }

  setVolume(volume: number): void {
    if (!Number.isFinite(volume)) return;
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.master && !this.muted) this.master.gain.value = this.volume;
    this.saveSettings();
    this.publishSettings();
  }

  destroy(): void {
    this.game.events.off("audio:saw", this.updateMotor, this);
    this.updateMotor(false);
    this.motorBuffer = undefined;
    this.game.events.off("audio:event", this.handleEvent, this);
    this.game.events.off("audio:set-muted", this.handleSetMuted, this);
    this.game.events.off("audio:set-volume", this.handleSetVolume, this);
    window.removeEventListener("pointerdown", this.unlock, { capture: true });
    window.removeEventListener("keydown", this.unlock, { capture: true });
    window.removeEventListener("keydown", this.handleShortcut);
    for (const containerId of this.searchLoops.keys()) this.stopSearchLoop(containerId, true);
    this.pendingSearchLoopIds.clear();
    if (this.context) void this.context.close().catch(() => undefined);
    this.context = undefined;
    this.master = undefined;
    this.combat = undefined;
    this.noiseBuffer = undefined;
  }

  private readonly unlock = (): void => {
    if (!this.context) {
      const AudioContextClass = window.AudioContext ?? (window as BrowserWindow).webkitAudioContext;
      if (!AudioContextClass) return;
      this.context = new AudioContextClass();
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(this.context.destination);
      this.combat = new CombatSound(this.context, this.master);
    }
    void this.context.resume().then(() => {
      this.removeUnlockListeners();
    }).catch(() => undefined);
  };

  private readonly handleShortcut = (event: KeyboardEvent): void => {
    if (event.code !== "KeyM" || event.repeat) return;
    this.setMuted(!this.muted);
    this.game.events.emit("hud:banner", this.muted ? "声音已静音" : "声音已开启");
  };

  private readonly handleSetMuted = (muted: boolean): void => this.setMuted(Boolean(muted));

  private readonly handleSetVolume = (volume: number): void => this.setVolume(Number(volume));

  private publishSettings(): void {
    this.game.registry.set("audioMuted", this.muted);
    this.game.registry.set("audioVolume", this.volume);
    this.game.events.emit("audio:settings-changed", { muted: this.muted, volume: this.volume });
  }

  private loadSettings(): void {
    try {
      const raw = window.localStorage.getItem(AUDIO_SETTINGS_KEY);
      if (!raw) return;
      const value = JSON.parse(raw) as { muted?: unknown; volume?: unknown };
      if (typeof value.muted === "boolean") this.muted = value.muted;
      if (typeof value.volume === "number" && Number.isFinite(value.volume)) {
        this.volume = Math.min(1, Math.max(0, value.volume));
      }
    } catch {
      // Audio preferences are optional and must never block the game.
    }
  }

  private saveSettings(): void {
    try {
      window.localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify({ muted: this.muted, volume: this.volume }));
    } catch {
      // Keep the current in-memory setting if browser storage is unavailable.
    }
  }

  private updateMotor(active: boolean, contact = false): void {
    const ctx = this.context;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    if (!active) {
      if (!this.motor) return;
      const { source, gain } = this.motor;
      this.motor = undefined;
      source.playbackRate.setTargetAtTime(.32, now, .047);
      gain.gain.setTargetAtTime(0, now, .032);
      source.stop(now + .18);
      return;
    }
    if (!this.motor) {
      // Integer partials keep the one-second loop seamless at every playback rate.
      if (!this.motorBuffer) {
        this.motorBuffer = ctx.createBuffer(1, 24000, 24000);
        const data = this.motorBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          const a = i * Math.PI * 2 / data.length;
          const rotor = a * 91 + .32 * Math.sin(13*a) + .18 * Math.sin(27*a);
          const rasp = Math.sin(9*rotor + 2.4*Math.sin(52*a)) + .54*Math.sin(17*rotor);
          data[i] = Math.tanh(Math.sin(rotor) + .71*Math.sin(2*rotor) + .34*rasp + .22*Math.sin(5*rotor));
        }
      }
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = this.motorBuffer;
      source.loop = true;
      source.playbackRate.value = .43;
      gain.gain.value = 0;
      source.connect(gain).connect(this.master);
      source.start();
      this.motor = { source, gain };
    }
    this.motor.source.playbackRate.setTargetAtTime(contact ? .86 : 1.18, now, .055);
    this.motor.gain.gain.setTargetAtTime(contact ? .31 : .21, now, .025);
  }

  private handleEvent(eventName: string, payload?: AudioEventPayload): void {
    if (eventName === "container.search.loop.stop") {
      if (payload?.containerId) {
        this.pendingSearchLoopIds.delete(payload.containerId);
        this.stopSearchLoop(payload.containerId);
      }
      return;
    }
    if (this.muted || !this.context || !this.master) return;
    if (eventName === "container.search.loop.start") {
      if (payload?.containerId) {
        const containerId = payload.containerId;
        this.pendingSearchLoopIds.add(containerId);
        this.runWhenContextReady(() => {
          if (this.pendingSearchLoopIds.has(containerId)) this.startSearchLoop(containerId);
        });
      }
      return;
    }
    const audioCue = getAudioCue(eventName, payload);
    if (!audioCue) return;
    this.runWhenContextReady(() => this.playWithCooldown(eventName, audioCue));
  }

  private runWhenContextReady(action: () => void): void {
    if (!this.context || !this.master || this.context.state === "closed") return;
    if (this.context.state === "running") {
      this.removeUnlockListeners();
      action();
      return;
    }
    void this.context.resume().then(() => {
      if (!this.context || this.context.state !== "running") return;
      this.removeUnlockListeners();
      action();
    }).catch(() => undefined);
  }

  private playWithCooldown(eventName: string, audioCue: AudioCue): void {
    const now = performance.now();
    const lastPlayedAt = this.lastPlayedAt.get(eventName) ?? Number.NEGATIVE_INFINITY;
    if (now - lastPlayedAt < audioCue.cooldownMs) return;
    this.lastPlayedAt.set(eventName, now);
    if (!this.combat?.play(eventName)) this.playCue(audioCue);
  }

  private removeUnlockListeners(): void {
    window.removeEventListener("pointerdown", this.unlock, { capture: true });
    window.removeEventListener("keydown", this.unlock, { capture: true });
  }

  private startSearchLoop(containerId: string): void {
    if (!this.context || !this.master || this.searchLoops.has(containerId)) return;
    this.pendingSearchLoopIds.delete(containerId);
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    const now = this.context.currentTime;
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(72, now);
    oscillator.frequency.linearRampToValueAtTime(88, now + 1.1);
    oscillator.frequency.linearRampToValueAtTime(72, now + 2.2);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(0.045, now + 0.12);
    oscillator.connect(envelope);
    envelope.connect(this.master);
    oscillator.start(now);
    this.searchLoops.set(containerId, { oscillator, envelope });
  }

  private stopSearchLoop(containerId: string, immediate = false): void {
    const loop = this.searchLoops.get(containerId);
    if (!loop || !this.context) return;
    this.searchLoops.delete(containerId);
    const now = this.context.currentTime;
    const stopsAt = immediate ? now + 0.01 : now + 0.12;
    loop.envelope.gain.cancelScheduledValues(now);
    loop.envelope.gain.setValueAtTime(Math.max(0.0001, loop.envelope.gain.value), now);
    loop.envelope.gain.exponentialRampToValueAtTime(0.0001, stopsAt);
    loop.oscillator.stop(stopsAt + 0.01);
    loop.oscillator.onended = () => {
      loop.oscillator.disconnect();
      loop.envelope.disconnect();
    };
  }

  private playCue(audioCue: AudioCue): void {
    if (!this.context || !this.master) return;
    const startedAt = this.context.currentTime;
    audioCue.tones.forEach((tone) => this.playTone(tone, audioCue.gain, startedAt));
    audioCue.noise?.forEach((noise) => this.playNoise(noise, audioCue.gain, startedAt));
  }

  private playNoise(noise: NoiseStep, cueGain: number, startedAt: number): void {
    if (!this.context || !this.master) return;
    if (!this.noiseBuffer) {
      this.noiseBuffer = this.context.createBuffer(1, this.context.sampleRate, this.context.sampleRate);
      const samples = this.noiseBuffer.getChannelData(0);
      for (let index = 0; index < samples.length; index += 1) samples[index] = Math.random() * 2 - 1;
    }
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const envelope = this.context.createGain();
    const startsAt = startedAt + (noise.offsetMs ?? 0) / 1000;
    const duration = noise.durationMs / 1000;
    const endsAt = startsAt + duration;
    const peak = Math.max(0.0001, cueGain * (noise.gain ?? 1));
    source.buffer = this.noiseBuffer;
    filter.type = noise.filter ?? "bandpass";
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(noise.frequency, startsAt);
    filter.frequency.exponentialRampToValueAtTime(noise.endFrequency, endsAt);
    envelope.gain.setValueAtTime(0.0001, startsAt);
    envelope.gain.exponentialRampToValueAtTime(peak, startsAt + Math.min(duration * 0.25, 0.009));
    envelope.gain.exponentialRampToValueAtTime(0.0001, endsAt);
    source.connect(filter).connect(envelope).connect(this.master);
    source.onended = () => { source.disconnect(); filter.disconnect(); envelope.disconnect(); };
    source.start(startsAt, Math.random() * Math.max(0, this.noiseBuffer.duration - duration), duration);
  }

  private playTone(tone: ToneStep, cueGain: number, startedAt: number): void {
    if (!this.context || !this.master) return;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    const startsAt = startedAt + (tone.offsetMs ?? 0) / 1000;
    const endsAt = startsAt + tone.durationMs / 1000;
    const peak = Math.min(0.7, cueGain * (tone.gain ?? 1));

    oscillator.type = tone.waveform ?? "sine";
    oscillator.frequency.setValueAtTime(tone.frequency, startsAt);
    oscillator.frequency.exponentialRampToValueAtTime(tone.endFrequency ?? tone.frequency, endsAt);
    envelope.gain.setValueAtTime(0.0001, startsAt);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), startsAt + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, endsAt);
    oscillator.connect(envelope);
    envelope.connect(this.master);
    oscillator.start(startsAt);
    oscillator.stop(endsAt + 0.02);
  }
}
