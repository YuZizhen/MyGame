import { describe, expect, it } from "vitest";
import { absorbArmorDamage, quoteWorkshopRepair, repairArmor } from "./armor";
import { ASSAULT_RIG, createEmptyContainer, autoPlaceItem, listContainerItems, moveStoredItemToPosition,
  placeItem, settleExtraction, type ItemInstance } from "./loadout";

const armor = { tier: 3 as const, currentDurability: 0, maxDurability: 90, damageReduction: 0.55 };
const ammo = (id: string, quantity: number): ItemInstance => ({
  id, definitionId: "light_ammo", name: "轻型弹药", width: 1, height: 1,
  tags: ["ammo"], value: 36, corruption: 0, ammoType: "light", quantity, maxQuantity: 60,
});

function backpack(width: number) {
  return createEmptyContainer({
    id: "test", name: "test", kind: "backpack",
    pockets: [{ id: "main", width, height: 1, offsetX: 0, offsetY: 0 }],
  }, "bag");
}

describe("armor durability", () => {
  it("absorbs damage only up to the remaining durability", () => {
    const first = absorbArmorDamage({ ...armor, currentDurability: 3 }, 20);
    expect(first).toMatchObject({ absorbed: 3, healthDamage: 17, armor: { currentDurability: 0 } });
    expect(absorbArmorDamage(first.armor, 20)).toMatchObject({ absorbed: 0, healthDamage: 20 });
  });

  it("supports both kit grades, partial repair, and paid repair", () => {
    expect(repairArmor(armor, 15, 5)).toMatchObject({ currentDurability: 15, maxDurability: 85 });
    expect(repairArmor(armor, 75, 15)).toMatchObject({ currentDurability: 75, maxDurability: 75 });
    expect(repairArmor({ ...armor, currentDurability: 86 }, 15, 5)).toMatchObject({ currentDurability: 87, maxDurability: 87 });
    expect(repairArmor({ ...armor, currentDurability: 90 }, 15, 5)).toBeUndefined();
    expect(quoteWorkshopRepair(armor)).toMatchObject({ price: 135, armor: { currentDurability: 75, maxDurability: 75 } });
  });

  it("retains equipped armor with its condition during drop-pack extraction", () => {
    const equipped = { ...ammo("vest", 1), tags: ["armor"] as const, armorStats: armor };
    const result = settleExtraction({ rig: createEmptyContainer(ASSAULT_RIG, "rig"), backpack: backpack(1), armor: equipped }, "drop_pack");
    expect(result.retained.armor?.armorStats).toEqual(armor);
    expect(result.retained.armor?.armorStats).not.toBe(armor);
    expect(result.retainedItemIds).toContain("vest");
  });
});

describe("ammo merging", () => {
  it("fills a partial stack and places the remainder only if the whole pickup fits", () => {
    const full = autoPlaceItem(backpack(1), ammo("first", 50));
    if (!full.ok) throw new Error(full.error);
    expect(autoPlaceItem(full.value, ammo("second", 20)).ok).toBe(false);
    expect(listContainerItems(full.value)[0].quantity).toBe(50);
    const first = autoPlaceItem(backpack(2), ammo("first", 50));
    if (!first.ok) throw new Error(first.error);
    const result = autoPlaceItem(first.value, ammo("second", 20));
    if (!result.ok) throw new Error(result.error);
    expect(listContainerItems(result.value).map((item) => item.quantity)).toEqual([60, 10]);
  });

  it("leaves the excess in its original slot when dragging onto a compatible stack", () => {
    const target = placeItem(backpack(2), "main", ammo("target", 50), 0, 0);
    if (!target.ok) throw new Error(target.error);
    const both = placeItem(target.value, "main", ammo("source", 20), 1, 0);
    if (!both.ok) throw new Error(both.error);
    const result = moveStoredItemToPosition({ rig: createEmptyContainer(ASSAULT_RIG, "rig"), backpack: both.value }, "source", "backpack", "backpack", "main", 0, 0);
    if (!result.ok) throw new Error(result.error);
    expect(result.value.backpack?.pockets[0].placements.map(({ x, item }) => [x, item.quantity])).toEqual([[0, 60], [1, 10]]);
  });
});
