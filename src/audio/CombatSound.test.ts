import { expect, it } from "vitest";
import { voices, synthesize, SAMPLE_RATE } from "./CombatSound";
import { getAudioCue } from "./audioCues";

it("routes every rendered combat voice through the cooldown registry and produces finite audio", () => {
  for (const [name, voice] of Object.entries(voices)) {
    expect(getAudioCue(name), name).toBeDefined();
    const pcm = synthesize(voice);
    expect(pcm.every(Number.isFinite), name).toBe(true);
    expect(
      pcm.some((v) => Math.abs(v) > 0.1),
      name,
    ).toBe(true);
    expect(pcm.at(-1)).toBeCloseTo(0, 7);
  }
});

it("leaves more low-end energy after an axe impact than a light strike", () => {
  function body(name: string) {
    const pcm = synthesize(voices[name]);
    let low = 0,
      energy = 0;
    for (const sample of pcm.slice(0, SAMPLE_RATE * 0.35)) {
      low += 0.025 * (sample - low);
      energy += low * low;
    }
    return energy;
  }
  expect(body("combat.melee.axe-hit")).toBeGreaterThan(body("combat.melee.hit"));
});
