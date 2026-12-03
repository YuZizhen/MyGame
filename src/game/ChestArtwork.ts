import type Phaser from "phaser";
import type { ChestType } from "./types";

export const CHEST_ATLAS = "vault-chest-atlas";

// Source rectangles and the lid seam in the 1254 × 1254 alpha atlas.
const FRAMES = {
  supply: { x: 51, y: 171, width: 524, height: 350, lid: 238, size: 86, accent: 0xaf8656 },
  reliquary: { x: 677, y: 133, width: 527, height: 404, lid: 282, size: 94, accent: 0xe3ae5d },
  hidden: { x: 86, y: 787, width: 449, height: 382, lid: 268, size: 81, accent: 0xbc7cf1 },
  boss: { x: 643, y: 751, width: 595, height: 421, lid: 257, size: 112, accent: 0xffca81 },
} as const;

export function chestArtworkKey(type: ChestType): string {
  return `vault-chest-${type}`;
}

export function prepareChestArtwork(scene: Phaser.Scene): void {
  const source = scene.textures.get(CHEST_ATLAS).getSourceImage();
  if (!(source instanceof HTMLImageElement)) return;
  const resolution = source.width / 1254;
  for (const [type, frame] of Object.entries(FRAMES)) {
    const key = chestArtworkKey(type as ChestType);
    const { x, y, width, height, lid, size } = frame;
    const scale = 2 * size / width;
    const regions = [
      { name: key, top: y, height },
      { name: `${key}-lid`, top: y, height: lid },
      { name: `${key}-base`, top: y + lid, height: height - lid },
    ];
    for (const region of regions) {
      const art = scene.textures.createCanvas(region.name, 2 * size, Math.round(region.height * scale))!;
      art.context.imageSmoothingQuality = "high";
      art.context.drawImage(source, x * resolution, region.top * resolution, width * resolution,
        region.height * resolution, 0, 0, art.width, art.height);
      art.refresh();
    }
  }
  scene.textures.remove(CHEST_ATLAS);
}

export function createChestArtwork(scene: Phaser.Scene, type: ChestType, x: number, y: number) {
  const { size, accent } = FRAMES[type];
  const key = chestArtworkKey(type);
  const shadow = scene.add.ellipse(0, 19, size + 8, 33, 0x030506, 0.62);
  const glow = scene.add.image(0, -5, "soft_glow").setTint(accent).setAlpha(0.16).setScale(0.6);
  const cavity = scene.add.ellipse(0, -3, size * 0.86, 24, 0x121019, 1).setStrokeStyle(2, accent, 0.34);
  const base = scene.add.image(0, 0, `${key}-base`).setOrigin(0.5, 0).setScale(0.5);
  // Keep the lid motion in world units so the two atlas slices share the seam.
  const lidImage = scene.add.image(0, 0, `${key}-lid`).setOrigin(0.5, 1).setScale(0.5);
  const lid = scene.add.container(0, 0, [lidImage]);
  const container = scene.add.container(x, y, [shadow, glow, cavity, base, lid]).setDepth(y);
  return { container, lid, glow };
}
