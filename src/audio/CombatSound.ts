// Render short, reusable samples at a fixed rate. Playback resamples to the device clock.
export const SAMPLE_RATE = 24000;
type Texture = "air" | "steel" | "crush" | "glass" | "arc" | "fire" | "roar" | "shot";
type Voice = [Texture, number, number, number]; // texture, fundamental, decay seconds, level
export const voices: Record<string, Voice> = {
  "player.melee.swing": ["air", 136, 0.24, 0.46],
  "player.melee.axe": ["air", 68, 0.39, 0.68],
  "player.dodge": ["air", 90, 0.29, 0.38],
  "player.ranged.shot": ["shot", 105, 0.29, 0.69],
  "player.ranged.rifle": ["shot", 71, 0.46, 0.8],
  "combat.melee.hit": ["steel", 98, 0.38, 0.79],
  "combat.melee.axe-hit": ["crush", 53, 0.61, 0.95],
  "combat.ranged.hit": ["crush", 104, 0.23, 0.52],
  "combat.shot.wall": ["steel", 173, 0.18, 0.42],
  "combat.critical": ["steel", 61, 0.65, 0.95],
  "combat.enemy.kill": ["crush", 60, 0.48, 0.59],
  "combat.armor.hit": ["steel", 81, 0.32, 0.64],
  "player.hurt": ["crush", 69, 0.32, 0.67],
  "weapon.saw.spin": ["arc", 104, 0.21, 0.42],
  "weapon.saw.cut": ["steel", 132, 0.19, 0.6],
  "weapon.ember.spray": ["fire", 67, 0.33, 0.46],
  "weapon.arc.discharge": ["arc", 81, 0.45, 0.75],
  "weapon.frost.cast": ["glass", 179, 0.41, 0.48],
  "weapon.frost.impact": ["glass", 89, 0.62, 0.78],
  "boss.attack.telegraph": ["roar", 51, 0.64, 0.59],
  "boss.encounter.start": ["roar", 40, 1.65, 0.86],
  "boss.defeated": ["crush", 38, 1.8, 0.95],
  "boss.pulse": ["crush", 43, 1.13, 0.98],
  "boss.charge": ["roar", 65, 0.57, 0.77],
  "boss.sweep": ["air", 49, 0.59, 0.88],
};

export function synthesize([kind, hz, duration, level]: Voice) {
  const rate = SAMPLE_RATE,
    tau = 2 * Math.PI;
  const pcm = new Float32Array(Math.ceil((duration + 0.38) * rate));
  let seed = Math.floor(hz * 1013),
    low = 0,
    mid = 0,
    high = 0,
    phase = 0;
  const noise = () => (seed = (Math.imul(1664525, seed) + 1013904223) | 0) / 2147483648;
  const air = kind === "air",
    roar = kind === "roar",
    ice = kind === "glass",
    metal = kind === "steel",
    bolt = kind === "arc";
  const slow = air || roar || kind === "fire";
  for (let i = 0; i < duration * rate; i++) {
    const t = i / rate,
      u = t / duration;
    const n = noise();
    const swell = Math.sin(Math.PI * Math.pow(u, air ? 0.74 : 1));
    low += 0.032 * (n - low);
    mid += (slow ? 0.04 + 0.13 * swell : 0.26) * (n - mid);
    high += 0.69 * (n - high);
    const attack = slow ? swell : Math.min(1, t * 1100) * Math.exp(-4.9 * u);
    const grain = mid - low;
    // A short initial pitch fall under a noisy transient gives the hit a solid centre.
    phase += ((tau * hz) / rate) * (1 + (slow ? 0.19 * swell : 2.9 * Math.exp(-t * 94)) + 0.04 * grain);
    const body = Math.sin(phase) + 0.4 * Math.sin(phase * 2.03) + 0.21 * Math.sin(phase * 3.16);
    let sample = 0;
    if (slow) {
      const breath = low * 3.4 + grain * (air ? 2.05 : 1.14);
      sample = attack * (breath + body * (air ? 0.13 : roar ? 0.59 : 0.26));
      if (roar) sample += attack * 0.48 * Math.sin(phase * 1.46 + 1.8 * Math.sin(phase * 0.21));
      if (kind === "fire") sample += 0.45 * (high - mid) * attack;
    } else {
      const crack = Math.exp(-t * (kind === "shot" ? 46 : 94));
      sample = attack * (0.83 * body + low * 2.4 + grain * 1.24 + (high - mid) * crack * 2.2);
      if (kind === "crush") sample += attack * (low * 3.6 + Math.sin(phase * 0.51) * 0.39);
      if (kind === "shot") sample += attack * 1.8 * high;
      if (bolt)
        sample +=
          attack * (high * 2.4 + Math.sin(phase * 4.1 + 7 * grain)) * (0.53 + 0.47 * Math.cos(phase * 0.41));
      if (metal || ice) {
        // Inharmonic partials and delayed fractures, with no equal-tempered notes.
        for (let j = 0; j < 5; j++) {
          const d = t - (ice ? 0.019 : 0.004) * j;
          if (d < 0) continue;
          const f = (ice ? 1040 : 484) + hz * 2.1 + j * 337 + j * j * 67;
          sample +=
            (0.17 - j * 0.016) * Math.sin(tau * d * f) * Math.exp(-d * (6 + j * 2)) * Math.min(1, d * 1400);
        }
      }
      if (kind === "crush" || ice || metal) {
        const debris = t % 0.023;
        sample += grain * Math.exp(-debris * 235 - 3 * u) * Math.sin(49 * Math.floor(t / 0.023));
      }
    }
    pcm[i] = level * Math.tanh(sample * 1.32) * Math.min(1, (1 - u) * 18);
  }
  // Scatter early stone-wall reflections. Read only the dry signal to avoid feedback.
  const dry = pcm.slice();
  for (const [ms, gain] of [
    [37, 0.16],
    [63, -0.11],
    [109, 0.084],
    [167, -0.062],
    [238, 0.043],
    [321, 0.028],
  ]) {
    let damped = 0;
    const delay = Math.round((rate * ms) / 1000);
    for (let i = delay; i < pcm.length; i++) {
      damped += 0.34 * (dry[i - delay] - damped);
      pcm[i] += gain * damped;
    }
  }
  return pcm;
}

export class CombatSound {
  private readonly cache = new Map<string, AudioBuffer>();
  private readonly limiter: DynamicsCompressorNode;
  constructor(
    private readonly context: AudioContext,
    destination: AudioNode,
  ) {
    this.limiter = context.createDynamicsCompressor();
    this.limiter.threshold.value = -9;
    this.limiter.ratio.value = 8;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.13;
    this.limiter.connect(destination);
  }
  play(event: string) {
    if (!Object.hasOwn(voices, event)) return false;
    let buffer = this.cache.get(event);
    if (!buffer) {
      const samples = synthesize(voices[event]);
      buffer = this.context.createBuffer(1, samples.length, SAMPLE_RATE);
      buffer.getChannelData(0).set(samples);
      this.cache.set(event, buffer);
    }
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 0.95 + Math.random() * 0.1;
    source.connect(this.limiter);
    source.start();
    return true;
  }
}
