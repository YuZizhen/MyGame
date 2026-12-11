import type { ItemInstance } from "../domain/loadout";
import { formatAmmo } from "../domain/relicWeapons";
import { MARKET_CATALOG, type MarketCatalogItem, type PlayerProfile } from "../profile/profileStore";

export interface PreparationGroup {
  item: ItemInstance;
  product?: MarketCatalogItem;
  available: ItemInstance[];
  selected: ItemInstance[];
}

export function preparationCatalog(profile: PlayerProfile): PreparationGroup[] {
  const prepared = new Set(profile.preparedItemIds);
  const groups = new Map<string, PreparationGroup>();
  for (const product of MARKET_CATALOG) {
    const { item } = product;
    groups.set(item.definitionId, { item: { ...item, id: `catalog:${product.sku}` }, product, available: [], selected: [] });
  }
  for (const item of profile.warehouse) {
    let group = groups.get(item.definitionId);
    if (!group) {
      group = { item, available: [], selected: [] };
      groups.set(item.definitionId, group);
    }
    (prepared.has(item.id) ? group.selected : group.available).push(item);
  }
  for (const group of groups.values()) {
    group.available.sort((first, second) =>
      (second.armorStats?.currentDurability ?? second.quantity ?? second.weaponStats?.loadedAmmo ?? 0)
      - (first.armorStats?.currentDurability ?? first.quantity ?? first.weaponStats?.loadedAmmo ?? 0)
      || first.corruption - second.corruption);
  }
  return [...groups.values()];
}

export function preparationQuantity(group: PreparationGroup, items: ItemInstance[]): string {
  if (group.item.tags.includes("ammo")) {
    const rounds = items.reduce((total, item) => total + (item.quantity ?? 0), 0);
    return formatAmmo(rounds, group.item.ammoType);
  }
  return `${items.length} 件`;
}
