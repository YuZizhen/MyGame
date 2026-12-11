import { isRangedWeapon, type ItemInstance } from "../domain/loadout";

export type MeleeLook = "blade" | "axe";
export type RangedLook = "pistol" | "rifle";

export function meleeLook(item: ItemInstance | undefined): MeleeLook {
  return item?.icon === "axe" || item?.definitionId === "breach_axe" ? "axe" : "blade";
}

export function rangedLook(item: ItemInstance | undefined): RangedLook {
  return item?.icon === "rifle" || item?.weaponStats?.ammoType === "rifle" ? "rifle" : "pistol";
}

export function weaponLook(item: ItemInstance | undefined): MeleeLook | RangedLook {
  return isRangedWeapon(item) ? rangedLook(item) : meleeLook(item);
}
