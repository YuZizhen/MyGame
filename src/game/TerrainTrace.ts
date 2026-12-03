import type { DungeonData } from "./types";

type Point = { x: number; y: number };
type Terrain = Pick<DungeonData, "width" | "height" | "tiles">;

// Returns the first solid boundary along the segment, or undefined on a clear path.
export function traceTerrain(terrain: Terrain, tileSize: number, start: Point, end: Point): Point | undefined {
  let column = Math.floor(start.x / tileSize);
  let row = Math.floor(start.y / tileSize);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);
  const strideX = dx === 0 ? Infinity : tileSize / Math.abs(dx);
  const strideY = dy === 0 ? Infinity : tileSize / Math.abs(dy);
  let nextX = dx === 0 ? Infinity : ((column + (dx > 0 ? 1 : 0)) * tileSize - start.x) / dx;
  let nextY = dy === 0 ? Infinity : ((row + (dy > 0 ? 1 : 0)) * tileSize - start.y) / dy;
  const solid = (x: number, y: number) => x < 0 || y < 0 || x >= terrain.width || y >= terrain.height
    || terrain.tiles[y * terrain.width + x] !== 1;
  if (solid(column, row)) return start;

  while (Math.min(nextX, nextY) <= 1) {
    const distance = Math.min(nextX, nextY);
    const boundary = { x: start.x + dx * distance, y: start.y + dy * distance };
    const crossesCorner = Math.abs(nextX - nextY) < 1e-10;
    if (crossesCorner && (solid(column + stepX, row) || solid(column, row + stepY))) return boundary;
    if (crossesCorner || nextX < nextY) {
      column += stepX;
      nextX += strideX;
    } else {
      row += stepY;
      nextY += strideY;
    }
    if (crossesCorner) {
      row += stepY;
      nextY += strideY;
    }
    if (solid(column, row)) return boundary;
  }
  return undefined;
}
