import { describe, expect, it } from "vitest";
import { traceTerrain } from "./TerrainTrace";
import type { TileValue } from "./types";

describe("traceTerrain", () => {
  it.each([0, 2] as const)("stops at the near boundary of solid tile %i in either direction", (solid) => {
    const terrain = { width: 3, height: 1, tiles: [1, solid, 1] as TileValue[] };
    expect(traceTerrain(terrain, 64, { x: 48, y: 32 }, { x: 144, y: 32 })).toEqual({ x: 64, y: 32 });
    expect(traceTerrain(terrain, 64, { x: 144, y: 32 }, { x: 48, y: 32 })).toEqual({ x: 128, y: 32 });
  });

  it("does not skip a corner or a small edge of a solid obstacle", () => {
    const terrain = { width: 2, height: 2, tiles: [1, 2, 1, 1] as TileValue[] };
    expect(traceTerrain(terrain, 64, { x: 32, y: 32 }, { x: 96, y: 96 })).toEqual({ x: 64, y: 64 });
    expect(traceTerrain(terrain, 64, { x: 32, y: 31 }, { x: 96, y: 95 })).toEqual({ x: 64, y: 63 });
    expect(traceTerrain(terrain, 64, { x: 32, y: 33 }, { x: 96, y: 97 })).toBeUndefined();
  });

  it("allows clear paths and treats outside positions as solid", () => {
    const terrain = { width: 2, height: 2, tiles: [1, 1, 1, 1] as TileValue[] };
    expect(traceTerrain(terrain, 64, { x: 32, y: 32 }, { x: 96, y: 96 })).toBeUndefined();
    expect(traceTerrain(terrain, 64, { x: 32, y: 32 }, { x: 160, y: 32 })).toEqual({ x: 128, y: 32 });
  });
});
