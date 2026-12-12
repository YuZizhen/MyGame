import { describe, expect, it } from "vitest";
import {
  ASSAULT_RIG,
  BASIC_RIG,
  CONTAINER_OPTIONS,
  EXPEDITION_BACKPACK,
  HEAVY_RIG,
  autoPlaceItem,
  containerCapacity,
  containerUsedCells,
  createEmptyContainer,
  discardStoredItem,
  equipWeaponFromContainer,
  equipWeapon,
  listContainerItems,
  moveStoredItem,
  moveStoredItemToPosition,
  placeItem,
  removeItem,
  rotateItemInPlace,
  rotateStoredItem,
  settleExtraction,
  unequipWeaponToContainer,
  validateLoadout,
  weaponDamagePerSecond,
  type ItemInstance,
  type LoadoutState,
} from "./loadout";

function item(overrides: Partial<ItemInstance> & Pick<ItemInstance, "id">): ItemInstance {
  return {
    id: overrides.id,
    definitionId: overrides.definitionId ?? overrides.id,
    name: overrides.name ?? overrides.id,
    width: overrides.width ?? 1,
    height: overrides.height ?? 1,
    tags: overrides.tags ?? ["valuable"],
    value: overrides.value ?? 10,
    corruption: overrides.corruption ?? 0,
    weaponStats: overrides.weaponStats,
  };
}

function expectPlaced<T>(result: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(`Expected placement to succeed, received ${result.error}`);
  return result.value;
}

describe("container grid placement", () => {
  it.each([
    ["rig", [5, 6, 9, 10, 12, 14]],
    ["backpack", [20, 25, 32, 44, 42, 42, 42]],
  ] as const)("offers usable %s layouts at the listed capacities", (kind, capacities) => {
    const definitions = CONTAINER_OPTIONS[kind];
    expect(new Set(definitions.map(({ id }) => id)).size).toBe(capacities.length);
    expect(definitions.map((definition) => containerCapacity(createEmptyContainer(definition, definition.id))))
      .toEqual(capacities);
    for (const definition of definitions) {
      const cargo = item({ id: "cargo", width: 2, height: 3, tags: ["red_cargo", "valuable"] });
      expect(autoPlaceItem(createEmptyContainer(definition, definition.id), cargo).ok)
        .toBe(definition.id !== BASIC_RIG.id && definition.id !== "rig_scout");
      expect(Boolean(definition.purchasePrice)).toBe(definition.id !== BASIC_RIG.id);
    }
  });

  it("requires larger same-capacity backpack compartments for wider cargo", () => {
    const layouts = CONTAINER_OPTIONS.backpack.filter(({ id }) => ["backpack_expedition", "backpack_expanded", "backpack_cargo"].includes(id));
    const containers = layouts.map((definition) => createEmptyContainer(definition, definition.id));
    expect(containers.map(containerCapacity)).toEqual([42, 42, 42]);
    const wide = item({ id: "wide", width: 6, height: 3 });
    const oversize = item({ id: "big", width: 6, height: 6 });
    expect(containers.map((pack) => autoPlaceItem(pack, wide).ok)).toEqual([false, true, true]);
    expect(containers.map((pack) => autoPlaceItem(pack, oversize).ok)).toEqual([false, false, true]);
  });

  it.each([
    ["rig", "rig_patrol", 2, 0],
    ["backpack", "backpack_mountain", 4, 4],
  ] as const)("does not count or accept the cutout cells of %s", (kind, id, blockedX, row) => {
    const definition = CONTAINER_OPTIONS[kind].find((entry) => entry.id === id)!;
    const grid = createEmptyContainer(definition, id);
    const loot = item({ id: "gem" });
    expect(placeItem(grid, "main", loot, blockedX, row)).toEqual({ ok: false, error: "item_outside_pocket" });
    expect(placeItem(grid, "main", loot, blockedX - 1, row).ok).toBe(true);
  });

  it("fits a 2x3 red item into the assault rig main compartment", () => {
    const rig = createEmptyContainer(ASSAULT_RIG, "rig-1");
    const redCargo = item({ id: "red-1", width: 2, height: 3, tags: ["red_cargo", "valuable"] });

    const result = expectPlaced(placeItem(rig, "main", redCargo, 0, 0));

    expect(containerCapacity(result)).toBe(9);
    expect(containerUsedCells(result)).toBe(6);
    expect(result.pockets[0].placements[0]).toMatchObject({ item: redCargo, x: 0, y: 0 });
    expect(rig.pockets.every((pocket) => pocket.placements.length === 0)).toBe(true);
  });

  it("uses a single compartment even when the whole rig has enough cells and supports rotation where it fits", () => {
    const cargo = item({ id: "seal", width: 2, height: 3, tags: ["red_cargo"] });
    const scout = createEmptyContainer(CONTAINER_OPTIONS.rig.find(({ id }) => id === "rig_scout")!, "scout");
    const belt = createEmptyContainer(CONTAINER_OPTIONS.rig.find(({ id }) => id === "rig_belt")!, "belt");
    expect(containerCapacity(scout)).toBe(6);
    expect(autoPlaceItem(scout, cargo)).toEqual({ ok: false, error: "item_outside_pocket" });
    expect(autoPlaceItem(belt, cargo, false).ok).toBe(false);
    expect(expectPlaced(autoPlaceItem(belt, cargo)).pockets[0].placements[0].rotated).toBe(true);
  });

  it("does not let an item cross the edge of the rig grid", () => {
    const rig = createEmptyContainer(ASSAULT_RIG, "rig-1");
    const medicine = item({ id: "medicine-1", width: 2, height: 1, tags: ["medicine"] });

    const result = placeItem(rig, "main", medicine, 1, 0);

    expect(result).toEqual({ ok: false, error: "item_outside_pocket" });
  });

  it("rejects overlapping items without mutating the previous state", () => {
    const backpack = createEmptyContainer(EXPEDITION_BACKPACK, "bag-1");
    const first = expectPlaced(placeItem(backpack, "main", item({ id: "first", width: 2, height: 2 }), 0, 0));

    const result = placeItem(first, "main", item({ id: "second", width: 2, height: 1 }), 1, 1);

    expect(result).toEqual({ ok: false, error: "item_overlaps" });
    expect(first.pockets[0].placements.map((placement) => placement.item.id)).toEqual(["first"]);
    expect(backpack.pockets[0].placements).toHaveLength(0);
  });

  it("rejects fractional dimensions and coordinates", () => {
    const backpack = createEmptyContainer(EXPEDITION_BACKPACK, "bag-1");

    expect(placeItem(backpack, "main", item({ id: "fractional-size", width: 1.5 }), 0, 0)).toEqual({
      ok: false,
      error: "invalid_item_size",
    });
    expect(placeItem(backpack, "main", item({ id: "fractional-position" }), 0.5, 0)).toEqual({
      ok: false,
      error: "item_outside_pocket",
    });
  });

  it("revalidates dimensions after rotation", () => {
    const rig = createEmptyContainer(ASSAULT_RIG, "rig-1");
    const horizontalMagazine = item({ id: "mag-1", width: 2, height: 1, tags: ["ammo"] });

    const unrotated = placeItem(rig, "side", horizontalMagazine, 0, 0, false);
    const rotated = placeItem(rig, "side", horizontalMagazine, 0, 0, true);

    expect(unrotated).toEqual({ ok: false, error: "item_outside_pocket" });
    expect(rotated.ok).toBe(true);
  });

  it("auto-places a 2x3 red item in the backpack", () => {
    const redCargo = item({ id: "red-1", width: 2, height: 3, tags: ["red_cargo", "valuable"] });
    const backpackResult = autoPlaceItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), redCargo);

    expect(backpackResult.ok).toBe(true);
    if (backpackResult.ok) {
      expect(containerCapacity(backpackResult.value)).toBe(42);
      expect(containerUsedCells(backpackResult.value)).toBe(6);
    }
  });

  it.each([ASSAULT_RIG, HEAVY_RIG])("auto-places every item category into $id", (definition) => {
    for (const tag of ["weapon", "ammo", "medicine", "tactical", "tool", "armor", "valuable", "red_cargo"] as const) {
      const rig = expectPlaced(autoPlaceItem(
        createEmptyContainer(definition, "rig-1"),
        item({ id: tag, width: 2, height: 2, tags: [tag] }),
      ));
      expect(listContainerItems(rig).map((entry) => entry.id)).toEqual([tag]);
    }
  });
});

describe("weapon slot", () => {
  it("accepts weapons and rejects ordinary valuables", () => {
    const loadout: LoadoutState = {
      rig: createEmptyContainer(ASSAULT_RIG, "rig-1"),
      backpack: createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"),
    };

    const rejected = equipWeapon(loadout, item({ id: "gem", tags: ["valuable"] }));
    const accepted = equipWeapon(loadout, item({ id: "sword", width: 1, height: 3, tags: ["weapon"] }));

    expect(rejected).toEqual({ ok: false, error: "weapon_required" });
    expect(accepted.ok).toBe(true);
    if (accepted.ok) expect(accepted.value.weapon?.id).toBe("sword");
  });

  it("keeps melee and ranged weapons in independent fixed slots", () => {
    const loadout: LoadoutState = {
      rig: createEmptyContainer(ASSAULT_RIG, "rig"),
      backpack: createEmptyContainer(EXPEDITION_BACKPACK, "bag"),
    };
    const melee = equipWeapon(loadout, item({ id: "sword", tags: ["weapon"] }));
    if (!melee.ok) throw new Error(melee.error);
    const rangedItem = item({ id: "pistol", tags: ["weapon"], weaponStats: { kind: "ranged", damage: 20, attackIntervalMs: 320, critChance: 0, magazineSize: 12, loadedAmmo: 0, reloadMs: 1200, ammoType: "light" } });
    const ranged = equipWeapon(melee.value, rangedItem);

    expect(ranged.ok).toBe(true);
    if (ranged.ok) {
      expect(ranged.value.weapon?.id).toBe("sword");
      expect(ranged.value.rangedWeapon?.id).toBe("pistol");
    }
  });

  it("atomically swaps a stored weapon with the equipped weapon", () => {
    const backpack = expectPlaced(
      placeItem(
        createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"),
        "main",
        item({ id: "axe", width: 2, height: 1, tags: ["weapon"] }),
        0,
        0,
      ),
    );
    const source: LoadoutState = {
      weapon: item({ id: "sword", width: 1, height: 3, tags: ["weapon"] }),
      rig: createEmptyContainer(ASSAULT_RIG, "rig-1"),
      backpack,
    };

    const result = equipWeaponFromContainer(source, "axe", "backpack");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.weapon?.id).toBe("axe");
      expect(result.value.backpack && listContainerItems(result.value.backpack).map((entry) => entry.id)).toEqual(["sword"]);
    }
    expect(source.weapon?.id).toBe("sword");
  });

  it("unequips a weapon only when the backpack can accept it", () => {
    const loadout: LoadoutState = {
      weapon: item({ id: "sword", width: 1, height: 3, tags: ["weapon"] }),
      rig: createEmptyContainer(ASSAULT_RIG, "rig-1"),
      backpack: createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"),
    };

    const result = unequipWeaponToContainer(loadout);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.weapon).toBeUndefined();
      expect(result.value.backpack && listContainerItems(result.value.backpack)[0].id).toBe("sword");
    }
  });

  it("calculates expected weapon output including critical hits", () => {
    const weapon = item({ id: "weapon", tags: ["weapon"] });
    weapon.weaponStats = { damage: 30, attackIntervalMs: 500, critChance: 0.1 };

    expect(weaponDamagePerSecond(weapon)).toBeCloseTo(63);
    expect(weaponDamagePerSecond(item({ id: "valuable" }))).toBeUndefined();
  });
});

describe("cross-container transactions", () => {
  it("moves compatible medicine from backpack to rig", () => {
    const medicine = item({ id: "medicine", tags: ["medicine"] });
    const backpack = expectPlaced(
      placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", medicine, 0, 0),
    );
    const loadout: LoadoutState = {
      rig: createEmptyContainer(ASSAULT_RIG, "rig-1"),
      backpack,
    };

    const result = moveStoredItem(loadout, medicine.id, "backpack", "rig");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(listContainerItems(result.value.rig).map((entry) => entry.id)).toEqual(["medicine"]);
      expect(result.value.backpack && listContainerItems(result.value.backpack)).toEqual([]);
    }
  });

  it("leaves both containers unchanged when the rig has no contiguous space", () => {
    const cargo = item({ id: "cargo", width: 2, height: 2, tags: ["valuable"] });
    const backpack = expectPlaced(
      placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", cargo, 0, 0),
    );
    const strip = item({ id: "strip", width: 2, tags: ["weapon"] });
    const rig = expectPlaced(placeItem(createEmptyContainer(ASSAULT_RIG, "rig-1"), "main", strip, 0, 1));
    const loadout: LoadoutState = { rig, backpack };

    const result = moveStoredItem(loadout, cargo.id, "backpack", "rig");

    expect(result.ok).toBe(false);
    expect(listContainerItems(loadout.rig)).toEqual([strip]);
    expect(listContainerItems(loadout.backpack!).map((entry) => entry.id)).toEqual(["cargo"]);
  });

  it("moves an item to an exact pocket position while preserving its orientation", () => {
    const magazine = item({ id: "magazine", width: 2, height: 1, tags: ["ammo"] });
    const backpack = expectPlaced(
      placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", magazine, 0, 0, true),
    );
    const loadout: LoadoutState = {
      rig: createEmptyContainer(ASSAULT_RIG, "rig-1"),
      backpack,
    };

    const result = moveStoredItemToPosition(loadout, magazine.id, "backpack", "backpack", "main", 3, 2);

    expect(result.ok).toBe(true);
    if (result.ok) {
      const placement = result.value.backpack?.pockets[0].placements[0];
      expect(placement).toMatchObject({ x: 3, y: 2, rotated: true });
    }
    expect(loadout.backpack?.pockets[0].placements[0]).toMatchObject({ x: 0, y: 0, rotated: true });
  });

  it("treats dropping on the original position as an identity-preserving no-op", () => {
    const stored = item({ id: "stored" });
    const backpack = expectPlaced(
      placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", stored, 1, 2),
    );
    const loadout: LoadoutState = {
      rig: createEmptyContainer(ASSAULT_RIG, "rig-1"),
      backpack,
    };

    const result = moveStoredItemToPosition(loadout, stored.id, "backpack", "backpack", "main", 1, 2);

    expect(result).toEqual({ ok: true, value: loadout });
  });

  it("rolls back an exact drag transaction when the destination overlaps", () => {
    const moving = item({ id: "moving", width: 2, height: 1 });
    const blocker = item({ id: "blocker", width: 2, height: 2 });
    const withMoving = expectPlaced(
      placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", moving, 0, 0),
    );
    const backpack = expectPlaced(placeItem(withMoving, "main", blocker, 2, 2));
    const loadout: LoadoutState = {
      rig: createEmptyContainer(ASSAULT_RIG, "rig-1"),
      backpack,
    };

    const result = moveStoredItemToPosition(loadout, moving.id, "backpack", "backpack", "main", 2, 2);

    expect(result).toEqual({ ok: false, error: "item_overlaps" });
    expect(loadout.backpack?.pockets[0].placements.map((placement) => placement.item.id)).toEqual([
      "moving",
      "blocker",
    ]);
  });

  it("moves red cargo to the exact rig position and retains it during drop-pack extraction", () => {
    const cargo = item({ id: "red-cargo", width: 2, height: 3, tags: ["red_cargo", "valuable"], corruption: 30 });
    const carried = item({ id: "bag-loot" });
    const withCargo = expectPlaced(placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", cargo, 0, 0));
    const backpack = expectPlaced(
      placeItem(withCargo, "main", carried, 2, 0),
    );
    const loadout: LoadoutState = {
      rig: createEmptyContainer(ASSAULT_RIG, "rig-1"),
      backpack,
    };

    const moved = expectPlaced(moveStoredItemToPosition(loadout, cargo.id, "backpack", "rig", "main", 0, 0));
    const extracted = settleExtraction(moved, "drop_pack");

    expect(moved.rig.pockets[0].placements[0]).toMatchObject({ x: 0, y: 0, item: cargo });
    expect(extracted.retainedItemIds).toEqual([cargo.id]);
    expect(extracted.droppedItemIds).toEqual([carried.id]);
    expect(extracted.corruptionAfter).toBe(30);
    expect(listContainerItems(loadout.backpack!)).toEqual([cargo, carried]);
  });

  it("moves items across containers and repositions them inside the rig", () => {
    const medicine = item({ id: "medicine", tags: ["medicine"] });
    const magazine = item({ id: "magazine", width: 2, height: 1, tags: ["ammo"] });
    const backpack = expectPlaced(
      placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", medicine, 0, 0),
    );
    const rig = expectPlaced(
      placeItem(createEmptyContainer(ASSAULT_RIG, "rig-1"), "main", magazine, 0, 0),
    );
    const loadout: LoadoutState = { rig, backpack };

    const movedMedicine = expectPlaced(
      moveStoredItemToPosition(loadout, medicine.id, "backpack", "rig", "side", 0, 0),
    );
    const movedMagazine = expectPlaced(
      moveStoredItemToPosition(movedMedicine, magazine.id, "rig", "rig", "main", 0, 2),
    );

    expect(movedMagazine.rig.pockets[1].placements[0]).toMatchObject({ item: medicine, x: 0, y: 0 });
    expect(movedMagazine.rig.pockets[0].placements[0]).toMatchObject({ item: magazine, x: 0, y: 2, rotated: false });
    expect(listContainerItems(movedMagazine.backpack!)).toEqual([]);
  });

  it.each([
    ["missing", 0, 0, "pocket_not_found"],
    ["main", -1, 0, "item_outside_pocket"],
    ["main", 0.5, 0, "item_outside_pocket"],
  ] as const)("rolls back an invalid exact destination (%s, %s, %s)", (pocketId, x, y, error) => {
    const stored = item({ id: "stored" });
    const backpack = expectPlaced(
      placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", stored, 0, 0),
    );
    const loadout: LoadoutState = {
      rig: createEmptyContainer(ASSAULT_RIG, "rig-1"),
      backpack,
    };

    const result = moveStoredItemToPosition(loadout, stored.id, "backpack", "backpack", pocketId, x, y);

    expect(result).toEqual({ ok: false, error });
    expect(loadout.backpack?.pockets[0].placements[0]).toMatchObject({ x: 0, y: 0, item: { id: "stored" } });
  });

  it("removes an item immutably and detects duplicate loadout IDs", () => {
    const duplicate = item({ id: "duplicate", tags: ["medicine"] });
    const rig = expectPlaced(placeItem(createEmptyContainer(ASSAULT_RIG, "rig-1"), "main", duplicate, 0, 0));
    const backpack = expectPlaced(
      placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", duplicate, 0, 0),
    );
    const invalid: LoadoutState = { rig, backpack };

    expect(validateLoadout(invalid)).toEqual({ ok: false, error: "duplicate_item" });
    const removed = removeItem(rig, duplicate.id);
    expect(removed.ok).toBe(true);
    expect(listContainerItems(rig)).toHaveLength(1);
    if (removed.ok) expect(listContainerItems(removed.value.container)).toHaveLength(0);
  });

  it("rotates an item in place without changing its cell origin", () => {
    const magazine = item({ id: "magazine", width: 1, height: 2, tags: ["ammo"] });
    const backpack = expectPlaced(
      placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", magazine, 2, 3),
    );
    const loadout: LoadoutState = {
      rig: createEmptyContainer(ASSAULT_RIG, "rig-1"),
      backpack,
    };

    const result = rotateStoredItem(loadout, magazine.id, "backpack");

    expect(result.ok).toBe(true);
    if (result.ok) {
      const placement = result.value.backpack?.pockets[0].placements[0];
      expect(placement).toMatchObject({ x: 2, y: 3, rotated: true });
    }
  });

  it("keeps the original placement when an in-place rotation would leave its pocket", () => {
    const magazine = item({ id: "magazine", width: 1, height: 2, tags: ["ammo"] });
    const rig = expectPlaced(placeItem(createEmptyContainer(ASSAULT_RIG, "rig-1"), "main", magazine, 0, 2, true));

    const result = rotateItemInPlace(rig, magazine.id);

    expect(result).toEqual({ ok: false, error: "item_outside_pocket" });
    expect(rig.pockets[0].placements[0]).toMatchObject({ rotated: true, x: 0, y: 2 });
  });

  it("returns a discarded item while leaving the source loadout immutable", () => {
    const cargo = item({ id: "cargo", width: 2, height: 2 });
    const backpack = expectPlaced(
      placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", cargo, 0, 0),
    );
    const loadout: LoadoutState = {
      rig: createEmptyContainer(ASSAULT_RIG, "rig-1"),
      backpack,
    };

    const result = discardStoredItem(loadout, cargo.id, "backpack");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.item.id).toBe(cargo.id);
      expect(listContainerItems(result.value.loadout.backpack!)).toEqual([]);
    }
    expect(listContainerItems(loadout.backpack!).map((entry) => entry.id)).toEqual([cargo.id]);
  });
});

describe("extraction settlement", () => {
  function populatedLoadout(): LoadoutState {
    const rigItem = item({ id: "medicine", tags: ["medicine"], corruption: 2 });
    const cargo = item({ id: "red-cargo", width: 2, height: 3, tags: ["red_cargo", "valuable"], corruption: 30 });
    const rig = expectPlaced(placeItem(createEmptyContainer(ASSAULT_RIG, "rig-1"), "main", rigItem, 0, 0));
    const backpack = expectPlaced(placeItem(createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"), "main", cargo, 0, 0));
    return {
      weapon: item({
        id: "sword",
        tags: ["weapon"],
        corruption: 0,
        weaponStats: { damage: 30, attackIntervalMs: 480, critChance: 0 },
      }),
      rig,
      backpack,
    };
  }

  it("keeps weapon, rig, backpack, and all contents after normal extraction", () => {
    const result = settleExtraction(populatedLoadout(), "normal");

    expect(result.retainedItemIds).toEqual(["sword", "medicine", "red-cargo"]);
    expect(result.droppedItemIds).toEqual([]);
    expect(result.retained.backpack?.id).toBe("bag-1");
    expect(result.corruptionAfter).toBe(32);
  });

  it("keeps weapon and rig but drops the backpack and its cargo", () => {
    const source = populatedLoadout();
    const result = settleExtraction(source, "drop_pack");

    expect(result.retainedItemIds).toEqual(["sword", "medicine"]);
    expect(result.droppedItemIds).toEqual(["red-cargo"]);
    expect(result.retained.backpack).toBeUndefined();
    expect(result.droppedBackpack?.id).toBe("bag-1");
    expect(result.corruptionBefore).toBe(32);
    expect(result.corruptionAfter).toBe(2);
    expect(source.backpack?.id).toBe("bag-1");
  });

  it("retains both fixed weapon slots during drop-pack extraction", () => {
    const source = populatedLoadout();
    source.rangedWeapon = item({
      id: "pistol",
      tags: ["weapon"],
      weaponStats: { kind: "ranged", damage: 20, attackIntervalMs: 320, critChance: 0, magazineSize: 12, loadedAmmo: 4, reloadMs: 1200, ammoType: "light" },
    });

    const result = settleExtraction(source, "drop_pack");

    expect(result.retained.weapon?.id).toBe("sword");
    expect(result.retained.rangedWeapon?.id).toBe("pistol");
    expect(result.retainedItemIds).toContain("pistol");
  });

  it("returns a detached snapshot that cannot change with the source loadout", () => {
    const source = populatedLoadout();
    const result = settleExtraction(source, "drop_pack");

    (source.rig as { name: string }).name = "mutated rig";
    (source.backpack as { name: string }).name = "mutated backpack";
    (source.weapon as { name: string }).name = "mutated weapon";
    source.weapon!.weaponStats!.damage = 99;

    expect(result.retained.rig.name).toBe("突击胸挂");
    expect(result.droppedBackpack?.name).toBe("远征背包");
    expect(result.retained.weapon?.name).toBe("sword");
    expect(result.retained.weapon?.weaponStats?.damage).toBe(30);
  });
});

