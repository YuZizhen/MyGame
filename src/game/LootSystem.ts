import type { ChestType, LootItem, LootRarity } from "./types";
import type { AmmoType, MedicalStats, WeaponStats } from "../domain/loadout";
import { corruptionEffects } from "./Corruption";
import { RELIC_STOCK } from "../domain/relicWeapons";

export function rollEnemyChest(isElite: boolean, roll: number, corruption = 0): "supply" | "reliquary" | undefined {
  const effect = corruptionEffects(corruption);
  if (isElite) return roll < effect.eliteChestChance ? "reliquary" : undefined;
  return roll < effect.normalChestChance ? "supply" : undefined;
}

interface LootTemplate {
  id: string;
  name: string;
  width: number;
  height: number;
  baseValue: number;
  icon: LootItem["icon"];
  tags: LootItem["tags"];
  weaponBase?: Pick<WeaponStats, "damage" | "attackIntervalMs" | "range">;
  rangedBase?: Omit<WeaponStats, "critChance">;
  ammoType?: AmmoType;
  medicalStats?: MedicalStats;
  armorStats?: LootItem["armorStats"];
}

const TEMPLATES: LootTemplate[] = [
  { id: "field_bandage", name: "战地绷带", width: 1, height: 1, baseValue: 16, icon: "pouch", tags: ["medicine"], medicalStats: { healAmount: 25, useTimeMs: 900 } },
  { id: "field_medkit", name: "野战医疗包", width: 1, height: 2, baseValue: 38, icon: "medkit", tags: ["medicine"], medicalStats: { healAmount: 50, useTimeMs: 1800 } },
  { id: "light_ammo", name: "轻型弹药", width: 1, height: 1, baseValue: 36, icon: "ammo", tags: ["ammo"], ammoType: "light" },
  { id: "rifle_ammo", name: "步枪弹药", width: 1, height: 2, baseValue: 54, icon: "ammo", tags: ["ammo"], ammoType: "rifle" },
  { id: "flash_charge", name: "闪光药剂", width: 1, height: 1, baseValue: 24, icon: "gem", tags: ["tactical"] },
  { id: "ember_gem", name: "余烬宝石", width: 1, height: 1, baseValue: 28, icon: "gem", tags: ["valuable"] },
  { id: "old_coin_pouch", name: "旧王钱袋", width: 1, height: 1, baseValue: 20, icon: "pouch", tags: ["valuable"] },
  { id: "oath_ring", name: "铁誓指环", width: 1, height: 1, baseValue: 24, icon: "ring", tags: ["valuable"] },
  { id: "ash_blade", name: "灰烬长剑", width: 1, height: 2, baseValue: 34, icon: "blade", tags: ["weapon", "valuable"], weaponBase: { damage: 30, attackIntervalMs: 480 } },
  { id: "service_pistol", name: "制式手枪", width: 1, height: 2, baseValue: 95, icon: "pistol", tags: ["weapon", "valuable"], rangedBase: { kind: "ranged", damage: 20, attackIntervalMs: 320, range: 720, magazineSize: 12, loadedAmmo: 0, reloadMs: 1200, ammoType: "light" } },
  { id: "semi_rifle", name: "半自动步枪", width: 1, height: 3, baseValue: 220, icon: "rifle", tags: ["weapon", "valuable"], rangedBase: { kind: "ranged", damage: 28, attackIntervalMs: 220, range: 900, magazineSize: 15, loadedAmmo: 0, reloadMs: 1800, ammoType: "rifle" } },
  { id: "sealed_scroll", name: "封蜡卷筒", width: 1, height: 2, baseValue: 30, icon: "scroll", tags: ["tool", "valuable"] },
  { id: "warden_helm", name: "守卫头盔", width: 2, height: 1, baseValue: 36, icon: "helm", tags: ["armor", "valuable"] },
  { id: "breach_axe", name: "裂口战斧", width: 2, height: 1, baseValue: 38, icon: "axe", tags: ["weapon", "valuable"], weaponBase: { damage: 34, attackIntervalMs: 600 } },
  { id: "oath_plate", name: "旧誓胸甲", width: 2, height: 2, baseValue: 58, icon: "armor", tags: ["armor", "valuable"], armorStats: { tier: 2, currentDurability: 70, maxDurability: 70, damageReduction: 0.42 } },
  { id: "corrupt_tablet", name: "腐化石板", width: 2, height: 2, baseValue: 64, icon: "relic", tags: ["valuable"] },
];

const RELIC_TEMPLATES: LootTemplate[] = RELIC_STOCK.map(({ item }) => ({
  id: item.definitionId, name: item.name, width: item.width, height: item.height, baseValue: item.value,
  icon: item.icon, tags: [...item.tags],
  weaponBase: "weaponStats" in item && item.weaponStats.kind === "melee" ? item.weaponStats : undefined,
  rangedBase: "weaponStats" in item && item.weaponStats.kind === "ranged" ? item.weaponStats : undefined,
  ammoType: "ammoType" in item ? item.ammoType : undefined,
}));
const RELIC_SUPPLIES = RELIC_TEMPLATES.filter((item) => item.ammoType);

const BOSS_RED_TEMPLATE: LootTemplate = {
  id: "warden_idol",
  name: "守门人赤红雕像",
  width: 2,
  height: 3,
  baseValue: 220,
  icon: "relic",
  tags: ["red_cargo", "valuable"],
};

const RED_CARGO: LootTemplate[] = [
  { id: "molten_reliquary", name: "熔心圣匣", width: 2, height: 3, baseValue: 172, icon: "relic", tags: ["red_cargo", "valuable"] },
  { id: "ember_royal_seal", name: "烬王印玺", width: 2, height: 2, baseValue: 138, icon: "relic", tags: ["red_cargo", "valuable"] },
];

const CHEST_TABLES = {
  supply: { min: 2, max: 4, red: [0.002, 0.01], rare: [0.02, 0.06], magic: [0.18, 0.25] },
  reliquary: { min: 3, max: 5, red: [0.008, 0.04], rare: [0.10, 0.19], magic: [0.46, 0.52] },
  hidden: { min: 3, max: 6, red: [0.015, 0.075], rare: [0.17, 0.30], magic: [0.50, 0.55] },
  boss: { min: 5, max: 7, red: [0, 0], rare: [0.28, 0.40], magic: [0.62, 0.56] },
} as const;

function seededValue(seed: number): number {
  let value = seed + 0x6d2b79f5;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

export function chestLootOdds(type: ChestType, corruption: number) {
  const table = CHEST_TABLES[type];
  const { intensity } = corruptionEffects(corruption);
  const weight = ([low, high]: readonly [number, number]) => low * (1 - intensity) + high * intensity;
  return { red: weight(table.red), rare: weight(table.rare), magic: weight(table.magic) };
}

export function lootRevealDuration(rarity: LootRarity): number {
  return {
    common: 450,
    magic: 750,
    rare: 1100,
    red: 1600,
  }[rarity];
}

function weaponStatsFor(template: LootTemplate, rarity: LootRarity): WeaponStats | undefined {
  if (!template.weaponBase && !template.rangedBase) return undefined;
  const bonuses = {
    common: { damage: 0, speed: 0, critChance: 0 },
    magic: { damage: 2, speed: 0.03, critChance: 0.02 },
    rare: { damage: 4, speed: 0.06, critChance: 0.04 },
    red: { damage: 4, speed: 0.06, critChance: 0.04 },
  }[rarity];
  const base = template.rangedBase ?? { ...template.weaponBase!, kind: "melee" as const };
  return { ...base, damage: base.damage + bonuses.damage, attackIntervalMs: Math.round(base.attackIntervalMs / (1 + bonuses.speed)), critChance: bonuses.critChance };
}

export function generateChestLoot(chestId: string, type: ChestType, seed: number, corruption = 0): LootItem[] {
  const { min, max } = CHEST_TABLES[type];
  const itemCount = min + Math.floor(seededValue(seed * 23 + 911) * (max - min + 1));
  const odds = chestLootOdds(type, corruption);
  const items: LootItem[] = [];

  for (let index = 0; index < itemCount; index += 1) {
    const templateRoll = seededValue(seed * 41 + index * 97 + 13);
    const rarityRoll = seededValue(seed * 67 + index * 131);
    const supplySlot = type === "supply" && index === 0;
    const bossSlot = type === "boss" && index === 0;
    const redChance = supplySlot ? 0 : odds.red;
    const rarity = bossSlot || rarityRoll < redChance ? "red"
      : rarityRoll < redChance + odds.rare ? "rare"
      : rarityRoll < redChance + odds.rare + odds.magic ? "magic" : "common";
    let template: LootTemplate;
    if (bossSlot) {
      template = BOSS_RED_TEMPLATE;
    } else if (rarity === "red") {
      template = RED_CARGO[Math.floor(templateRoll * RED_CARGO.length)];
    } else {
      const relicRoll = seededValue(seed * 283 + index * 239 + 151);
      const pool = supplySlot ? TEMPLATES.slice(0, 3)
        : relicRoll < (type === "supply" ? 0.10 : 0.16) ? (type === "supply" ? RELIC_SUPPLIES : RELIC_TEMPLATES)
          : TEMPLATES;
      template = pool[Math.floor(templateRoll * pool.length)];
    }
    const multiplier = rarity === "red" ? 8.5 : rarity === "rare" ? 5.5 : rarity === "magic" ? 2.4 : 1;
    const variation = 0.9 + seededValue(seed * 101 + index * 53) * 0.2;
    items.push({
      id: `${chestId}_${index}`,
      templateId: template.id,
      name: template.name,
      width: template.width,
      height: template.height,
      rarity,
      value: Math.round(template.baseValue * multiplier * variation),
      icon: template.icon,
      tags: template.tags,
      weaponStats: weaponStatsFor(template, rarity),
      quantity: template.ammoType
        ? (template.ammoType === "arc" || template.ammoType === "frost" ? 4 + Math.floor(seededValue(seed * 149 + index * 71) * 9)
          : 20 + Math.floor(seededValue(seed * 149 + index * 71) * 41))
        : undefined,
      maxQuantity: template.ammoType ? 60 : undefined,
      ammoType: template.ammoType,
      medicalStats: template.medicalStats ? { ...template.medicalStats } : undefined,
      armorStats: template.armorStats ? { ...template.armorStats } : undefined,
    });
  }

  return items;
}

