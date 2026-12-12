import type Phaser from "phaser";
import { CHEST_DETAILS } from "./ChestCatalog";
import type { ChestType } from "./types";

export const CHEST_ATLAS = "vault-chest-atlas";
export const SPECIALTY_CHEST_ATLAS = "vault-specialty-chests";
const CHEST_LIGHT = "vault-chest-light";

// Source rectangles and the lid seam in the 1254 × 1254 alpha atlas.
const FRAMES = {
  common: { x: 51, y: 171, width: 524, height: 350, lid: 238, size: 86, atlas: CHEST_ATLAS },
  reliquary: { x: 677, y: 133, width: 527, height: 404, lid: 282, size: 94, atlas: CHEST_ATLAS },
  hidden: { x: 86, y: 787, width: 449, height: 382, lid: 268, size: 81, atlas: CHEST_ATLAS },
  boss: { x: 643, y: 751, width: 595, height: 421, lid: 257, size: 112, atlas: CHEST_ATLAS },
  armory: { x: 44, y: 144, width: 419, height: 222, lid: 131, size: 102, atlas: SPECIALTY_CHEST_ATLAS },
  medical: { x: 516, y: 79, width: 318, height: 293, lid: 161, size: 74, atlas: SPECIALTY_CHEST_ATLAS },
} as const satisfies Record<ChestType, { x: number; y: number; width: number; height: number; lid: number; size: number; atlas: string }>;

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

  for (const [type, frame] of Object.entries(FRAMES)) {
    const source = scene.textures.get(frame.atlas).getSourceImage();
    if (!(source instanceof HTMLImageElement)) continue;
    const resolution = frame.atlas === CHEST_ATLAS ? source.width / 1254 : 1;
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
  scene.textures.remove(SPECIALTY_CHEST_ATLAS);
}

export function createChestArtwork(scene: Phaser.Scene, type: ChestType, x: number, y: number) {
  const { size, lid: lidHeight, width } = FRAMES[type];
  const { accent } = CHEST_DETAILS[type];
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
  if (type === "medical" || type === "armory") {
    marker.fillStyle(0x161116, 0.95).fillRoundedRect(-9, -8, 18, 16, 3);
    marker.lineStyle(2, accent, 1).strokeRoundedRect(-9, -8, 18, 16, 3);
    if (type === "medical") marker.lineBetween(-4, 0, 4, 0).lineBetween(0, -4, 0, 4);
    else marker.strokeRect(-5, -1, 10, 5).lineBetween(-2, -3, 2, -3);
  } else {
    const diamond = [{ x: 0, y: -8 }, { x: 8, y: 0 }, { x: 0, y: 8 }, { x: -8, y: 0 }];
    marker.fillStyle(0x161116, 0.95).fillPoints(diamond, true);
    marker.lineStyle(2, accent, 1).strokePoints(diamond, true);
    marker.fillStyle(accent, 0.94).fillCircle(0, 0, type === "common" ? 2 : 3);
  }
  const container = scene.add.container(x, y, [shadow, glow, cavity, base, lid, seamGlow, marker]).setDepth(y);
  return { container, lid, glow, seamGlow, marker };
}
