import { describe, expect, it } from "vitest";
import { applyCrystalChill, chilledMovement } from "./CrystalChill";
import { crystalContactDistance } from "./CrystalProjectile";

describe("crystal chill", () => {
  it("freezes ordinary enemies on the second hit and prevents immediate refreezing", () => {
    const chilled = applyCrystalChill(undefined, "ordinary", 100);
    expect(chilledMovement(chilled, 101)).toBe(0.55);
    const frozen = applyCrystalChill(chilled, "ordinary", 650);
    expect(chilledMovement(frozen, 1299)).toBe(0);
    expect(chilledMovement(frozen, 1300)).toBe(0.55);
    const protectedHit = applyCrystalChill(frozen, "ordinary", 1900);
    expect(protectedHit.frozenUntil).toBe(1300);
    expect(protectedHit.stacks).toBe(0);
    const reset = applyCrystalChill(protectedHit, "ordinary", 2150);
    expect(applyCrystalChill(reset, "ordinary", 2700).frozenUntil).toBe(3350);
  });

  it("expires the combo and gives heavy enemies movement-only resistance", () => {
    const chilled = applyCrystalChill(undefined, "ordinary", 100);
    expect(chilledMovement(chilled, 1700)).toBe(1);
    expect(applyCrystalChill(chilled, "ordinary", 1700).stacks).toBe(1);
    for (const [resistance, multiplier] of [["elite", 0.72], ["boss", 0.85]] as const) {
      const first = applyCrystalChill(undefined, resistance, 100);
      const second = applyCrystalChill(first, resistance, 650);
      expect(second.frozenUntil).toBe(0);
      expect(chilledMovement(second, 651)).toBe(multiplier);
      expect(chilledMovement(second, 2250)).toBe(1);
    }
  });
});

it("finds crystal impact along the flight path at high speed and ignores targets behind it", () => {
  const origin = { x: 0, y: 0 };
  const forward = { x: 1, y: 0 };
  expect(crystalContactDistance(origin, forward, { x: 40, y: 3 }, 5)).toBe(36);
  expect(crystalContactDistance(origin, forward, { x: 40, y: 6 }, 5)).toBe(Infinity);
  expect(crystalContactDistance(origin, forward, { x: -8, y: 0 }, 5)).toBe(Infinity);
  expect(crystalContactDistance(origin, forward, { x: 2, y: 0 }, 5)).toBe(0);
});
