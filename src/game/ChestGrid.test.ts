import { expect, it } from "vitest";
import { CHEST_GRID_SIZE, layoutChestItems } from "./ChestGrid";
import type { LootItem } from "./types";

function loot(id: string, width: number, height: number): LootItem {
  return { id, width, height, templateId: id, name: id, rarity: "common", value: 1, icon: "gem", tags: ["valuable"] };
}

it("packs different footprints without overlap and keeps their places when one is taken", () => {
  const items = [loot("coin", 1, 1), loot("idol", 2, 3), loot("bandage", 1, 2), loot("helmet", 2, 1), loot("armor", 2, 2)];
  const cells = layoutChestItems(items, new Map());
  const occupied = new Set<number>();
  for (const item of items) {
    const cell = cells.get(item.id)!;
    expect(cell.page).toBe(0);
    for (let y = cell.y; y < cell.y + item.height; y += 1) {
      for (let x = cell.x; x < cell.x + item.width; x += 1) {
        expect(occupied.has(y * CHEST_GRID_SIZE + x)).toBe(false);
        occupied.add(y * CHEST_GRID_SIZE + x);
      }
    }
  }
  expect(occupied.size).toBe(15);
  const afterPickup = layoutChestItems(items.slice(1), cells);
  expect(afterPickup.has("coin")).toBe(false);
  expect(afterPickup.get("idol")).toEqual(cells.get("idol"));
});

it("keeps returned overflow items accessible on another page", () => {
  const items = [loot("first", 7, 7), loot("second", 1, 1)];
  const cells = layoutChestItems(items, new Map());
  expect(cells.get("second")).toEqual({ page: 1, x: 0, y: 0 });
});
