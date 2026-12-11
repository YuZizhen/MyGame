export type ChillResistance = "ordinary" | "elite" | "boss";

export interface CrystalChill {
  stacks: number;
  slowsUntil: number;
  frozenUntil: number;
  canFreezeAt: number;
  multiplier: number;
}

const CHILL_DURATION = 1_600;
const FREEZE_DURATION = 650;
const THAW_PROTECTION = 850;
const SLOW_MULTIPLIERS = { ordinary: 0.55, elite: 0.72, boss: 0.85 } as const;

export function applyCrystalChill(previous: CrystalChill | undefined, resistance: ChillResistance, now: number): CrystalChill {
  let canFreezeAt = previous?.canFreezeAt ?? 0;
  let frozenUntil = previous?.frozenUntil ?? 0;
  let stacks = 0;
  if (resistance === "ordinary" && now >= canFreezeAt) {
    stacks = previous && now < previous.slowsUntil ? previous.stacks + 1 : 1;
    if (stacks >= 2) {
      frozenUntil = now + FREEZE_DURATION;
      canFreezeAt = frozenUntil + THAW_PROTECTION;
      stacks = 0;
    }
  }
  return { stacks, slowsUntil: now + CHILL_DURATION, frozenUntil, canFreezeAt, multiplier: SLOW_MULTIPLIERS[resistance] };
}

export function chilledMovement(chill: CrystalChill | undefined, now: number): number {
  if (!chill) return 1;
  if (now < chill.frozenUntil) return 0;
  return now < chill.slowsUntil ? chill.multiplier : 1;
}
