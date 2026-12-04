import type Phaser from "phaser";
import type { ChestType } from "./types";

export const CHEST_ATLAS = "vault-chest-atlas";
const CHEST_LIGHT = "vault-chest-light";

// Source rectangles and the lid seam in the 1254 × 1254 alpha atlas.
const FRAMES = {
  supply: { x: 51, y: 171, width: 524, height: 350, lid: 238, size: 86, accent: 0xf4bc6d },
  reliquary: { x: 677, y: 133, width: 527, height: 404, lid: 282, size: 94, accent: 0xe3ae5d },
  hidden: { x: 86, y: 787, width: 449, height: 382, lid: 268, size: 81, accent: 0xbc7cf1 },
  boss: { x: 643, y: 751, width: 595, height: 421, lid: 257, size: 112, accent: 0xffca81 },
} as const;

export function chestArtworkKey(type: ChestType): string {
  return `vault-chest-${type}`;
}

export function prepareChestArtwork(scene: Phaser.Scene): void {
  const light = scene.textures.createCanvas(CHEST_LIGHT, 128, 128);
  if (!light) throw new Error("Unable to create chest light texture");
  const gradient = light.context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
  gradient.addColorStop(0.4, "rgba(255, 255, 255, 0.48)");
  gradient.addColorStop(0.75, "rgba(255, 255, 255, 0.12)");
  gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
  light.context.fillStyle = gradient;
  light.context.fillRect(0, 0, 128, 128);
  light.refresh();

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
  const { size, accent, lid: lidHeight, width } = FRAMES[type];
  const key = chestArtworkKey(type);
  const shadow = scene.add.ellipse(0, 19, size + 8, 33, 0x030506, 0.62);
  const glow = scene.add.image(0, 18, CHEST_LIGHT).setTint(accent).setAlpha(0.64)
    .setDisplaySize(size * 2.5, size * 1.45);
  const cavity = scene.add.ellipse(0, -3, size * 0.86, 24, 0x121019, 1).setStrokeStyle(2, accent, 0.34);
  const base = scene.add.image(0, 0, `${key}-base`).setOrigin(0.5, 0).setScale(0.5);
  // Keep the lid motion in world units so the two atlas slices share the seam.
  const lidImage = scene.add.image(0, 0, `${key}-lid`).setOrigin(0.5, 1).setScale(0.5);
  const lid = scene.add.container(0, 0, [lidImage]);
  const seamGlow = scene.add.image(0, 4, CHEST_LIGHT).setTint(accent).setAlpha(0.42)
    .setDisplaySize(size * 0.58, size * 0.24);
  const marker = scene.add.graphics({ y: -(lidHeight * size / width) - 15 });
  const diamond = [{ x: 0, y: -8 }, { x: 8, y: 0 }, { x: 0, y: 8 }, { x: -8, y: 0 }];
  marker.fillStyle(0x161116, 0.95).fillPoints(diamond, true);
  marker.lineStyle(2, accent, 1).strokePoints(diamond, true);
  marker.fillStyle(0xffe8bb, 0.94).fillCircle(0, 0, 2);
  const container = scene.add.container(x, y, [shadow, glow, cavity, base, lid, seamGlow, marker]).setDepth(y);
  return { container, lid, glow, seamGlow, marker };
}
