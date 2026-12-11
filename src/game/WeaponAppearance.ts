import { isRangedWeapon, type ItemInstance } from "../domain/loadout";

export type MeleeLook = "blade" | "axe" | "crystal-saw";
export type RangedLook = "pistol" | "rifle" | "ember-projector" | "arc-projector" | "crystal-staff";

export function meleeLook(item: ItemInstance | undefined): MeleeLook {
  if (item?.definitionId === "crystal_saw" || item?.icon === "crystal-saw") return "crystal-saw";
  return item?.icon === "axe" || item?.definitionId === "breach_axe" ? "axe" : "blade";
}

export function rangedLook(item: ItemInstance | undefined): RangedLook {
  if (item?.weaponStats?.ammoType === "fuel") return "ember-projector";
  if (item?.weaponStats?.ammoType === "arc") return "arc-projector";
  if (item?.weaponStats?.ammoType === "frost") return "crystal-staff";
  return item?.icon === "rifle" || item?.weaponStats?.ammoType === "rifle" ? "rifle" : "pistol";
}

export function weaponLook(item: ItemInstance | undefined): MeleeLook | RangedLook {
  return isRangedWeapon(item) ? rangedLook(item) : meleeLook(item);
}
