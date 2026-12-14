import Phaser from "phaser";
import type { DungeonData } from "./types";
import { SCENERY_TEXTURES } from "./VaultArtwork";
import type { CaveColumn } from "./VaultTerrainArtwork";

export function markVaultPassages(scene: Phaser.Scene, dungeon: DungeonData, tileSize: number): { x: number; y: number }[] {
  const { tiles, width, height, rooms } = dungeon;
  const corridor = Uint8Array.from(tiles, (tile) => Number(tile === 1));
  for (const room of rooms) {
    for (let y = room.y; y < room.y + room.height; y += 1) {
      corridor.fill(0, y * width + room.x, y * width + room.x + room.width);
    }
  }

  const floor = scene.add.graphics().setDepth(-980).setName("vault-corridor-floor");
  floor.fillStyle(0x9aacaa, 0.045);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!corridor[y * width + x]) continue;
      const start = x;
      while (x + 1 < width && corridor[y * width + x + 1]) x += 1;
      floor.fillRect(start * tileSize, y * tileSize, (x - start + 1) * tileSize, tileSize);
    }
  }

  const torches: { x: number; y: number }[] = [];
  if (!scene.textures.exists(SCENERY_TEXTURES.torchBase)) return torches;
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
        if (torches.some((post) => Math.hypot(x - post.x, y - post.y) < tileSize * 0.75)) continue;
        torches.push({ x, y });
        addTorch(scene, x, y, 79, "vault-passage-torch");
      }
    }
  };
  for (const room of rooms) {
    markOpenings(room.x, room.x + room.width, room.y, true);
    markOpenings(room.x, room.x + room.width, room.y + room.height, true);
    markOpenings(room.y, room.y + room.height, room.x, false);
    markOpenings(room.y, room.y + room.height, room.x + room.width, false);
  }
  return torches;
}

export function dressVaultWalls(
  scene: Phaser.Scene, dungeon: DungeonData, tileSize: number, passageTorches: { x: number; y: number }[], columns: CaveColumn[],
): void {
  if (!scene.textures.exists(SCENERY_TEXTURES.torchBase)) return;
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
    const targets = room.isBoss || room.isStart ? [0.15, 0.85] : [room.id % 2 ? 0.25 : 0.75];
    targets.forEach((position) => {
      const edge = northEdges[Math.floor(northEdges.length * position)];
      if (!edge) return;
      const id = edge.y * width + edge.x;
      if (used.has(id)) return;
      used.add(id);
      const x = (edge.x + 0.5) * tileSize;
      const y = edge.y * tileSize;
      if (passageTorches.some((post) => Math.hypot(post.x - x, post.y - y) < tileSize * 1.25)) return;
      if (columns.some(({ crown, halfWidth, height }) => Math.abs(crown.x - x) < halfWidth * 0.65
        && y >= crown.y - height && y <= crown.y)) return;
      addTorch(scene, x, y, 88, "vault-wall-torch");
    });
  }
}

function addTorch(scene: Phaser.Scene, x: number, y: number, height: number, name: string): void {
  const scale = height / 254;
  const fireY = y - height + 4;
  scene.add.image(x, y, SCENERY_TEXTURES.torchBase).setOrigin(0.5, 1).setScale(scale).setDepth(y).setName(name);
  const glow = scene.add.image(x, fireY - 12, "soft_glow")
    .setScale(1.12).setDepth(y + 1).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.46);
  scene.add.image(x, fireY + 18, "soft_glow").setScale(2.85, 2.5).setAlpha(0.21)
    .setDepth(-950).setBlendMode(Phaser.BlendModes.ADD);
  const pool = scene.add.image(x, y + 12, "soft_glow")
    .setScale(2.1, 1.2).setDepth(-958).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.22);
  const flame = scene.add.image(x, fireY, SCENERY_TEXTURES.torchFlame)
    .setOrigin(0.5, 1).setScale(scale).setAlpha(0.78).setDepth(y + 2).setName("vault-torch-fire");
  const phase = Math.floor(x * 7 + y * 11) % 251;
  scene.tweens.add({
    targets: [glow, pool], alpha: "-=0.06", delay: phase, duration: 170 + phase, yoyo: true, repeat: -1,
  });
  scene.tweens.add({
    targets: flame, scaleY: scale * 1.12, rotation: 0.06, delay: phase, duration: 115 + phase * 0.4,
    yoyo: true, repeat: -1, ease: "Sine.easeInOut",
  });
}
