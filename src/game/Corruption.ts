export const MAX_EFFECTIVE_CORRUPTION = 100;
const NORMAL_CHEST_CHANCE = 0.01;
const ELITE_CHEST_CHANCE = 0.08;

export function corruptionEffects(points: number) {
  const intensity = Math.min(MAX_EFFECTIVE_CORRUPTION, Math.max(0, points)) / MAX_EFFECTIVE_CORRUPTION;
  return {
    intensity,
    healthMultiplier: 1 + intensity * 0.6,
    damageMultiplier: 1 + intensity * 0.4,
    speedMultiplier: 1 + intensity * 0.2,
    normalChestChance: NORMAL_CHEST_CHANCE * (1 + intensity * 2),
    eliteChestChance: ELITE_CHEST_CHANCE * (1 + intensity * 2),
  };
}
