import type { AmmoType, ItemInstance } from "./loadout";

export const FLAME_SPREAD = Math.PI / 6;
export const ARC_CHAIN_RANGE = 166;
export const ARC_CHAIN_LIMIT = 2;
export const ARC_CHAIN_DAMAGE_MULTIPLIER = 0.65;

export const AMMO_INFO: Record<AmmoType, { name: string; unit: string; load: string }> = {
  light: { name: "轻型弹药", unit: "发", load: "换弹" },
  rifle: { name: "步枪弹药", unit: "发", load: "换弹" },
  fuel: { name: "余烬燃油", unit: "单位", load: "补充燃油" },
  arc: { name: "雷晶芯", unit: "枚", load: "更换晶芯" },
  frost: { name: "霜晶碎片", unit: "枚", load: "装填霜晶" },
};

export function formatAmmo(quantity: number, type?: AmmoType): string {
  return `${quantity} ${type ? AMMO_INFO[type].unit : "发"}`;
}

export const RELIC_STOCK = [
  { sku: "ember_projector", price: 185, item: {
    definitionId: "ember_projector", name: "余烬喷射器", width: 2, height: 2, tags: ["weapon", "valuable"],
    icon: "ember-projector", value: 185, corruption: 0, rarity: "magic",
    weaponStats: { kind: "ranged", damage: 12, attackIntervalMs: 205, critChance: 0, range: 218, magazineSize: 24,
      loadedAmmo: 0, reloadMs: 1450, ammoType: "fuel" },
  } },
  { sku: "arc_projector", price: 255, item: {
    definitionId: "arc_projector", name: "雷弧发射器", width: 1, height: 3, tags: ["weapon", "valuable"],
    icon: "arc-projector", value: 255, corruption: 0, rarity: "magic",
    weaponStats: { kind: "ranged", damage: 27, attackIntervalMs: 570, critChance: 0.04, range: 480, magazineSize: 8,
      loadedAmmo: 0, reloadMs: 1550, ammoType: "arc" },
  } },
  { sku: "ember_fuel", price: 33, item: {
    definitionId: "ember_fuel", name: AMMO_INFO.fuel.name, width: 1, height: 2, tags: ["ammo"],
    icon: "fuel", value: 45, corruption: 0, ammoType: "fuel", quantity: 60, maxQuantity: 60,
  } },
  { sku: "arc_cell", price: 48, item: {
    definitionId: "arc_cell", name: AMMO_INFO.arc.name, width: 1, height: 1, tags: ["ammo"],
    icon: "arc-cell", value: 280, corruption: 0, ammoType: "arc", quantity: 12, maxQuantity: 60,
  } },
  { sku: "crystal_staff", price: 210, item: {
    definitionId: "crystal_staff", name: "结晶法杖", width: 1, height: 3, tags: ["weapon", "valuable"],
    icon: "crystal-staff", value: 210, corruption: 0, rarity: "magic",
    weaponStats: { kind: "ranged", damage: 18, attackIntervalMs: 550, critChance: 0, range: 520,
      magazineSize: 10, loadedAmmo: 0, reloadMs: 1400, ammoType: "frost" },
  } },
  { sku: "frost_shard", price: 38, item: {
    definitionId: "frost_shard", name: AMMO_INFO.frost.name, width: 1, height: 1, tags: ["ammo"],
    icon: "crystal-shot", value: 180, corruption: 0, ammoType: "frost", quantity: 15, maxQuantity: 60,
  } },
  { sku: "crystal_saw", price: 145, item: {
    definitionId: "crystal_saw", name: "晶齿锯", width: 2, height: 2, tags: ["weapon", "valuable"],
    icon: "crystal-saw", value: 145, corruption: 0, rarity: "magic",
    weaponStats: { kind: "melee", damage: 9, attackIntervalMs: 165, critChance: 0, range: 72 },
  } },
] as const satisfies readonly { sku: string; price: number; item: Omit<ItemInstance, "id"> }[];
