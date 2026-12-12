import { describe, expect, it } from "vitest";
import {
  ASSAULT_RIG,
  BASIC_RIG,
  EXPEDITION_BACKPACK,
  createEmptyContainer,
  autoPlaceItem,
  placeItem,
  settleExtraction,
  type ItemInstance,
  type LoadoutState,
} from "../domain/loadout";
import {
  PROFILE_CORRUPT_BACKUP_KEY,
  PROFILE_SCHEMA_VERSION,
  PROFILE_STORAGE_KEY,
  PROFILE_TEMP_KEY,
  MARKET_SELL_RATES,
  applyExtraction,
  commitContainerChoice,
  commitMarketPurchase,
  commitPreparedToggle,
  commitExtraction,
  commitRunLoss,
  commitRunStart,
  createDefaultProfile,
  commitWarehouseSale,
  commitWarehouseArmorRepair,
  commitWarehouseAmmoMerge,
  loadProfile,
  previewDeployment,
  saveProfile,
  sellWarehouseItem,
  warehouseSaleValue,
  type StorageAdapter,
} from "./profileStore";

class MemoryStorage implements StorageAdapter {
  readonly values = new Map<string, string>();
  failReads = false;
  failWrites = false;

  getItem(key: string): string | null {
    if (this.failReads) throw new Error("read failed");
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error("write failed");
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    if (this.failWrites) throw new Error("write failed");
    this.values.delete(key);
  }
}

it("repairs a damaged prepared vest in place, with an atomic credit charge", () => {
  const storage = new MemoryStorage();
  const vest: ItemInstance = {
    ...item("vest", 210), tags: ["armor"], icon: "armor",
    armorStats: { tier: 3, currentDurability: 0, maxDurability: 90, damageReduction: 0.55 },
  };
  saveProfile(storage, { ...createDefaultProfile(), credits: 134, warehouse: [vest], preparedItemIds: [vest.id] });
  expect(commitWarehouseArmorRepair(storage, vest.id)).toEqual({ ok: false, error: "insufficient_credits" });
  expect(loadProfile(storage).profile.warehouse[0].armorStats?.currentDurability).toBe(0);
  saveProfile(storage, { ...loadProfile(storage).profile, credits: 300 });
  expect(commitWarehouseArmorRepair(storage, vest.id).ok).toBe(true);
  expect(loadProfile(storage).profile).toMatchObject({
    credits: 165, preparedItemIds: [vest.id],
    warehouse: [{ id: vest.id, armorStats: { currentDurability: 75, maxDurability: 75 } }],
  });
});

it("consolidates warehouse stacks without changing the quantity marked for deployment", () => {
  const storage = new MemoryStorage();
  const ammo = (id: string, quantity: number): ItemInstance => ({
    ...item(id, 36), definitionId: "light_ammo", tags: ["ammo"], ammoType: "light", quantity, maxQuantity: 60,
  });
  saveProfile(storage, { ...createDefaultProfile(), credits: 100, warehouse: [ammo("one", 45), ammo("two", 20), ammo("deploy", 25)], preparedItemIds: ["deploy"] });
  expect(commitWarehouseAmmoMerge(storage, "one").ok).toBe(true);
  expect(commitMarketPurchase(storage, "light_ammo", "buy-more").ok).toBe(true);
  const profile = loadProfile(storage).profile;
  expect(profile.preparedItemIds).toEqual(["deploy"]);
  expect(profile.warehouse.map((entry) => entry.quantity)).toEqual([60, 60, 25, 5]);
});

it("counts only the found rounds when a deployed stack brings back mixed ammunition", () => {
  const carried: ItemInstance = {
    ...item("carried", 60), tags: ["ammo"], definitionId: "light_ammo",
    ammoType: "light", quantity: 30, maxQuantity: 60,
  };
  const rig = createEmptyContainer(ASSAULT_RIG, "rig");
  const deployed = autoPlaceItem(rig, { ...carried, deployedAmmoValue: 30 });
  if (!deployed.ok) throw new Error(deployed.error);
  const merged = autoPlaceItem(deployed.value, { ...carried, id: "found", quantity: 15 });
  if (!merged.ok) throw new Error(merged.error);
  const profile = {
    ...createDefaultProfile(),
    activeRun: { id: "run", startedAt: 0, deployedItems: [carried] },
  };
  const extracted = applyExtraction(profile, settleExtraction({ rig: merged.value }, "normal"), 10, "run");
  expect(extracted.totalExtractedValue).toBe(15);
  expect(extracted.warehouse[0].quantity).toBe(45);
  expect(extracted.warehouse[0].deployedAmmoValue).toBeUndefined();
});

function item(id: string, value: number, corruption = 0): ItemInstance {
  return {
    id,
    definitionId: id,
    name: id,
    width: 1,
    height: 1,
    tags: ["valuable"],
    value,
    corruption,
  };
}

function populatedLoadout(): LoadoutState {
  const rigPlacement = placeItem(
    createEmptyContainer(ASSAULT_RIG, "rig-1"),
    "main",
    { ...item("medicine", 15, 2), tags: ["medicine"] },
    0,
    0,
  );
  const backpackPlacement = placeItem(
    createEmptyContainer(EXPEDITION_BACKPACK, "bag-1"),
    "main",
    { ...item("red-cargo", 900, 30), width: 2, height: 3, tags: ["red_cargo", "valuable"] },
    0,
    0,
  );
  if (!rigPlacement.ok || !backpackPlacement.ok) throw new Error("fixture placement failed");
  return {
    weapon: {
      ...item("sword", 20),
      tags: ["weapon"],
      weaponStats: { damage: 30, attackIntervalMs: 480, critChance: 0 },
    },
    rig: rigPlacement.value,
    backpack: backpackPlacement.value,
  };
}

describe("container choice", () => {
  it("uses the default containers for old saves and snapshots custom gear for a raid", () => {
    const storage = new MemoryStorage();
    saveProfile(storage, createDefaultProfile());
    const defaults = previewDeployment([]);
    expect(defaults?.rig.definitionId).toBe(BASIC_RIG.id);
    expect(defaults?.backpack).toBeUndefined();

    expect(commitContainerChoice(storage, "rig", "rig_patrol")).toEqual({ ok: false, error: "container_locked" });
    expect(commitContainerChoice(storage, "rig", "rig_patrol", true).ok).toBe(true);
    expect(commitContainerChoice(storage, "backpack", "backpack_mountain", true).ok).toBe(true);
    const choice = { rig: "rig_patrol", backpack: "backpack_mountain" };
    expect(loadProfile(storage).profile.containerChoice).toEqual(choice);
    const started = commitRunStart(storage, "custom-gear", 15);
    if (!started.ok) throw new Error(started.error);
    expect(loadProfile(storage).profile.activeRun?.containerChoice).toEqual(choice);
    expect(started.profile.activeRun?.paidRigId).toBe("rig_patrol");
    expect(started.profile.ownedRigIds).toEqual([]);
    expect(started.profile.activeRun?.paidBackpackId).toBe("backpack_mountain");
    expect(started.profile.ownedBackpackIds).toEqual([]);
    expect(commitContainerChoice(storage, "rig", ASSAULT_RIG.id)).toEqual({ ok: false, error: "active_run_exists" });
    const packed = previewDeployment([], started.profile.activeRun?.containerChoice)!;
    const extracted = applyExtraction(started.profile, settleExtraction(packed, "drop_pack"), 20, "custom-gear");
    expect(extracted.containerChoice).toEqual({ ...choice, backpack: null });
    expect(extracted.ownedRigIds).toEqual(["rig_patrol"]);
    expect(extracted.lastExtraction?.droppedContainerIds).toEqual([packed.backpack?.id]);
  });

  it("leaves the current selection intact when a different shape cannot fit prepared cargo", () => {
    const storage = new MemoryStorage();
    const cargo = { ...item("wide-cargo", 50), width: 7, height: 5 };
    saveProfile(storage, { ...createDefaultProfile(), warehouse: [cargo] });
    expect(commitContainerChoice(storage, "backpack", "backpack_expanded", true).ok).toBe(true);
    expect(commitPreparedToggle(storage, cargo.id, { fitForDeployment: true }).ok).toBe(true);
    const previous = loadProfile(storage).profile;
    expect(commitContainerChoice(storage, "backpack", "backpack_mountain", true)).toEqual({ ok: false, error: "invalid_selection" });
    expect(commitContainerChoice(storage, "rig", "backpack_transport")).toEqual({ ok: false, error: "invalid_selection" });
    expect(loadProfile(storage).profile).toEqual(previous);
    expect(commitRunStart(storage, "wide-gear", 15).ok).toBe(true);
  });

  it("charges for one owned backpack and blocks purchases the balance cannot cover", () => {
    const storage = new MemoryStorage();
    saveProfile(storage, { ...createDefaultProfile(), credits: 649 });
    expect(commitContainerChoice(storage, "backpack", "backpack_cargo")).toEqual({ ok: false, error: "container_locked" });
    expect(commitContainerChoice(storage, "backpack", "backpack_cargo", true)).toEqual({ ok: false, error: "insufficient_credits" });
    expect(loadProfile(storage).profile.credits).toBe(649);
    expect(commitContainerChoice(storage, "backpack", "backpack_expanded", true).ok).toBe(true);
    expect(commitContainerChoice(storage, "backpack", null).ok).toBe(true);
    expect(commitContainerChoice(storage, "backpack", "backpack_expanded", true).ok).toBe(true);
    expect(loadProfile(storage).profile.credits).toBe(409);
    expect(loadProfile(storage).profile.ownedBackpackIds).toEqual(["backpack_expanded"]);
  });

  it.each(["normal", "drop_pack", "defeat"] as const)("settles the carried equipment after %s", (outcome) => {
    const storage = new MemoryStorage();
    expect(commitContainerChoice(storage, "backpack", "backpack_expanded", true).ok).toBe(true);
    expect(commitContainerChoice(storage, "backpack", "backpack_cargo", true).ok).toBe(true);
    expect(commitContainerChoice(storage, "rig", "rig_scout", true).ok).toBe(true);
    const started = commitRunStart(storage, "paid-pack", 15);
    if (!started.ok) throw new Error(started.error);
    expect(started.profile.ownedBackpackIds).toEqual(["backpack_expanded"]);
    if (outcome === "defeat") {
      expect(commitRunLoss(storage, "paid-pack").ok).toBe(true);
    } else {
      const packed = previewDeployment([], started.profile.activeRun?.containerChoice)!;
      const extraction = settleExtraction(packed, outcome);
      expect(commitExtraction(storage, extraction, 20, "paid-pack").ok).toBe(true);
      expect(commitExtraction(storage, extraction, 21, "paid-pack").ok).toBe(true);
    }
    const profile = loadProfile(storage).profile;
    expect(profile.activeRun).toBeUndefined();
    expect(profile.credits).toBe(1075);
    expect(profile.ownedBackpackIds).toEqual(outcome === "normal" ? ["backpack_expanded", "backpack_cargo"] : ["backpack_expanded"]);
    expect(profile.containerChoice?.backpack).toBe(outcome === "normal" ? "backpack_cargo" : null);
    expect(profile.ownedRigIds).toEqual(outcome === "defeat" ? [] : ["rig_scout"]);
    expect(profile.containerChoice?.rig).toBe(outcome === "defeat" ? BASIC_RIG.id : "rig_scout");
    if (outcome === "defeat") expect(commitContainerChoice(storage, "rig", "rig_scout")).toEqual({ ok: false, error: "container_locked" });
    if (outcome !== "normal") {
      expect(commitContainerChoice(storage, "backpack", "backpack_cargo")).toEqual({ ok: false, error: "container_locked" });
      expect(commitContainerChoice(storage, "backpack", "backpack_cargo", true).ok).toBe(true);
      expect(loadProfile(storage).profile.credits).toBe(425);
    }
  });

  it("converts a legacy unlock and the equipped mountain model into owned backpacks once", () => {
    const storage = new MemoryStorage();
    const { ownedRigIds: _rigs, ownedBackpackIds: _backpacks, ...legacy } = createDefaultProfile();
    const containerChoice = { rig: ASSAULT_RIG.id, backpack: "backpack_mountain" };
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({ ...legacy, schemaVersion: 3, containerChoice, unlockedContainerIds: ["backpack_cargo"] }));
    expect(loadProfile(storage).profile.ownedBackpackIds).toEqual(["backpack_cargo", "backpack_mountain"]);
    expect(loadProfile(storage).profile.ownedRigIds).toEqual([ASSAULT_RIG.id]);
    expect(commitRunStart(storage, "migrated", 15).ok).toBe(true);
    expect(commitRunLoss(storage, "migrated").ok).toBe(true);
    expect(loadProfile(storage).profile.ownedBackpackIds).toEqual(["backpack_cargo"]);
    expect(loadProfile(storage).profile.ownedRigIds).toEqual([]);
    expect(loadProfile(storage).profile.credits).toBe(2000);
  });

  it("lets a player at zero credits salvage and extract with only the five-cell rig", () => {
    const storage = new MemoryStorage();
    saveProfile(storage, { ...createDefaultProfile(), credits: 0 });
    expect(commitContainerChoice(storage, "backpack", EXPEDITION_BACKPACK.id, true)).toEqual({ ok: false, error: "insufficient_credits" });
    expect(commitRunStart(storage, "salvage", 15).ok).toBe(true);
    const packed = previewDeployment([item("salvage-trinket", 10)])!;
    expect(packed.backpack).toBeUndefined();
    expect(commitExtraction(storage, settleExtraction(packed, "drop_pack"), 20, "salvage").ok).toBe(true);
    const profile = loadProfile(storage).profile;
    expect(profile.warehouse.map(({ id }) => id)).toEqual(["salvage-trinket"]);
    expect(previewDeployment([], profile.containerChoice)?.rig.definitionId).toBe(BASIC_RIG.id);
  });

  it("migrates a version three profile's implicit equipped defaults as one-time equipment", () => {
    const storage = new MemoryStorage();
    const { ownedRigIds: _rigs, ...legacy } = createDefaultProfile();
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({ ...legacy, schemaVersion: 3, ownedBackpackIds: ["backpack_expanded"] }));
    const migrated = loadProfile(storage).profile;
    expect(migrated.ownedRigIds).toEqual([ASSAULT_RIG.id]);
    expect(migrated.ownedBackpackIds).toEqual(["backpack_expanded", EXPEDITION_BACKPACK.id]);
    expect(commitRunStart(storage, "old-loadout", 15).ok).toBe(true);
    expect(commitRunLoss(storage, "old-loadout").ok).toBe(true);
    const after = loadProfile(storage).profile;
    expect(after.ownedRigIds).toEqual([]);
    expect(after.ownedBackpackIds).toEqual(["backpack_expanded"]);
    expect(after.containerChoice).toEqual({ rig: BASIC_RIG.id, backpack: null });
  });

  it("leaves the deployed backpack intact when another raid attempts to settle", () => {
    const storage = new MemoryStorage();
    expect(commitContainerChoice(storage, "backpack", "backpack_cargo", true).ok).toBe(true);
    const started = commitRunStart(storage, "current-run", 15);
    if (!started.ok) throw new Error(started.error);
    const oldExtraction = settleExtraction(previewDeployment([])!, "drop_pack");
    expect(commitExtraction(storage, oldExtraction, 20, "old-run")).toEqual({ ok: false, error: "run_mismatch" });
    expect(loadProfile(storage).profile).toEqual(started.profile);
  });
});

describe("profile persistence", () => {
  it("round-trips a versioned profile through the write-ahead key", () => {
    const storage = new MemoryStorage();
    const profile = { ...createDefaultProfile(), revision: 3, credits: 0 };

    expect(saveProfile(storage, profile)).toBe(true);
    expect(storage.values.has(PROFILE_TEMP_KEY)).toBe(false);
    expect(loadProfile(storage)).toEqual({ profile, status: "loaded" });
  });

  it("loads legacy warehouse items without weapon stats", () => {
    const storage = new MemoryStorage();
    const profile = { ...createDefaultProfile(), warehouse: [item("legacy", 12)] };
    storage.values.set(PROFILE_STORAGE_KEY, JSON.stringify(profile));

    const result = loadProfile(storage);

    expect(result.status).toBe("loaded");
    expect(result.profile.warehouse[0].weaponStats).toBeUndefined();
  });

  it("migrates schema version 1 profiles with starting credits", () => {
    const storage = new MemoryStorage();
    const legacy = { ...createDefaultProfile(), schemaVersion: 1, warehouse: [item("legacy", 12)] };
    delete (legacy as Partial<typeof legacy>).credits;
    storage.values.set(PROFILE_STORAGE_KEY, JSON.stringify(legacy));

    const result = loadProfile(storage);

    expect(result.status).toBe("loaded");
    expect(result.profile.schemaVersion).toBe(PROFILE_SCHEMA_VERSION);
    expect(result.profile.credits).toBe(100);
    expect(result.profile.warehouse[0].id).toBe("legacy");
  });

  it("migrates schema version 2 profiles with empty transaction and deployment state", () => {
    const storage = new MemoryStorage();
    const legacy = { ...createDefaultProfile(), schemaVersion: 2 } as Record<string, unknown>;
    delete legacy.processedTransactionIds;
    delete legacy.preparedItemIds;
    storage.values.set(PROFILE_STORAGE_KEY, JSON.stringify(legacy));

    const result = loadProfile(storage);

    expect(result.profile.schemaVersion).toBe(PROFILE_SCHEMA_VERSION);
    expect(result.profile.processedTransactionIds).toEqual([]);
    expect(result.profile.preparedItemIds).toEqual([]);
    expect(result.profile.activeRun).toBeUndefined();
  });

  it.each([
    { damage: 0, attackIntervalMs: 480, critChance: 0 },
    { damage: 30, attackIntervalMs: 0, critChance: 0 },
    { damage: 30, attackIntervalMs: 480, critChance: -0.1 },
    { damage: 30, attackIntervalMs: 480, critChance: 1.1 },
  ])("rejects invalid persisted weapon stats %#", (weaponStats) => {
    const storage = new MemoryStorage();
    const invalid = JSON.stringify({
      ...createDefaultProfile(),
      warehouse: [{ ...item("invalid-weapon", 10), tags: ["weapon"], weaponStats }],
    });
    storage.values.set(PROFILE_STORAGE_KEY, invalid);

    expect(loadProfile(storage).status).toBe("recovered");
    expect(storage.values.get(PROFILE_CORRUPT_BACKUP_KEY)).toBe(invalid);
  });

  it("recovers a valid pending write when the primary value is corrupt", () => {
    const storage = new MemoryStorage();
    const profile = { ...createDefaultProfile(), revision: 4 };
    storage.values.set(PROFILE_STORAGE_KEY, "{broken");
    storage.values.set(PROFILE_TEMP_KEY, JSON.stringify(profile));

    expect(loadProfile(storage)).toEqual({ profile, status: "recovered" });
    expect(storage.values.get(PROFILE_STORAGE_KEY)).toBe(JSON.stringify(profile));
    expect(storage.values.has(PROFILE_TEMP_KEY)).toBe(false);
  });

  it("finishes a newer pending write after a crash before the primary commit", () => {
    const storage = new MemoryStorage();
    const current = { ...createDefaultProfile(), revision: 3 };
    const pending = { ...createDefaultProfile(), revision: 4 };
    storage.values.set(PROFILE_STORAGE_KEY, JSON.stringify(current));
    storage.values.set(PROFILE_TEMP_KEY, JSON.stringify(pending));

    expect(loadProfile(storage)).toEqual({ profile: pending, status: "recovered" });
    expect(storage.values.get(PROFILE_STORAGE_KEY)).toBe(JSON.stringify(pending));
  });

  it("backs up invalid data and returns a clean recoverable profile", () => {
    const storage = new MemoryStorage();
    storage.values.set(PROFILE_STORAGE_KEY, "not-json");

    const result = loadProfile(storage);

    expect(result.status).toBe("recovered");
    expect(result.profile).toEqual(createDefaultProfile());
    expect(storage.values.get(PROFILE_CORRUPT_BACKUP_KEY)).toBe("not-json");
  });

  it("does not overwrite profiles from a newer schema", () => {
    const storage = new MemoryStorage();
    const future = JSON.stringify({ ...createDefaultProfile(), schemaVersion: 99 });
    storage.values.set(PROFILE_STORAGE_KEY, future);

    const result = commitExtraction(storage, settleExtraction(populatedLoadout(), "normal"), 100, "run-1");

    expect(result).toEqual({ ok: false, error: "unsupported_version" });
    expect(storage.values.get(PROFILE_STORAGE_KEY)).toBe(future);
  });

  it("treats missing and invalid schema versions as corrupt rather than future data", () => {
    for (const schemaVersion of [undefined, "1", -1, 0]) {
      const storage = new MemoryStorage();
      const invalid = JSON.stringify({ ...createDefaultProfile(), schemaVersion });
      storage.values.set(PROFILE_STORAGE_KEY, invalid);

      expect(loadProfile(storage).status).toBe("recovered");
      expect(storage.values.get(PROFILE_CORRUPT_BACKUP_KEY)).toBe(invalid);
    }
  });

  it("does not discard a pending write from a newer schema", () => {
    const storage = new MemoryStorage();
    const current = JSON.stringify(createDefaultProfile());
    const futurePending = JSON.stringify({ ...createDefaultProfile(), schemaVersion: 99, revision: 1 });
    storage.values.set(PROFILE_STORAGE_KEY, current);
    storage.values.set(PROFILE_TEMP_KEY, futurePending);

    expect(loadProfile(storage).status).toBe("unsupported");
    expect(storage.values.get(PROFILE_TEMP_KEY)).toBe(futurePending);
  });

  it("reports unavailable storage without throwing", () => {
    const storage = new MemoryStorage();
    storage.failReads = true;

    expect(loadProfile(storage).status).toBe("unavailable");
  });
});

describe("extraction commits", () => {
  it("stores every normally retained item and extraction totals", () => {
    const profile = applyExtraction(
      createDefaultProfile(),
      settleExtraction(populatedLoadout(), "normal"),
      100,
      "run-1",
    );

    expect(profile.warehouse.map((entry) => entry.id)).toEqual(["sword", "medicine", "red-cargo"]);
    expect(profile.totalExtractedValue).toBe(935);
    expect(profile.lastExtraction).toMatchObject({
      mode: "normal",
      retainedValue: 935,
      droppedValue: 0,
      retainedContainerIds: ["rig-1", "bag-1"],
    });
  });

  it("deeply snapshots weapon stats into the warehouse", () => {
    const extraction = settleExtraction(populatedLoadout(), "normal");
    const profile = applyExtraction(createDefaultProfile(), extraction, 100, "run-stats");

    extraction.retained.weapon!.weaponStats!.damage = 99;

    expect(profile.warehouse.find((entry) => entry.id === "sword")?.weaponStats?.damage).toBe(30);
  });

  it("does not store or count free zero-value starter equipment", () => {
    const loadout = populatedLoadout();
    loadout.weapon = { ...loadout.weapon!, value: 0 };

    const profile = applyExtraction(createDefaultProfile(), settleExtraction(loadout, "normal"), 100, "run-free-kit");

    expect(profile.warehouse.map((entry) => entry.id)).toEqual(["medicine", "red-cargo"]);
    expect(profile.lastExtraction?.retainedItemIds).toEqual(["medicine", "red-cargo"]);
    expect(profile.lastExtraction?.retainedValue).toBe(915);
  });

  it("does not store the dropped backpack cargo", () => {
    const storage = new MemoryStorage();
    const result = commitExtraction(
      storage,
      settleExtraction(populatedLoadout(), "drop_pack"),
      100,
      "run-1",
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.profile.warehouse.map((entry) => entry.id)).toEqual(["sword", "medicine"]);
      expect(result.profile.lastExtraction).toMatchObject({
        mode: "drop_pack",
        retainedValue: 35,
        droppedValue: 900,
        droppedContainerIds: ["bag-1"],
      });
    }
  });

  it("commits the same extraction record at most once", () => {
    const storage = new MemoryStorage();
    const extraction = settleExtraction(populatedLoadout(), "normal");

    const first = commitExtraction(storage, extraction, 100, "run-1");
    const repeated = commitExtraction(storage, extraction, 100, "run-1");

    expect(first.ok).toBe(true);
    expect(repeated.ok).toBe(true);
    if (repeated.ok) {
      expect(repeated.profile.successfulExtractions).toBe(1);
      expect(repeated.profile.totalExtractedValue).toBe(935);
      expect(repeated.profile.processedExtractionIds).toEqual(["run-1"]);
    }
  });
});

describe("warehouse trading", () => {
  it("sells one exact warehouse instance at the fixed market rate", () => {
    const profile = {
      ...createDefaultProfile(),
      credits: 10,
      warehouse: [item("keep", 100), item("sell", 101)],
    };

    const result = sellWarehouseItem(profile, "sell");

    expect(MARKET_SELL_RATES.valuable).toBe(0.55);
    expect(warehouseSaleValue(profile.warehouse[1])).toBe(55);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payout).toBe(55);
      expect(result.profile.credits).toBe(65);
      expect(result.profile.warehouse.map((entry) => entry.id)).toEqual(["keep"]);
      expect(profile.warehouse).toHaveLength(2);
    }
  });

  it("commits a sale atomically and cannot sell the same item twice", () => {
    const storage = new MemoryStorage();
    saveProfile(storage, { ...createDefaultProfile(), credits: 100, warehouse: [item("sell-once", 80)] });

    const first = commitWarehouseSale(storage, "sell-once");
    const repeated = commitWarehouseSale(storage, "sell-once");

    expect(first.ok).toBe(true);
    expect(repeated).toEqual({ ok: false, error: "item_not_found" });
    expect(loadProfile(storage).profile).toMatchObject({ credits: 144, warehouse: [] });
  });

  it("uses tag priority so equipment and red cargo cannot claim the valuable rate", () => {
    expect(warehouseSaleValue({ ...item("weapon", 100), tags: ["weapon", "valuable"] })).toBe(35);
    expect(warehouseSaleValue({ ...item("medicine", 100), tags: ["medicine"] })).toBe(45);
    expect(warehouseSaleValue({ ...item("red", 100), tags: ["red_cargo", "valuable"] })).toBe(35);
  });

  it("values a partial ammo stack proportionally while keeping one grid footprint", () => {
    const ammo: ItemInstance = {
      ...item("ammo", 36),
      tags: ["ammo"],
      quantity: 30,
      maxQuantity: 60,
      ammoType: "light",
    };

    expect(warehouseSaleValue(ammo)).toBe(8);
    expect(ammo.width * ammo.height).toBe(1);
  });

  it("makes market purchase transaction ids idempotent", () => {
    const storage = new MemoryStorage();
    saveProfile(storage, { ...createDefaultProfile(), credits: 200 });

    const first = commitMarketPurchase(storage, "light_ammo", "transaction-1");
    const repeated = commitMarketPurchase(storage, "light_ammo", "transaction-1");

    expect(first.ok).toBe(true);
    expect(repeated.ok).toBe(true);
    const profile = loadProfile(storage).profile;
    expect(profile.credits).toBe(176);
    expect(profile.warehouse).toHaveLength(1);
    expect(profile.warehouse[0]).toMatchObject({ quantity: 60, maxQuantity: 60, ammoType: "light" });
  });

  it("does not mutate the profile when credits are insufficient", () => {
    const storage = new MemoryStorage();
    saveProfile(storage, { ...createDefaultProfile(), credits: 10 });

    expect(commitMarketPurchase(storage, "semi_rifle", "too-expensive")).toEqual({ ok: false, error: "insufficient_credits" });
    expect(loadProfile(storage).profile).toMatchObject({ credits: 10, warehouse: [] });
  });
});

describe("deployment transactions", () => {
  const pistol: ItemInstance = {
    ...item("pistol", 95),
    width: 1,
    height: 2,
    tags: ["weapon", "valuable"],
    icon: "pistol",
    weaponStats: { kind: "ranged", damage: 20, attackIntervalMs: 320, critChance: 0, range: 720, magazineSize: 12, loadedAmmo: 0, reloadMs: 1200, ammoType: "light" },
  };
  const ammo: ItemInstance = {
    ...item("ammo-stack", 36),
    tags: ["ammo"],
    quantity: 60,
    maxQuantity: 60,
    ammoType: "light",
  };

  it("moves prepared gear out of the warehouse and loses it on defeat", () => {
    const storage = new MemoryStorage();
    saveProfile(storage, { ...createDefaultProfile(), warehouse: [pistol, ammo] });
    expect(commitPreparedToggle(storage, pistol.id).ok).toBe(true);
    expect(commitPreparedToggle(storage, ammo.id).ok).toBe(true);

    const started = commitRunStart(storage, "run-loss", 100);
    expect(started.ok).toBe(true);
    expect(loadProfile(storage).profile).toMatchObject({ warehouse: [], preparedItemIds: [] });
    expect(loadProfile(storage).profile.activeRun?.deployedItems.map((entry) => entry.id)).toEqual(["pistol", "ammo-stack"]);

    expect(commitRunLoss(storage, "run-loss").ok).toBe(true);
    expect(loadProfile(storage).profile.warehouse).toEqual([]);
    expect(loadProfile(storage).profile.activeRun).toBeUndefined();
  });

  it("returns deployed gear on extraction without counting its purchase value as loot", () => {
    const rigPlacement = placeItem(createEmptyContainer(ASSAULT_RIG, "rig-return"), "main", ammo, 0, 0);
    if (!rigPlacement.ok) throw new Error("fixture placement failed");
    const profile = {
      ...createDefaultProfile(),
      warehouse: [],
      activeRun: { id: "run-return", startedAt: 100, deployedItems: [pistol, ammo] },
    };
    const extraction = settleExtraction({
      rangedWeapon: pistol,
      rig: rigPlacement.value,
      backpack: createEmptyContainer(EXPEDITION_BACKPACK, "bag-return"),
    }, "normal");

    const settled = applyExtraction(profile, extraction, 200, "run-return");

    expect(settled.warehouse.map((entry) => entry.id)).toEqual(["pistol", "ammo-stack"]);
    expect(settled.totalExtractedValue).toBe(0);
    expect(settled.lastExtraction?.retainedValue).toBe(0);
    expect(settled.activeRun).toBeUndefined();
  });

  it("allows one melee plus one ranged weapon but rejects a second weapon of the same kind", () => {
    const storage = new MemoryStorage();
    const axe = { ...pistol, id: "axe", icon: "axe" as const, weaponStats: { damage: 32, attackIntervalMs: 620, critChance: 0 } };
    const rifle = { ...pistol, id: "rifle", icon: "rifle" as const };
    saveProfile(storage, { ...createDefaultProfile(), warehouse: [pistol, axe, rifle] });

    expect(commitPreparedToggle(storage, pistol.id).ok).toBe(true);
    expect(commitPreparedToggle(storage, axe.id).ok).toBe(true);
    expect(commitPreparedToggle(storage, rifle.id)).toEqual({ ok: false, error: "invalid_selection" });
  });

  it("replaces an equipped slot in one preparation transaction and rejects items that do not fit", () => {
    const storage = new MemoryStorage();
    const rifle = { ...pistol, id: "rifle", icon: "rifle" as const };
    const oversized = { ...ammo, id: "oversized", width: 8, height: 8 };
    saveProfile(storage, {
      ...createDefaultProfile(), warehouse: [pistol, rifle, oversized], preparedItemIds: [pistol.id],
    });

    const replacement = commitPreparedToggle(storage, rifle.id, { fitForDeployment: true });
    expect(replacement.ok && replacement.profile.preparedItemIds).toEqual([rifle.id]);
    expect(replacement.ok && replacement.profile.warehouse).toHaveLength(3);
    expect(commitPreparedToggle(storage, oversized.id, { fitForDeployment: true })).toEqual({ ok: false, error: "invalid_selection" });
    expect(loadProfile(storage).profile.preparedItemIds).toEqual([rifle.id]);
  });

  it.each([
    ["ember_projector", "ember_fuel", "fuel"], ["arc_projector", "arc_cell", "arc"], ["crystal_staff", "frost_shard", "frost"],
  ] as const)(
    "purchases, saves, and deploys %s with its own ammo", (weaponSku, ammoSku, ammoType) => {
      const storage = new MemoryStorage();
      expect(commitMarketPurchase(storage, weaponSku, "weapon").ok).toBe(true);
      expect(commitMarketPurchase(storage, ammoSku, "ammo").ok).toBe(true);
      const { warehouse } = loadProfile(storage).profile;
      expect(warehouse.find((item) => item.definitionId === weaponSku)?.weaponStats?.ammoType).toBe(ammoType);
      expect(warehouse.find((item) => item.definitionId === ammoSku)?.ammoType).toBe(ammoType);
      for (const item of warehouse) expect(commitPreparedToggle(storage, item.id, { fitForDeployment: true }).ok).toBe(true);
      expect(commitRunStart(storage, "relic-run", 10).ok).toBe(true);
      expect(loadProfile(storage).profile.activeRun?.deployedItems).toEqual(warehouse);
    },
  );
});
