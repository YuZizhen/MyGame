import Phaser from "phaser";
import type { DungeonData } from "./types";
import { SCENERY_TEXTURES } from "./VaultArtwork";

export function markVaultPassages(scene: Phaser.Scene, dungeon: DungeonData, tileSize: number): { x: number; y: number }[] {
  const { tiles, width, height, rooms } = dungeon;
  const corridor = Uint8Array.from(tiles, (tile) => Number(tile === 1));
  for (const room of rooms) {
    for (let y = room.y; y < room.y + room.height; y += 1) {
      corridor.fill(0, y * width + room.x, y * width + room.x + room.width);
    }
  }

  const floor = scene.add.graphics().setDepth(-980).setName("vault-corridor-floor");
  floor.fillStyle(0x9aacaa, 0.11);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!corridor[y * width + x]) continue;
      const start = x;
      while (x + 1 < width && corridor[y * width + x + 1]) x += 1;
      floor.fillRect(start * tileSize, y * tileSize, (x - start + 1) * tileSize, tileSize);
    }
  }

  const lanterns: { x: number; y: number }[] = [];
  if (!scene.textures.exists(SCENERY_TEXTURES.lantern)) return lanterns;
  // A passage needs walkable tiles on both sides of the room boundary.
  const markOpenings = (start: number, end: number, edge: number, horizontal: boolean) => {
    const floorAt = (along: number, across: number) => horizontal
      ? tiles[across * width + along] === 1
      : tiles[along * width + across] === 1;
    const openAt = (along: number) => floorAt(along, edge - 1) && floorAt(along, edge);
    for (let along = start; along < end; along += 1) {
      if (!openAt(along)) continue;
      const first = along;
      while (along + 1 < end && openAt(along + 1)) along += 1;
      if (along - first < 1) continue;
      for (const side of [first * tileSize - 11, (along + 1) * tileSize + 11]) {
        const x = horizontal ? side : edge * tileSize;
        const y = horizontal ? edge * tileSize : side;
        if (lanterns.some((post) => Math.hypot(x - post.x, y - post.y) < tileSize * 0.75)) continue;
        lanterns.push({ x, y });
        scene.add.image(x, y, SCENERY_TEXTURES.lantern)
          .setOrigin(0.5, 0.88).setDisplaySize(72, 72).setDepth(y).setName("vault-passage-lantern");
        scene.add.image(x, y - 32, "soft_glow")
          .setScale(0.82).setDepth(y + 1).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.52);
        scene.add.image(x, y + 9, "soft_glow")
          .setScale(1.35, 0.77).setDepth(-958).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.35);
      }
    }
  };
  for (const room of rooms) {
    markOpenings(room.x, room.x + room.width, room.y, true);
    markOpenings(room.x, room.x + room.width, room.y + room.height, true);
    markOpenings(room.y, room.y + room.height, room.x, false);
    markOpenings(room.y, room.y + room.height, room.x + room.width, false);
  }
  return lanterns;
}

export function dressVaultWalls(
  scene: Phaser.Scene, dungeon: DungeonData, tileSize: number, passageLanterns: { x: number; y: number }[],
): void {
  if (!scene.textures.exists(SCENERY_TEXTURES.pier) || !scene.textures.exists(SCENERY_TEXTURES.lantern)) return;
  const { tiles, width } = dungeon;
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
    const targets = room.isBoss || room.isStart ? [0.15, 0.45, 0.85] : [0.25, 0.75];
    targets.forEach((position, index) => {
      const edge = northEdges[Math.floor(northEdges.length * position)];
      if (!edge) return;
      const id = edge.y * width + edge.x;
      if (used.has(id)) return;
      used.add(id);
      const lantern = room.isBoss || room.isStart ? index !== 1 : index === room.id % 2;
      const x = (edge.x + 0.5) * tileSize;
      const y = edge.y * tileSize;
      if (passageLanterns.some((post) => Math.hypot(post.x - x, post.y - y) < tileSize * 1.25)) return;
      const size = lantern ? 92 : 118;
      scene.add.image(x, y - 4, lantern ? SCENERY_TEXTURES.lantern : SCENERY_TEXTURES.pier)
        .setOrigin(0.5, 0.88).setDisplaySize(size, size).setDepth(-955);
      if (lantern) addLanternGlow(scene, x, y, id);
    });
  }
}

function addLanternGlow(scene: Phaser.Scene, x: number, y: number, phase: number): void {
  const glow = scene.add.image(x, y - 52, "soft_glow")
    .setScale(1.35).setDepth(-950).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.45);
  const pool = scene.add.image(x, y + 36, "soft_glow")
    .setScale(1.55, 0.75).setDepth(-960).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.22);
  scene.tweens.add({
    targets: glow,
    alpha: 0.61,
    delay: phase % 330,
    duration: 700 + phase % 450,
    yoyo: true,
    repeat: -1,
    ease: "Sine.easeInOut",
  });
  scene.tweens.add({
    targets: pool,
    alpha: 0.35,
    delay: phase % 330,
    duration: 700 + phase % 450,
    yoyo: true,
    repeat: -1,
    ease: "Sine.easeInOut",
  });
}
