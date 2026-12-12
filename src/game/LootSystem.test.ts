import { describe, expect, it } from "vitest";
import { chestLootOdds, generateChestLoot, lootRevealDuration, rollEnemyChest } from "./LootSystem";
import { corruptionBoostLabel, corruptionEffects, formatCorruption, itemCorruption } from "./Corruption";

it("drops ordinary treasure boxes below 1% and advanced boxes below 8%", () => {
  expect(rollEnemyChest(false, 0.0099)).toBe("common");
  expect(rollEnemyChest(false, 0.01)).toBeUndefined();
  expect(rollEnemyChest(true, 0.0799)).toBe("reliquary");
  expect(rollEnemyChest(true, 0.08)).toBeUndefined();
});

describe("generateChestLoot", () => {
  it.each([
    ["common", 2, 4],
    ["armory", 1, 2],
    ["medical", 1, 2],
    ["reliquary", 3, 5],
    ["hidden", 3, 6],
    ["boss", 5, 7],
  ] as const)("uses the full item count range for %s", (type, min, max) => {
    const counts = new Set(Array.from({ length: 180 }, (_, seed) => generateChestLoot("chest", type, seed).length));
    expect([...counts].sort((a, b) => a - b)).toEqual(Array.from({ length: max - min + 1 }, (_, i) => min + i));
  });

  it("can roll red cargo in every treasure chest and increases the effect with corruption", () => {
    for (const type of ["common", "reliquary", "hidden"] as const) {
      const redsAt = (points: number) => Array.from({ length: 2500 }, (_, seed) => generateChestLoot("chest", type, seed, points))
        .flat().filter((item) => item.rarity === "red");
      const baseRed = redsAt(0);
      const boostedRed = redsAt(100);
      expect(baseRed.length).toBeGreaterThan(0);
      expect(boostedRed.length).toBeGreaterThan(baseRed.length);
      expect(boostedRed.every((item) => item.tags.includes("red_cargo") && item.templateId !== "warden_idol")).toBe(true);
      expect(chestLootOdds(type, 100).rare).toBeGreaterThan(chestLootOdds(type, 0).rare);
      expect(chestLootOdds(type, 200)).toEqual(chestLootOdds(type, 100));
    }
  });

  it("keeps treasure types focused on valuables and gives deeper boxes richer pools", () => {
    const collect = (type: "common" | "reliquary" | "hidden") => Array.from({ length: 250 }, (_, seed) =>
      generateChestLoot("treasure", type, seed).filter((item) => item.rarity !== "red")).flat();
    const common = collect("common");
    const advanced = collect("reliquary");
    expect([...common, ...advanced, ...collect("hidden")].every((item) => item.tags.includes("valuable")
      && !item.weaponStats && !item.medicalStats && !item.armorStats && !item.ammoType)).toBe(true);
    expect(common.every((item) => item.width * item.height <= 2)).toBe(true);
    expect(advanced.some((item) => item.templateId === "bronze_censer")).toBe(true);
    expect(advanced.some((item) => item.templateId === "corrupt_tablet")).toBe(true);
  });

  it("can roll zero or one exclusive 2x3 idol, with better odds at higher corruption", () => {
    const collect = (corruption: number) => Array.from({ length: 800 }, (_, seed) =>
      generateChestLoot("boss_chest", "boss", seed, corruption).filter((item) => item.rarity === "red"));
    const baseline = collect(0);
    const boosted = collect(100);
    for (const chests of [baseline, boosted]) {
      expect(new Set(chests.map((items) => items.length))).toEqual(new Set([0, 1]));
    }
    expect(boosted.filter((items) => items.length > 0).length).toBeGreaterThan(baseline.filter((items) => items.length > 0).length);
    const idols = [...baseline.flat(), ...boosted.flat()];
    expect(idols[0]).toMatchObject({
      templateId: "warden_idol",
      rarity: "red",
      width: 2,
      height: 3,
      tags: ["red_cargo", "valuable"],
    });
    expect(idols.every((item) => item.templateId === "warden_idol")).toBe(true);
  });

  it("always supplies timed healing in medical chests at any corruption", () => {
    const seeds = Array.from({ length: 220 }, (_, seed) => seed);
    const medicine = seeds.flatMap((seed) => {
      const loot = generateChestLoot("medical", "medical", seed);
      expect(generateChestLoot("medical", "medical", seed, 100)).toEqual(loot);
      return loot;
    });
    expect(new Set(medicine.map((item) => item.templateId))).toEqual(new Set(["field_bandage", "field_medkit"]));
    expect(medicine.every((item) => item.tags.includes("medicine") && item.medicalStats!.healAmount > 0
      && item.medicalStats!.useTimeMs > 0 && item.rarity === "common")).toBe(true);
  });

  it("takes progressively longer to identify rarer loot", () => {
    const durations = (["common", "magic", "rare", "red"] as const).map(lootRevealDuration);
    expect(durations).toEqual([450, 750, 1100, 1600]);
    expect(durations).toEqual([...durations].sort((left, right) => left - right));
  });

  it("adds bounded combat stats only to weapon loot", () => {
    const items = Array.from({ length: 180 }, (_, seed) => generateChestLoot(`loot_${seed}`, "armory", seed)).flat();
    const weapons = items.filter((item) => item.tags.includes("weapon"));
    expect(weapons.length).toBeGreaterThan(0);
    expect(weapons.every((item) => item.weaponStats !== undefined)).toBe(true);
    expect(weapons.filter((item) => item.weaponStats!.kind !== "ranged" && item.templateId !== "crystal_saw")
      .every((item) => item.weaponStats!.damage >= 30 && item.weaponStats!.damage <= 38)).toBe(true);
    expect(weapons.filter((item) => item.weaponStats!.kind === "ranged" && !["fuel", "frost"].includes(item.weaponStats!.ammoType!))
      .every((item) => item.weaponStats!.damage >= 20 && item.weaponStats!.damage <= 32)).toBe(true);
    expect(items.filter((item) => !item.tags.includes("weapon")).every((item) => item.weaponStats === undefined)).toBe(true);
  });

  it("pairs any ranged weapon with its ammo and uses corruption to upgrade quality only", () => {
    const pairs = Array.from({ length: 400 }, (_, seed) => {
      const base = generateChestLoot("armory", "armory", seed);
      const boosted = generateChestLoot("armory", "armory", seed, 100);
      expect(base.map((item) => item.templateId)).toEqual(boosted.map((item) => item.templateId));
      return { base, boosted };
    });
    const coveredAmmo = new Set<string>();
    for (const { base: [ammo, weapon] } of pairs) {
      expect(ammo.tags).toContain("ammo");
      expect(ammo.maxQuantity).toBe(60);
      expect(ammo.quantity).toBeGreaterThan(0);
      expect(ammo.quantity).toBeLessThanOrEqual(24);
      if (!weapon) continue;
      expect(weapon.tags).toContain("weapon");
      if (weapon.weaponStats?.kind !== "ranged") continue;
      expect(ammo.ammoType).toBe(weapon.weaponStats.ammoType);
      coveredAmmo.add(ammo.ammoType!);
    }
    expect(coveredAmmo).toEqual(new Set(["light", "rifle", "fuel", "arc", "frost"]));
    const rareWeapons = (key: "base" | "boosted") => pairs.filter((pair) => pair[key][1]?.rarity === "rare").length;
    expect(rareWeapons("boosted")).toBeGreaterThan(rareWeapons("base"));
    expect(pairs.every(({ boosted }) => boosted.every((item) => item.rarity !== "red"))).toBe(true);
    const armory = pairs.flatMap(({ boosted }) => boosted);
    const saw = armory.find((item) => item.templateId === "crystal_saw")?.weaponStats;
    expect(saw).toMatchObject({ kind: "melee", range: 72 });
    expect(saw!.damage).toBeGreaterThanOrEqual(9);
    expect(saw!.damage).toBeLessThanOrEqual(13);
    const staff = armory.find((item) => item.templateId === "crystal_staff")?.weaponStats;
    expect(staff).toMatchObject({ kind: "ranged", ammoType: "frost" });
    expect(staff!.damage).toBeGreaterThanOrEqual(18);
    expect(staff!.damage).toBeLessThanOrEqual(22);
  });
});

describe("corruption risk and chest rewards", () => {
  it("uses the same corruption for a revealed drop and pickup while preserving stored item overrides", () => {
    expect(itemCorruption({ rarity: "red" })).toBe(30);
    expect(itemCorruption({ rarity: "rare" })).toBe(10);
    expect(itemCorruption({ rarity: "magic" })).toBe(3);
    expect(itemCorruption({ rarity: "rare", corruption: 0 })).toBe(0);
    expect(itemCorruption({ rarity: "magic", corruption: 1.125 })).toBe(1.125);
    expect(formatCorruption(1.234)).toBe("1");
    expect(formatCorruption(1.75)).toBe("2");
    expect(formatCorruption(0.0001)).toBe("0");
  });

  it("describes thresholds without publishing drop odds", () => {
    expect([0, 12, 33, 66, 67, 100].map(corruptionBoostLabel))
      .toEqual(["无加成", "小幅提升", "中幅提升", "中幅提升", "大幅提升", "大幅提升"]);
  });

  it("scales small-enemy attributes and chest chances together, capped at 100 points", () => {
    expect(corruptionEffects(0)).toMatchObject({ healthMultiplier: 1, damageMultiplier: 1, speedMultiplier: 1 });
    expect(corruptionEffects(50)).toMatchObject({
      healthMultiplier: 1.3, damageMultiplier: 1.2, speedMultiplier: 1.1,
      normalChestChance: 0.02, eliteChestChance: 0.16,
    });
    expect(corruptionEffects(100)).toMatchObject({
      healthMultiplier: 1.6, damageMultiplier: 1.4, speedMultiplier: 1.2,
      normalChestChance: 0.03, eliteChestChance: 0.24,
    });
    expect(corruptionEffects(180)).toEqual(corruptionEffects(100));
  });

  it("increases the chance for each enemy's existing chest type", () => {
    expect(rollEnemyChest(false, 0.02, 0)).toBeUndefined();
    expect(rollEnemyChest(false, 0.02, 100)).toBe("common");
    expect(rollEnemyChest(true, 0.2, 0)).toBeUndefined();
    expect(rollEnemyChest(true, 0.2, 100)).toBe("reliquary");
  });
});
