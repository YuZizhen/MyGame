import type { DungeonData } from "./types";

export function vaultTorches(dungeon: DungeonData, tileSize: number) {
  const { tiles, width, rooms } = dungeon;
  const torches: { x: number; y: number }[] = [];
  // A passage needs walkable tiles on both sides of the room boundary.
  const markOpenings = (start: number, end: number, edge: number, horizontal: boolean) => {
    const floorAt = (along: number, across: number) =>
      horizontal ? tiles[across * width + along] === 1 : tiles[along * width + across] === 1;
    const openAt = (along: number) => floorAt(along, edge - 1) && floorAt(along, edge);
    for (let along = start; along < end; along += 1) {
      if (!openAt(along)) continue;
      const first = along;
      while (along + 1 < end && openAt(along + 1)) along += 1;
      if (along - first < 1) continue;
      for (const side of [first * tileSize - 11, (along + 1) * tileSize + 11]) {
        const x = horizontal ? side : edge * tileSize;
        const y = horizontal ? edge * tileSize : side;
        if (torches.some((post) => Math.hypot(x - post.x, y - post.y) < tileSize * 0.75)) continue;
        torches.push({ x, y });
      }
    }
  };
  for (const room of rooms) {
    markOpenings(room.x, room.x + room.width, room.y, true);
    markOpenings(room.x, room.x + room.width, room.y + room.height, true);
    markOpenings(room.y, room.y + room.height, room.x, false);
    markOpenings(room.y, room.y + room.height, room.x + room.width, false);
  }
  const used = new Set<number>();
  for (const room of dungeon.rooms) {
    const northEdges: { x: number; y: number }[] = [];
    for (let x = room.x + 1; x < room.x + room.width - 1; x += 1) {
      for (let y = room.y; y < room.y + 3; y += 1) {
        if (tiles[y * width + x] !== 1 || tiles[(y - 1) * width + x] !== 0) continue;
        northEdges.push({ x, y });
        break;
      }
    }
    // Props are anchored above the actual walkable tile. Corridors and collision remain clear.
    const targets = room.isBoss || room.isStart ? [0.15, 0.85] : [room.id % 2 ? 0.25 : 0.75];
    targets.forEach((position) => {
      const edge = northEdges[Math.floor(northEdges.length * position)];
      if (!edge) return;
      const id = edge.y * width + edge.x;
      if (used.has(id)) return;
      used.add(id);
      const x = (edge.x + 0.5) * tileSize;
      const y = edge.y * tileSize;
      if (torches.some((post) => Math.hypot(post.x - x, post.y - y) < tileSize * 1.25)) return;
      torches.push({ x, y });
    });
  }
  return torches.map(({ x, y }) => ({ x: x / tileSize, y: y / tileSize }));
}
