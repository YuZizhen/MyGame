export type Waveform = "sine" | "square" | "sawtooth" | "triangle";

export interface ToneStep {
  frequency: number;
  durationMs: number;
  offsetMs?: number;
  gain?: number;
  waveform?: Waveform;
  endFrequency?: number;
}

export interface AudioCue {
  cooldownMs: number;
  gain: number;
  tones: readonly ToneStep[];
  noise?: readonly NoiseStep[];
}

export interface NoiseStep {
  durationMs: number;
  frequency: number;
  endFrequency: number;
  offsetMs?: number;
  gain?: number;
  filter?: "bandpass" | "lowpass";
}
export type AudioRarity = "common" | "magic" | "rare" | "red";

export interface AudioEventPayload {
  containerId?: string;
  rarity?: AudioRarity;
}

const cue = (
  cooldownMs: number,
  gain: number,
  ...tones: ToneStep[]
): AudioCue => ({ cooldownMs, gain, tones });

const impact = (cooldownMs: number, gain: number, noise: NoiseStep[], ...tones: ToneStep[]): AudioCue =>
  ({ cooldownMs, gain, tones, noise });

export const AUDIO_CUES = {
  "container.proximity.enter": cue(1200, 0.18, { frequency: 520, durationMs: 70, waveform: "sine" }),
  "container.search.start": cue(180, 0.2, { frequency: 150, durationMs: 90, waveform: "triangle", endFrequency: 115 }),
  "container.search.loop.start": cue(0, 0.08),
  "container.search.loop.stop": cue(0, 0.08),
  "container.search.cancel": cue(180, 0.18, { frequency: 190, durationMs: 110, waveform: "square", endFrequency: 90 }),
  "container.search.complete": cue(220, 0.18, { frequency: 340, durationMs: 90, waveform: "triangle", endFrequency: 520 }),
  "container.open": cue(
    250,
    0.26,
    { frequency: 105, durationMs: 150, waveform: "triangle", endFrequency: 75 },
    { frequency: 420, durationMs: 120, offsetMs: 90, waveform: "sine", endFrequency: 620 },
  ),
  "loot.search.item.start": cue(90, 0.12, { frequency: 190, durationMs: 80, waveform: "triangle", endFrequency: 240 }),
  "loot.search.item.cancel": cue(120, 0.13, { frequency: 210, durationMs: 90, waveform: "square", endFrequency: 120 }),
  "loot.search.item.reveal": cue(
    80,
    0.16,
    { frequency: 420, durationMs: 70, waveform: "triangle", endFrequency: 520 },
  ),
  "loot.item.pickup": cue(70, 0.16, { frequency: 720, durationMs: 75, waveform: "sine", endFrequency: 920 }),
  "loot.item.pickup_failed": cue(350, 0.2, { frequency: 150, durationMs: 130, waveform: "square", endFrequency: 95 }),
  "inventory.item.place": cue(70, 0.13, { frequency: 260, durationMs: 60, waveform: "triangle", endFrequency: 210 }),
  "inventory.item.rotate": cue(90, 0.12, { frequency: 390, durationMs: 55, waveform: "square", endFrequency: 480 }),
  "inventory.item.reject": cue(300, 0.16, { frequency: 130, durationMs: 100, waveform: "square", endFrequency: 80 }),
  "player.footstep": cue(100, 0.07,
    { frequency: 105, durationMs: 52, waveform: "triangle", endFrequency: 46 },
    { frequency: 330, durationMs: 22, waveform: "triangle", endFrequency: 120, gain: 0.25 }),
  "player.dodge": cue(120, 0.16, { frequency: 240, durationMs: 120, waveform: "sawtooth", endFrequency: 90 }),
  "player.melee.swing": impact(90, 0.22, [
    { frequency: 4300, endFrequency: 1250, durationMs: 91 },
  ], { frequency: 1035, endFrequency: 515, durationMs: 62, gain: 0.21 }),
  "player.melee.axe": impact(90, 0.29, [
    { frequency: 1150, endFrequency: 330, durationMs: 186 },
    { frequency: 650, endFrequency: 190, durationMs: 120, offsetMs: 26, gain: 0.68 },
  ], { frequency: 182, endFrequency: 76, durationMs: 168, waveform: "triangle", gain: 0.37 }),
  "player.ranged.shot": impact(55, 0.29, [
    { frequency: 6900, endFrequency: 1750, durationMs: 64, filter: "lowpass" },
  ], { frequency: 224, endFrequency: 89, durationMs: 64, waveform: "triangle", gain: 0.78 }),
  "player.ranged.rifle": impact(55, 0.34, [
    { frequency: 6100, endFrequency: 690, durationMs: 114, filter: "lowpass" },
    { frequency: 950, endFrequency: 220, durationMs: 168, offsetMs: 34, gain: 0.53 },
  ], { frequency: 137, endFrequency: 46, durationMs: 149, waveform: "triangle" },
  { frequency: 730, endFrequency: 240, durationMs: 46, offsetMs: 56, gain: 0.20 }),
  "weapon.empty": cue(180, 0.14, { frequency: 520, durationMs: 45, waveform: "square", endFrequency: 350 }),
  "weapon.ember.spray": impact(110, 0.27, [
    { frequency: 930, endFrequency: 385, durationMs: 190, filter: "lowpass" },
    { frequency: 2050, endFrequency: 880, durationMs: 128, offsetMs: 18, gain: 0.45 },
  ], { frequency: 112, endFrequency: 57, durationMs: 145, waveform: "triangle", gain: 0.65 }),
  "weapon.arc.discharge": impact(95, 0.28, [
    { frequency: 5100, endFrequency: 530, durationMs: 120 },
    { frequency: 1800, endFrequency: 940, durationMs: 64, offsetMs: 71, gain: 0.53 },
  ], { frequency: 1180, endFrequency: 240, durationMs: 143, waveform: "sawtooth", gain: 0.58 }),
  "weapon.frost.cast": impact(100, 0.23, [
    { frequency: 2950, endFrequency: 1250, durationMs: 81, gain: 0.45 },
  ], { frequency: 645, endFrequency: 1560, durationMs: 118, waveform: "sine" },
  { frequency: 1960, endFrequency: 1220, durationMs: 155, offsetMs: 39, gain: 0.42 }),
  "weapon.frost.impact": impact(90, 0.25, [
    { frequency: 4900, endFrequency: 1720, durationMs: 105 },
  ], { frequency: 1930, endFrequency: 1120, durationMs: 133, gain: 0.57 },
  { frequency: 2560, endFrequency: 2240, durationMs: 61, offsetMs: 27, gain: 0.30 }),
  "weapon.saw.spin": impact(125, 0.17, [
    { frequency: 1120, endFrequency: 760, durationMs: 128, gain: 0.55 },
  ], { frequency: 158, endFrequency: 285, durationMs: 148, waveform: "sawtooth", gain: 0.54 }),
  "weapon.saw.cut": impact(120, 0.25, [
    { frequency: 3600, endFrequency: 1080, durationMs: 96 },
    { frequency: 2130, endFrequency: 770, durationMs: 71, offsetMs: 48, gain: 0.6 },
  ], { frequency: 264, endFrequency: 118, durationMs: 139, waveform: "triangle", gain: 0.68 }),
  "weapon.reload.start": cue(120, 0.12, { frequency: 260, durationMs: 65, waveform: "triangle", endFrequency: 190 }),
  "weapon.reload.complete": cue(120, 0.15, { frequency: 310, durationMs: 65, waveform: "square", endFrequency: 440 }),
  "combat.melee.hit": impact(65, 0.30, [
    { frequency: 2350, endFrequency: 560, durationMs: 75 },
  ], { frequency: 165, endFrequency: 66, durationMs: 89, waveform: "triangle" }),
  "combat.melee.axe-hit": impact(65, 0.34, [
    { frequency: 1350, endFrequency: 235, durationMs: 134, filter: "lowpass" },
  ], { frequency: 111, endFrequency: 39, durationMs: 181, waveform: "triangle" },
  { frequency: 310, endFrequency: 118, durationMs: 76, offsetMs: 22, gain: 0.43, waveform: "triangle" }),
  "combat.critical": impact(95, 0.33, [
    { frequency: 4200, endFrequency: 570, durationMs: 100, gain: 0.8, filter: "lowpass" },
  ], { frequency: 148, endFrequency: 49, durationMs: 158, waveform: "triangle" },
  { frequency: 1267, endFrequency: 1101, durationMs: 163, offsetMs: 18, gain: 0.44 },
  { frequency: 2039, endFrequency: 1831, durationMs: 102, gain: 0.23 }),
  "combat.armor.hit": impact(105, 0.28, [
    { frequency: 3350, endFrequency: 1720, durationMs: 81 },
  ], { frequency: 855, endFrequency: 740, durationMs: 187, gain: 0.7 },
  { frequency: 1480, endFrequency: 1390, durationMs: 116, gain: 0.48 },
  { frequency: 2390, durationMs: 84, gain: 0.22 }),
  "combat.ranged.hit": impact(65, 0.23, [
    { frequency: 1150, endFrequency: 450, durationMs: 65, filter: "lowpass" },
  ], { frequency: 188, endFrequency: 63, durationMs: 78, waveform: "triangle", gain: 0.8 }),
  "combat.shot.wall": impact(65, 0.19, [
    { frequency: 2950, endFrequency: 625, durationMs: 110 },
    { frequency: 1100, endFrequency: 665, durationMs: 66, offsetMs: 22, gain: 0.5 },
  ], { frequency: 460, endFrequency: 180, durationMs: 68, waveform: "triangle", gain: 0.24 }),
  "combat.enemy.kill": cue(
    110,
    0.2,
    { frequency: 160, durationMs: 100, waveform: "triangle", endFrequency: 90 },
    { frequency: 360, durationMs: 100, offsetMs: 65, waveform: "sine" },
  ),
  "player.hurt": cue(180, 0.26, { frequency: 110, durationMs: 180, waveform: "sawtooth", endFrequency: 55 }),
  "player.heal": cue(
    220,
    0.2,
    { frequency: 330, durationMs: 100, waveform: "sine", endFrequency: 440 },
    { frequency: 660, durationMs: 180, offsetMs: 80, waveform: "sine", endFrequency: 880 },
  ),
  "boss.attack.telegraph": cue(450, 0.22, { frequency: 80, durationMs: 420, waveform: "sine", endFrequency: 155 }),
  "boss.encounter.start": cue(
    1200,
    0.28,
    { frequency: 55, durationMs: 700, waveform: "sawtooth", endFrequency: 82 },
    { frequency: 110, durationMs: 520, offsetMs: 240, waveform: "sine", endFrequency: 72 },
  ),
  "boss.defeated": cue(
    1200,
    0.28,
    { frequency: 90, durationMs: 300, waveform: "triangle", endFrequency: 55 },
    { frequency: 440, durationMs: 220, offsetMs: 250, waveform: "sine" },
    { frequency: 660, durationMs: 360, offsetMs: 430, waveform: "sine" },
  ),
  "map.poi.discovered": cue(
    600,
    0.17,
    { frequency: 480, durationMs: 90, waveform: "sine" },
    { frequency: 640, durationMs: 120, offsetMs: 100, waveform: "sine" },
  ),
  "run.victory": cue(
    1800,
    0.3,
    { frequency: 392, durationMs: 180, waveform: "sine" },
    { frequency: 523, durationMs: 180, offsetMs: 170, waveform: "sine" },
    { frequency: 659, durationMs: 420, offsetMs: 340, waveform: "sine" },
  ),
  "run.failure": cue(
    1800,
    0.27,
    { frequency: 220, durationMs: 220, waveform: "triangle" },
    { frequency: 165, durationMs: 260, offsetMs: 190, waveform: "triangle" },
    { frequency: 110, durationMs: 420, offsetMs: 410, waveform: "triangle" },
  ),
} as const satisfies Record<string, AudioCue>;

const PICKUP_RARITY_CUES: Record<AudioRarity, AudioCue> = {
  common: AUDIO_CUES["loot.item.pickup"],
  magic: cue(
    70,
    0.18,
    { frequency: 720, durationMs: 75, waveform: "sine", endFrequency: 980 },
    { frequency: 1180, durationMs: 90, offsetMs: 55, waveform: "sine" },
  ),
  rare: cue(
    90,
    0.22,
    { frequency: 660, durationMs: 100, waveform: "sine" },
    { frequency: 880, durationMs: 120, offsetMs: 80, waveform: "sine" },
    { frequency: 1175, durationMs: 170, offsetMs: 170, waveform: "sine" },
  ),
  red: cue(
    180,
    0.27,
    { frequency: 220, durationMs: 160, waveform: "triangle", endFrequency: 330 },
    { frequency: 660, durationMs: 220, offsetMs: 110, waveform: "sine" },
    { frequency: 990, durationMs: 360, offsetMs: 260, waveform: "sine" },
  ),
};

const REVEAL_RARITY_CUES: Record<AudioRarity, AudioCue> = {
  common: AUDIO_CUES["loot.search.item.reveal"],
  magic: cue(
    320,
    0.22,
    { frequency: 620, durationMs: 110, waveform: "sine" },
    { frequency: 830, durationMs: 150, offsetMs: 90, waveform: "sine" },
    { frequency: 1110, durationMs: 180, offsetMs: 190, waveform: "sine" },
  ),
  rare: cue(
    420,
    0.25,
    { frequency: 440, durationMs: 130, waveform: "triangle" },
    { frequency: 660, durationMs: 170, offsetMs: 110, waveform: "sine" },
    { frequency: 880, durationMs: 260, offsetMs: 250, waveform: "sine" },
  ),
  red: cue(
    700,
    0.3,
    { frequency: 110, durationMs: 300, waveform: "sawtooth", endFrequency: 165 },
    { frequency: 550, durationMs: 220, offsetMs: 180, waveform: "sine" },
    { frequency: 825, durationMs: 420, offsetMs: 360, waveform: "sine" },
  ),
};

export type AudioEventName = keyof typeof AUDIO_CUES;

export function getAudioCue(eventName: string, payload?: AudioEventPayload): AudioCue | undefined {
  if (eventName === "loot.item.pickup") {
    return PICKUP_RARITY_CUES[payload?.rarity ?? "common"];
  }
  if (eventName === "loot.search.item.reveal") {
    return REVEAL_RARITY_CUES[payload?.rarity ?? "common"];
  }
  return AUDIO_CUES[eventName as AudioEventName];
}
