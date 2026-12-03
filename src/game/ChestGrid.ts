import type { LootItem } from "./types";

export const CHEST_GRID_SIZE = 7;

export interface ChestGridCell {
  page: number;
  x: number;
  y: number;
}

export function layoutChestItems(
  items: readonly LootItem[],
  previous: ReadonlyMap<string, ChestGridCell>,
): Map<string, ChestGridCell> {
  const cells = new Map<string, ChestGridCell>();
  const pages: boolean[][] = [];
  const occupied = (cell: ChestGridCell, item: LootItem, mark = false): boolean => {
    const page = pages[cell.page] ??= [];
    for (let y = cell.y; y < cell.y + Math.min(CHEST_GRID_SIZE, item.height); y += 1) {
      for (let x = cell.x; x < cell.x + Math.min(CHEST_GRID_SIZE, item.width); x += 1) {
        const index = y * CHEST_GRID_SIZE + x;
        if (mark) page[index] = true;
        else if (page[index]) return true;
      }
    }
    return false;
  };
  for (const item of items) {
    const cell = previous.get(item.id);
    if (!cell || cell.x + Math.min(CHEST_GRID_SIZE, item.width) > CHEST_GRID_SIZE
      || cell.y + Math.min(CHEST_GRID_SIZE, item.height) > CHEST_GRID_SIZE || occupied(cell, item)) continue;
    cells.set(item.id, cell);
    occupied(cell, item, true);
  }
  for (const item of items) {
    if (cells.has(item.id)) continue;
    if (item.width > CHEST_GRID_SIZE || item.height > CHEST_GRID_SIZE) {
      // A legacy oversized item can still be inspected or picked up from a dedicated page.
      const cell = { page: pages.length, x: 0, y: 0 };
      pages.push(Array<boolean>(CHEST_GRID_SIZE ** 2).fill(true));
      cells.set(item.id, cell);
      continue;
    }
    placement: for (let page = 0; page <= pages.length; page += 1) {
      for (let y = 0; y <= CHEST_GRID_SIZE - item.height; y += 1) {
        for (let x = 0; x <= CHEST_GRID_SIZE - item.width; x += 1) {
          const cell = { page, x, y };
          if (occupied(cell, item)) continue;
          cells.set(item.id, cell);
          occupied(cell, item, true);
          break placement;
        }
      }
    }
  }
  return cells;
}
