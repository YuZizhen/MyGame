import type Phaser from "phaser";
import type { ItemIcon } from "../domain/loadout";

export const INVENTORY_ATLASES = { gear: "vault-gear-art", supplies: "vault-supply-art", relics: "vault-relic-weapons-art" } as const;

type InventoryIcon = ItemIcon | "backpack" | "rig" | "bandage" | "potion";
const GEAR = ["blade", "axe", "armor", "helm", "pistol", "rifle", "ammo", "backpack", "rig"] as const;
const SUPPLIES = ["gem", "pouch", "ring", "scroll", "relic", "medkit", "repair", "bandage", "potion"] as const;
const RELICS = ["ember-projector", "arc-projector", "fuel", "arc-cell"] as const;
const iconKey = (icon: InventoryIcon): string => `vault-item-${icon}`;

export const weaponArtworkKey = iconKey;

export function prepareInventoryArtwork(scene: Phaser.Scene): void {
  cropAtlas(scene, INVENTORY_ATLASES.gear, GEAR);
  cropAtlas(scene, INVENTORY_ATLASES.supplies, SUPPLIES);
  cropAtlas(scene, INVENTORY_ATLASES.relics, RELICS);
}

function cropAtlas(scene: Phaser.Scene, key: string, icons: readonly InventoryIcon[]): void {
  if (!scene.textures.exists(key)) return;
  const source = scene.textures.get(key).getSourceImage();
  if (!(source instanceof HTMLImageElement)) return;
  const columns = Math.sqrt(icons.length);
  const cellWidth = Math.floor(source.width / columns);
  const cellHeight = Math.floor(source.height / columns);
  const cell = document.createElement("canvas");
  cell.width = cellWidth;
  cell.height = cellHeight;
  const context = cell.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  icons.forEach((icon, index) => {
    const name = iconKey(icon);
    if (scene.textures.exists(name)) return;
    context.clearRect(0, 0, cellWidth, cellHeight);
    context.drawImage(source, index % columns * cellWidth, Math.floor(index / columns) * cellHeight,
      cellWidth, cellHeight, 0, 0, cellWidth, cellHeight);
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
