import Phaser from "phaser";
import type { DungeonData } from "./types";
import { SCENERY_TEXTURES } from "./VaultArtwork";

export function dressVaultWalls(scene: Phaser.Scene, dungeon: DungeonData, tileSize: number): void {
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
