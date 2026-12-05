import type Phaser from "phaser";

export const PREPARATION_HUNTER = "vault-preparation-hunter";

export function drawPreparationHunter(scene: Phaser.Scene, x: number, y: number, armorTier: number) {
  return scene.add.image(x, y, PREPARATION_HUNTER, armorTier).setName("preparation-hunter")
    .setOrigin(0.5, 1).setScale(408 / 887).setDepth(3);
}
