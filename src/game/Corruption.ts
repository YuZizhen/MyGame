import type { ItemRarity } from "../domain/loadout";

export const MAX_EFFECTIVE_CORRUPTION = 100;
const NORMAL_CHEST_CHANCE = 0.01;
const ELITE_CHEST_CHANCE = 0.08;

export function corruptionEffects(points: number) {
  const intensity = Math.min(MAX_EFFECTIVE_CORRUPTION, Math.max(0, points)) / MAX_EFFECTIVE_CORRUPTION;
  const chestDropMultiplier = 1 + intensity * 2;
  return {
    intensity,
    healthMultiplier: 1 + intensity * 0.6,
    damageMultiplier: 1 + intensity * 0.4,
    speedMultiplier: 1 + intensity * 0.2,
    normalChestChance: NORMAL_CHEST_CHANCE * chestDropMultiplier,
    eliteChestChance: ELITE_CHEST_CHANCE * chestDropMultiplier,
  };
}

export function itemCorruption(item: { rarity?: ItemRarity; corruption?: number }): number {
  if (item.corruption !== undefined) return item.corruption;
  return item.rarity === "red" ? 30 : item.rarity === "rare" ? 10 : item.rarity === "magic" ? 3 : 0;
}

export function formatCorruption(points: number): string {
  return String(Math.round(points));
}

export function corruptionBoostLabel(points: number): string {
  if (points <= 0) return "无加成";
  if (points < 33) return "小幅提升";
  return points < 67 ? "中幅提升" : "大幅提升";
}
