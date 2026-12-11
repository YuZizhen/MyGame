import type Phaser from "phaser";
import type { ItemIcon } from "../domain/loadout";

export const INVENTORY_ATLASES = {
  gear: "vault-gear-art", supplies: "vault-supply-art", relics: "vault-relic-weapons-art", armory: "vault-crystal-armory",
} as const;

type InventoryIcon = ItemIcon | "backpack" | "rig" | "bandage" | "potion" | "ember-pack" | "ember-nozzle";
type AtlasRegion = readonly [x: number, y: number, width: number, height: number];
const GEAR = ["blade", "axe", "armor", "helm", "pistol", "rifle", "ammo", "backpack", "rig"] as const;
const SUPPLIES = ["gem", "pouch", "ring", "scroll", "relic", "medkit", "repair", "bandage", "potion"] as const;
const RELICS = ["ember-projector", "arc-projector", "fuel", "arc-cell"] as const;
const ARMORY = ["ember-pack", "ember-nozzle", "crystal-staff", "crystal-saw", "crystal-shot"] as const;
const ARMORY_REGIONS: readonly AtlasRegion[] = [
  [0, 0, 512, 512], [512, 0, 512, 512], [1024, 0, 512, 512], [0, 512, 576, 512], [576, 512, 448, 512],
];
const iconKey = (icon: InventoryIcon): string => `vault-item-${icon}`;

export const weaponArtworkKey = iconKey;

export function prepareInventoryArtwork(scene: Phaser.Scene): void {
  cropAtlas(scene, INVENTORY_ATLASES.gear, GEAR);
  cropAtlas(scene, INVENTORY_ATLASES.supplies, SUPPLIES);
  cropAtlas(scene, INVENTORY_ATLASES.relics, RELICS);
  cropAtlas(scene, INVENTORY_ATLASES.armory, ARMORY, ARMORY_REGIONS);
  assembleEmberIcon(scene);
}

function assembleEmberIcon(scene: Phaser.Scene): void {
  const packKey = iconKey("ember-pack");
  const nozzleKey = iconKey("ember-nozzle");
  if (!scene.textures.exists(packKey) || !scene.textures.exists(nozzleKey)) return;
  const pack = scene.textures.get(packKey).getSourceImage();
  const nozzle = scene.textures.get(nozzleKey).getSourceImage();
  if (!(pack instanceof HTMLCanvasElement) || !(nozzle instanceof HTMLCanvasElement)) return;
  const key = iconKey("ember-projector");
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const icon = scene.textures.createCanvas(key, 515, 450);
  if (!icon) return;
  icon.context.drawImage(pack, 3, 3, 383, 444);
  icon.context.drawImage(nozzle, 206, 194, 307, 194);
  icon.refresh();
}

function cropAtlas(scene: Phaser.Scene, key: string, icons: readonly InventoryIcon[], regions?: readonly AtlasRegion[]): void {
  if (!scene.textures.exists(key)) return;
  const source = scene.textures.get(key).getSourceImage();
  if (!(source instanceof HTMLImageElement)) return;
  const columns = Math.ceil(Math.sqrt(icons.length));
  const gridWidth = Math.floor(source.width / columns);
  const gridHeight = Math.floor(source.height / columns);
  const cell = document.createElement("canvas");
  const context = cell.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  icons.forEach((icon, index) => {
    const name = iconKey(icon);
    if (scene.textures.exists(name)) return;
    const [x, y, cellWidth, cellHeight] = regions?.[index] ?? [
      index % columns * gridWidth, Math.floor(index / columns) * gridHeight, gridWidth, gridHeight,
    ];
    cell.width = cellWidth;
    cell.height = cellHeight;
    context.drawImage(source, x, y, cellWidth, cellHeight, 0, 0, cellWidth, cellHeight);
    const { data } = context.getImageData(0, 0, cellWidth, cellHeight);
    let left = cellWidth;
    let top = cellHeight;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < cellHeight; y += 1) {
      for (let x = 0; x < cellWidth; x += 1) {
        if (data[(y * cellWidth + x) * 4 + 3] < 64) continue;
        left = Math.min(x, left);
        top = Math.min(y, top);
        right = Math.max(x, right);
        bottom = Math.max(y, bottom);
      }
    }
    if (right < left || bottom < top) return;
    const width = right - left + 1;
    const height = bottom - top + 1;
    const out = scene.textures.createCanvas(name, width + 4, height + 4);
    if (!out) return;
    out.context.drawImage(cell, left, top, width, height, 2, 2, width, height);
    out.refresh();
  });
  // Runtime textures are already cropped; release the source atlas from the texture manager.
  scene.textures.remove(key);
}

export function inventoryIcon(item: {
  icon?: ItemIcon;
  definitionId?: string;
  templateId?: string;
  medicalStats?: unknown;
}): InventoryIcon {
  if (item.icon === "pouch" && item.medicalStats) return "bandage";
  if ((item.definitionId ?? item.templateId) === "flash_charge") return "potion";
  return item.icon ?? "pouch";
}

export function addInventoryIcon(
  scene: Phaser.Scene,
  icon: InventoryIcon,
  x: number,
  y: number,
  width: number,
  height: number,
  depth: number,
  rotation = 0,
): Phaser.GameObjects.Image | undefined {
  const key = iconKey(icon);
  if (!scene.textures.exists(key)) return undefined;
  const image = scene.add.image(x, y, key).setName(key).setDepth(depth).setRotation(rotation);
  const cos = Math.abs(Math.cos(rotation));
  const sin = Math.abs(Math.sin(rotation));
  return image.setScale(Math.min(width / (image.width * cos + image.height * sin),
    height / (image.height * cos + image.width * sin)));
}
