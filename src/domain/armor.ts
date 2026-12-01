import { autoPlaceItem, discardStoredItem, validateLoadout, type ArmorStats, type LoadoutResult, type LoadoutState, type StoredContainerSlot } from "./loadout";

export function absorbArmorDamage(armor: ArmorStats, damage: number) {
  const absorbed = Math.min(armor.currentDurability, Math.floor(damage * armor.damageReduction));
  return {
    absorbed,
    healthDamage: damage - absorbed,
    armor: { ...armor, currentDurability: armor.currentDurability - absorbed },
  };
}

export function repairArmor(armor: ArmorStats, restore: number, wear: number): ArmorStats | undefined {
  const missing = armor.maxDurability - armor.currentDurability;
  if (missing <= 0) return undefined;
  const maxDurability = armor.maxDurability - Math.min(wear, missing - 1);
  const currentDurability = Math.min(maxDurability, armor.currentDurability + restore);
  if (currentDurability <= armor.currentDurability) return undefined;
  return { ...armor, currentDurability, maxDurability };
}

export function quoteWorkshopRepair(armor: ArmorStats) {
  const missing = armor.maxDurability - armor.currentDurability;
  if (missing <= 0) return undefined;
  const result = repairArmor(armor, missing, Math.ceil(missing / 6));
  return result && { armor: result, price: Math.ceil(missing * armor.tier / 2) };
}

export function equipArmorFromContainer(loadout: LoadoutState, id: string, source: StoredContainerSlot): LoadoutResult<LoadoutState> {
  const removed = discardStoredItem(loadout, id, source);
  if (!removed.ok) return removed;
  const { item, loadout: next } = removed.value;
  if (!item.armorStats) return { ok: false, error: "item_not_accepted" };
  if (!loadout.armor) return validateLoadout({ ...next, armor: item });
  const target = next[source]!;
  const stored = autoPlaceItem(target, loadout.armor);
  if (!stored.ok) return stored;
  return validateLoadout({ ...next, armor: item, [source]: stored.value });
}

export function unequipArmor(loadout: LoadoutState): LoadoutResult<LoadoutState> {
  if (!loadout.armor) return { ok: false, error: "item_not_found" };
  if (!loadout.backpack) return { ok: false, error: "container_missing" };
  const stored = autoPlaceItem(loadout.backpack, loadout.armor);
  return stored.ok ? { ok: true, value: { ...loadout, armor: undefined, backpack: stored.value } } : stored;
}
