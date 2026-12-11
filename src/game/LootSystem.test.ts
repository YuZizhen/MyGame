import { describe, expect, it } from "vitest";
import { chestLootOdds, generateChestLoot, lootRevealDuration, rollEnemyChest } from "./LootSystem";
import { corruptionBoostLabel, corruptionEffects, formatCorruption, itemCorruption } from "./Corruption";

it("drops supply boxes below 1% and elite boxes below 8%", () => {
  expect(rollEnemyChest(false, 0.0099)).toBe("supply");
  expect(rollEnemyChest(false, 0.01)).toBeUndefined();
  expect(rollEnemyChest(true, 0.0799)).toBe("reliquary");
  expect(rollEnemyChest(true, 0.08)).toBeUndefined();
});

describe("generateChestLoot", () => {
  it.each([
    ["supply", 2, 4],
    ["reliquary", 3, 5],
    ["hidden", 3, 6],
    ["boss", 5, 7],
  ] as const)("uses the full item count range for %s", (type, min, max) => {
    const counts = new Set(Array.from({ length: 180 }, (_, seed) => generateChestLoot("chest", type, seed).length));
    expect([...counts].sort((a, b) => a - b)).toEqual(Array.from({ length: max - min + 1 }, (_, i) => min + i));
  });

  it("can roll red cargo in every regular chest and increases the effect with corruption", () => {
    for (const type of ["supply", "reliquary", "hidden"] as const) {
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

  it("guarantees one 2x3 red idol as the first boss reward", () => {
    const loot = generateChestLoot("boss_chest", "boss", 42, 100);

    expect(loot[0]).toMatchObject({
      templateId: "warden_idol",
      rarity: "red",
      width: 2,
      height: 3,
      tags: ["red_cargo", "valuable"],
    });
    expect(loot.filter((item) => item.rarity === "red")).toHaveLength(1);
  });

  it("guarantees a rig-compatible combat item in the first supply slot", () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const [first] = generateChestLoot(`supply_${seed}`, "supply", seed, 100);
      expect(first.tags.some((tag) => tag === "medicine" || tag === "ammo" || tag === "tactical")).toBe(true);
    }
  });

  it("takes progressively longer to identify rarer loot", () => {
    const durations = (["common", "magic", "rare", "red"] as const).map(lootRevealDuration);
    expect(durations).toEqual([450, 750, 1100, 1600]);
    expect(durations).toEqual([...durations].sort((left, right) => left - right));
  });

  it("adds bounded combat stats only to weapon loot", () => {
    const items = Array.from({ length: 80 }, (_, seed) => generateChestLoot(`loot_${seed}`, "hidden", seed)).flat();
    const weapons = items.filter((item) => item.tags.includes("weapon"));
    expect(weapons.length).toBeGreaterThan(0);
    expect(weapons.every((item) => item.weaponStats !== undefined)).toBe(true);
    expect(weapons.filter((item) => item.weaponStats!.kind !== "ranged" && item.templateId !== "crystal_saw")
      .every((item) => item.weaponStats!.damage >= 30 && item.weaponStats!.damage <= 38)).toBe(true);
    expect(weapons.filter((item) => item.weaponStats!.kind === "ranged" && !["fuel", "frost"].includes(item.weaponStats!.ammoType!))
      .every((item) => item.weaponStats!.damage >= 20 && item.weaponStats!.damage <= 32)).toBe(true);
    expect(items.filter((item) => !item.tags.includes("weapon")).every((item) => item.weaponStats === undefined)).toBe(true);
  });

  it("generates one-to-sixty round ammo stacks and timed medical supplies", () => {
    const items = Array.from({ length: 120 }, (_, seed) => generateChestLoot(`supplies_${seed}`, "supply", seed)).flat();
    const ammo = items.filter((item) => item.tags.includes("ammo"));
    const medicine = items.filter((item) => item.tags.includes("medicine"));

    expect(ammo.length).toBeGreaterThan(0);
    expect(ammo.every((item) => item.quantity! >= 1 && item.quantity! <= 60 && item.maxQuantity === 60)).toBe(true);
    expect(medicine.length).toBeGreaterThan(0);
    expect(medicine.every((item) => item.medicalStats && item.medicalStats.useTimeMs > 0)).toBe(true);
  });

  it("includes dedicated relic weapons and their ammo without putting weapons in the guaranteed supply slot", () => {
    const supply = Array.from({ length: 200 }, (_, seed) => generateChestLoot("supply", "supply", seed));
    expect(supply.every(([first]) => !first.tags.includes("weapon"))).toBe(true);
    const hidden = Array.from({ length: 200 }, (_, seed) => generateChestLoot("hidden", "hidden", seed)).flat();
    expect(hidden.some((item) => item.templateId === "ember_projector" && item.weaponStats?.ammoType === "fuel")).toBe(true);
    expect(hidden.some((item) => item.templateId === "arc_projector" && item.weaponStats?.ammoType === "arc")).toBe(true);
    const saw = hidden.find((item) => item.templateId === "crystal_saw")?.weaponStats;
    expect(saw).toMatchObject({ kind: "melee", range: 72 });
    expect(saw!.damage).toBeGreaterThanOrEqual(9);
    expect(saw!.damage).toBeLessThanOrEqual(13);
    const staff = hidden.find((item) => item.templateId === "crystal_staff")?.weaponStats;
    expect(staff).toMatchObject({ kind: "ranged", ammoType: "frost" });
    expect(staff!.damage).toBeGreaterThanOrEqual(18);
    expect(staff!.damage).toBeLessThanOrEqual(22);
    expect(supply.flat().some((item) => item.ammoType === "fuel")).toBe(true);
    expect(supply.flat().some((item) => item.ammoType === "arc" && item.quantity! <= 12)).toBe(true);
    expect(supply.flat().some((item) => item.ammoType === "frost" && item.quantity! <= 15)).toBe(true);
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
    expect(rollEnemyChest(false, 0.02, 100)).toBe("supply");
    expect(rollEnemyChest(true, 0.2, 0)).toBeUndefined();
    expect(rollEnemyChest(true, 0.2, 100)).toBe("reliquary");
  });
});
